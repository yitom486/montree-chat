import {
  applyPresentGenUiPatch,
  parseGenUiStream,
  parsePresentResult,
  type PresentGenUi,
  type PresentGenUiPatchEnvelope,
} from '@yitom/contracts'
import type { ChatMessage } from './chat-message.js'
import { extractGenUiPatchEnvelope, extractPresentJsonEnvelope } from './parse-present-result.js'

export type InlinePresentPart =
  | { kind: 'markdown'; text: string; offset: number }
  | { kind: 'present'; reference: string; offset: number }

export type InlineContentPart =
  | { kind: 'markdown'; text: string; offset: number }
  | { kind: 'present'; reference: string; offset: number }
  | { kind: 'gen-ui-inline'; raw: string; closed: boolean; offset: number }

const INLINE_GEN_UI_INFO_RE = /^gen-ui(?:-(?:stream|jsonl))?$/i
const INLINE_GEN_UI_HINT_RE = /(?:^|\n) {0,3}(?:`{3,}|~{3,})gen-ui(?:-(?:stream|jsonl))?[ \t]*(?:\r?\n|$)/im

/** 快速预检消息正文是否可能包含顶层/内联 `gen-ui` 流式围栏。 */
export function hasInlineGenUiFence(text: string): boolean {
  return Boolean(text && text.includes('gen-ui') && INLINE_GEN_UI_HINT_RE.test(text))
}

/**
 * 切分正文中的顶层多模态片段：
 * - `markdown`: 普通 Markdown 正文段落；
 * - `present`: 已闭合的 ` ```montree-present `（单 ID 引用）；
 * - `gen-ui-inline`: 正文内联 ` ```gen-ui ` / ` ```gen-ui-stream ` / ` ```gen-ui-jsonl `（未闭合时即刻生效）。
 */
export function splitInlineContent(text: string): InlineContentPart[] {
  const parts: InlineContentPart[] = []
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? []
  let offset = 0
  let start = 0
  for (let i = 0; i < lines.length; i += 1) {
    const opening = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)\r?\n?$/.exec(lines[i]!)
    if (!opening) {
      offset += lines[i]!.length
      continue
    }
    const fence = opening[1]!
    const info = opening[2]!.trim()
    let end = i + 1
    const close = new RegExp('^ {0,3}' + fence[0] + '{' + fence.length + ',}[ \t]*\r?\n?$')
    while (end < lines.length && !close.test(lines[end]!)) end += 1

    if (end === lines.length) {
      if (INLINE_GEN_UI_INFO_RE.test(info)) {
        if (offset > start) {
          parts.push({ kind: 'markdown', text: text.slice(start, offset), offset: start })
        }
        parts.push({
          kind: 'gen-ui-inline',
          raw: lines.slice(i + 1).join(''),
          closed: false,
          offset,
        })
        start = text.length
      }
      break
    }

    const bodyRaw = lines.slice(i + 1, end).join('')
    const length = lines.slice(i, end + 1).join('').length
    if (info === 'montree-present' && /^[A-Za-z0-9_.:-]{1,160}$/.test(bodyRaw.trim())) {
      if (offset > start) parts.push({ kind: 'markdown', text: text.slice(start, offset), offset: start })
      parts.push({ kind: 'present', reference: bodyRaw.trim(), offset })
      start = offset + length
    } else if (INLINE_GEN_UI_INFO_RE.test(info)) {
      if (offset > start) parts.push({ kind: 'markdown', text: text.slice(start, offset), offset: start })
      parts.push({ kind: 'gen-ui-inline', raw: bodyRaw, closed: true, offset })
      start = offset + length
    }
    offset += length
    i = end
  }
  if (start < text.length) parts.push({ kind: 'markdown', text: text.slice(start), offset: start })
  return parts
}

/** 将正文中的内联 `gen-ui` 原始 JSONL 替换为可读占位文案，供「复制回答原文」使用。 */
export function stripInlineGenUiForCopy(text: string): string {
  if (!hasInlineGenUiFence(text)) return text
  const parts = splitInlineContent(text)
  if (!parts.some((p) => p.kind === 'gen-ui-inline')) return text
  return parts
    .map((part) => {
      if (part.kind !== 'gen-ui-inline') return part.kind === 'markdown' ? part.text : `\`\`\`montree-present\n${part.reference}\n\`\`\`\n`
      const parsed = parseGenUiStream(part.raw, { closed: part.closed })
      const label = parsed.title && parsed.title !== '交互视图' ? `[交互卡片：${parsed.title}]` : '[交互卡片]'
      return `${label}\n`
    })
    .join('')
    .trimEnd()
}

