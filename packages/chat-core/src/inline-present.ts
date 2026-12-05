import { parsePresentResult } from '@yitom/contracts'
import type { ChatMessage } from './chat-message.js'
import { extractPresentJsonEnvelope } from './parse-present-result.js'

export type InlinePresentPart =
  | { kind: 'markdown'; text: string; offset: number }
  | { kind: 'present'; reference: string; offset: number }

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
 * Resolve within a user turn:
 * 1) Explicit `montree-present` fences place either `MontreePresentResult` (`id`) or `diagramId` between paragraphs.
 * 2) Unclaimed completed `MontreePresentResult` cards auto-attach to the turn's finished visible assistant reply
 *    instead of staying isolated in tool-call cards above the answer.
 */
export function planInlinePresent(messages: ChatMessage[], visibleIds: Set<string>) {
  const slotsByMessage = new Map<string, Map<number, InlinePresentSlot>>()
  const attachedByMessage = new Map<string, ChatMessage[]>()
  const claimedToolIds = new Set<string>()
  const streamingReferencedToolIds = new Set<string>()
  const available = new Map<string, ChatMessage>()
  const references = new Map<string, InlinePresentPart[]>()
  const resolvedPresentTools = new Map<string, ChatMessage>()

  for (const message of messages) {
    if (message.role === 'agent' && visibleIds.has(message.id) && message.text.includes('montree-present')) {
      const parts = splitInlinePresent(message.text).filter(part => part.kind === 'present')
      if (parts.length) references.set(message.id, parts)
    } else if (message.role === 'tool' && message.toolStatus === 'completed' && !message.streaming) {
      const verified = resolvePresentToolMessage(message)
      if (verified) resolvedPresentTools.set(message.id, verified)
    }
  }

  // Pass 1: explicit `montree-present` fence resolution
  if (references.size > 0) {
    for (const message of messages) {
      if (message.role === 'user') available.clear()
      if (message.role === 'tool' && message.toolStatus === 'completed' && !message.streaming) {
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
      const parts = references.get(message.id)
      if (!parts) continue
      const slots = new Map<number, InlinePresentSlot>()
      for (const part of parts) {
        if (part.kind !== 'present') continue
        const tool = available.get(part.reference)
        if (!tool) slots.set(part.offset, { state: 'unavailable' })
        else if (message.streaming) {
          streamingReferencedToolIds.add(tool.id)
          slots.set(part.offset, { state: 'streaming' })
        } else if (claimedToolIds.has(tool.id)) slots.set(part.offset, { state: 'duplicate' })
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
    for (const message of messages) {
      if (message.role === 'user') {
        pendingPresent = []
        continue
      }
      if (message.role === 'tool') {
        const verified = resolvedPresentTools.get(message.id)
        if (verified && !claimedToolIds.has(verified.id) && !streamingReferencedToolIds.has(verified.id)) {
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

  return { slotsByMessage, attachedByMessage, claimedToolIds }
}