/** Only complete, top-level fences are references; examples inside other fences stay literal. */
export function splitInlinePresent(text: string): InlinePresentPart[] {
  const parts: InlinePresentPart[] = []
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? []
  let offset = 0
  let start = 0
  for (let i = 0; i < lines.length; i++) {
    const opening = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)\r?\n?$/.exec(lines[i]!)
    if (!opening) { offset += lines[i]!.length; continue }
    const fence = opening[1]!
    let end = i + 1
    const close = new RegExp('^ {0,3}' + fence[0] + '{' + fence.length + ',}[ \t]*\r?\n?$')
    while (end < lines.length && !close.test(lines[end]!)) end++
    if (end === lines.length) break
    const body = lines.slice(i + 1, end).join('').trim()
    const length = lines.slice(i, end + 1).join('').length
    if (opening[2]!.trim() === 'montree-present' && /^[A-Za-z0-9_.:-]{1,160}$/.test(body)) {
      if (offset > start) parts.push({ kind: 'markdown', text: text.slice(start, offset), offset: start })
      parts.push({ kind: 'present', reference: body, offset })
      start = offset + length
    }
    offset += length
    i = end
  }
  if (start < text.length) parts.push({ kind: 'markdown', text: text.slice(start), offset: start })
  return parts
}

export interface InlinePresentSlot {
  message?: ChatMessage
  state: 'ready' | 'streaming' | 'duplicate' | 'unavailable'
}

function extractInlineDiagramId(detail: string): string | null {
  if (!detail || !detail.includes('mermaidCode') || !detail.includes('diagramId')) return null
  const trimmed = detail.trim()
  const match = /(?:^|\r?\n)\s*\{/.exec(trimmed)
  const candidate = trimmed.startsWith('{')
    ? trimmed
    : match
      ? trimmed.slice(trimmed.indexOf('{', match.index)).trim()
      : ''
  if (!candidate) return null
  try {
    const obj = JSON.parse(candidate) as Record<string, unknown>
    if (
      obj &&
      typeof obj === 'object' &&
      typeof obj.diagramId === 'string' &&
      obj.diagramId.trim() &&
      typeof obj.mermaidCode === 'string'
    ) {
      return obj.diagramId.trim()
    }
  } catch {
    return null
  }
  return null
}

function resolvePresentToolMessage(message: ChatMessage): ChatMessage | null {
  if (message.role !== 'tool' || message.toolStatus !== 'completed' || message.streaming) return null
  if (message.presentResult) return message
  const detail = message.toolContentText || message.text
  if (!detail || !detail.includes('schemaVersion')) return null
  const envelope = extractPresentJsonEnvelope(detail)
  if (!envelope) return null
  const parsed = parsePresentResult(envelope)
  return parsed ? { ...message, presentResult: parsed } : null
}

/**
 * 按消息顺序对 `PresentGenUi` 执行原地增量归并：
 * 1) 遇到同 `id` 的新 `PresentGenUi` 时，就地更新最早的宿主工具消息并将新工具 ID 记入 `patchToolIds`；
 * 2) 遇到 `gen-ui-patch` 补丁信封且能匹配到已有 `targetId` 时，就地应用 `applyPresentGenUiPatch`。
 * 全过程保持纯函数、不修改原始入参对象。
 */
export function mergePresentGenUiMessages(messages: ChatMessage[]): {
  messages: ChatMessage[]
  patchToolIds: Set<string>
  inlineGenUiPatches: Map<string, PresentGenUiPatchEnvelope[]>
} {
  const out = [...messages]
  const baseIndexByGenUiId = new Map<string, number>()
  const resolvedGenUiByIdx = new Map<number, PresentGenUi>()
  const patchToolIds = new Set<string>()
  const inlineGenUiPatches = new Map<string, PresentGenUiPatchEnvelope[]>()

  for (let i = 0; i < out.length; i += 1) {
    const message = out[i]!
    if (message.role !== 'tool' || message.toolStatus !== 'completed' || message.streaming) continue

    const presentMsg = resolvePresentToolMessage(message)
    if (presentMsg?.presentResult?.kind === 'gen-ui') {
      const genUi = presentMsg.presentResult
      const existingIdx = baseIndexByGenUiId.get(genUi.id)
      if (existingIdx !== undefined) {
        const existingMsg = out[existingIdx]!
        out[existingIdx] = { ...existingMsg, presentResult: genUi }
        resolvedGenUiByIdx.set(existingIdx, genUi)
        patchToolIds.add(message.id)
      } else {
        baseIndexByGenUiId.set(genUi.id, i)
        resolvedGenUiByIdx.set(i, genUi)
      }
      continue
    }

    const detail = message.toolContentText || message.text
    const patchEnv = detail ? extractGenUiPatchEnvelope(detail) : null
    if (!patchEnv) continue

    const targetIdx = baseIndexByGenUiId.get(patchEnv.targetId)
    if (targetIdx !== undefined) {
      const targetGenUi = resolvedGenUiByIdx.get(targetIdx)
      if (!targetGenUi) continue

      const applied = applyPresentGenUiPatch(targetGenUi, patchEnv)
      if (!applied.ok) continue

      const baseMsg = out[targetIdx]!
      out[targetIdx] = { ...baseMsg, presentResult: applied.value }
      resolvedGenUiByIdx.set(targetIdx, applied.value)
      patchToolIds.add(message.id)
      continue
    }

    if (patchEnv.targetId.startsWith('inline-gen-ui-')) {
      const list = inlineGenUiPatches.get(patchEnv.targetId) ?? []
      list.push(patchEnv)
      inlineGenUiPatches.set(patchEnv.targetId, list)
      patchToolIds.add(message.id)
    }
  }

  return { messages: out, patchToolIds, inlineGenUiPatches }
}

/**
 * Resolve within a user turn:
 * 1) Apply in-place `gen-ui-patch` / same-ID `PresentGenUi` merges (including `inline-gen-ui-*` cards) without duplicating cards.
 * 2) Explicit `montree-present` fences place either `MontreePresentResult` (`id`) or `diagramId` between paragraphs.
 * 3) Unclaimed completed `MontreePresentResult` cards auto-attach to the turn's finished visible assistant reply
 *    instead of staying isolated in tool-call cards above the answer.
 */
export function planInlinePresent(messages: ChatMessage[], visibleIds: Set<string>) {
  const { messages: mergedMessages, patchToolIds, inlineGenUiPatches } = mergePresentGenUiMessages(messages)
  const slotsByMessage = new Map<string, Map<number, InlinePresentSlot>>()
  const attachedByMessage = new Map<string, ChatMessage[]>()
  const claimedToolIds = new Set<string>(patchToolIds)
  const available = new Map<string, ChatMessage>()
  const references = new Map<string, InlinePresentPart[]>()
  const resolvedPresentTools = new Map<string, ChatMessage>()

  for (const message of mergedMessages) {
    if (message.role === 'agent' && visibleIds.has(message.id) && message.text.includes('montree-present')) {
      const parts = splitInlinePresent(message.text).filter(part => part.kind === 'present')
      if (parts.length) references.set(message.id, parts)
    } else if (message.role === 'tool' && message.toolStatus === 'completed' && !message.streaming) {
      if (patchToolIds.has(message.id)) continue
      const verified = resolvePresentToolMessage(message)
      if (verified) resolvedPresentTools.set(message.id, verified)
    }
  }

  // Pass 1: explicit `montree-present` fence resolution
  if (references.size > 0) {
    for (const message of mergedMessages) {
      if (message.role === 'user') available.clear()
      if (message.role === 'tool' && message.toolStatus === 'completed' && !message.streaming) {
        if (!patchToolIds.has(message.id)) {
          const verified = resolvedPresentTools.get(message.id)
          if (verified?.presentResult) {
            available.set(verified.presentResult.id, verified)
            if (message.toolCallId) available.set(message.toolCallId, verified)
          } else {
            const diagramId = extractInlineDiagramId(message.toolContentText || message.text)
            if (diagramId) {
              available.set(diagramId, message)
              if (message.toolCallId) available.set(message.toolCallId, message)
            }
          }
        }
      }
      const parts = references.get(message.id)
      if (!parts) continue
      const slots = new Map<number, InlinePresentSlot>()
      for (const part of parts) {
        if (part.kind !== 'present') continue
        const tool = available.get(part.reference)
        if (!tool) slots.set(part.offset, { state: 'unavailable' })
        else if (claimedToolIds.has(tool.id)) slots.set(part.offset, { state: 'duplicate' })
        else {
          claimedToolIds.add(tool.id)
          slots.set(part.offset, { state: 'ready', message: tool })
        }
      }
      slotsByMessage.set(message.id, slots)
    }
  }

  // Pass 2: auto-attach unclaimed `MontreePresentResult` cards into the turn's main finished assistant reply
  if (resolvedPresentTools.size > 0) {
    let pendingPresent: ChatMessage[] = []
    for (const message of mergedMessages) {
      if (message.role === 'user') {
        pendingPresent = []
        continue
      }
      if (message.role === 'tool') {
        if (patchToolIds.has(message.id)) continue
        const verified = resolvedPresentTools.get(message.id)
        if (verified && !claimedToolIds.has(verified.id)) {
          pendingPresent.push(verified)
        }
        continue
      }
      if (
        message.role === 'agent' &&
        visibleIds.has(message.id) &&
        !message.streaming &&
        message.text.trim().length > 0 &&
        pendingPresent.length > 0
      ) {
        attachedByMessage.set(message.id, [...(attachedByMessage.get(message.id) ?? []), ...pendingPresent])
        for (const tool of pendingPresent) {
          claimedToolIds.add(tool.id)
        }
        pendingPresent = []
      }
    }
  }

  return { slotsByMessage, attachedByMessage, claimedToolIds, inlineGenUiPatches }
}
