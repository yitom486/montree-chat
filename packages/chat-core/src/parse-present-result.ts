import {
  parseGenUiPatchEnvelope,
  parsePresentResult,
  type MontreePresentResult,
  type PresentGenUiPatchEnvelope,
} from '@yitom/contracts'
import type { ChatMessage } from './chat-message.js'

/** 工具标识可带 MCP 命名空间；文件路径与 schema 文件不是工具调用。 */
export function isPresentToolTitle(title?: string): boolean {
  return /(?:^|[.:]|__)(?:montree_present|montree_render_ui|render_ui|montree_patch_ui|patch_ui)$/i.test(title?.trim() ?? '')
}

const TRUNCATED_OUTPUT_MARKERS = [
  'The output was large and was saved to:',
  "The tool's output was truncated due to being too long.",
  'with the middle of the output truncated:',
] as const

/** 工具输出是否被运行时/CLI 因过长截断或转存到临时文件。 */
export function isTruncatedToolOutputText(text?: string): boolean {
  if (!text) return false
  return TRUNCATED_OUTPUT_MARKERS.some(marker => text.includes(marker))
}

/**
 * 从可能带元信息头部（如 `Created At:` / `Completed At:`）的原始文本中提取并校验
 * `MontreePresentResult` 纯 JSON 字符串。
 */
export function extractPresentJsonEnvelope(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (parsePresentResult(trimmed)) return trimmed
  const match = /(?:^|\r?\n)\s*\{/.exec(trimmed)
  if (!match) return null
  const braceIdx = trimmed.indexOf('{', match.index)
  if (braceIdx < 0) return null
  const candidate = trimmed.slice(braceIdx).trim()
  return parsePresentResult(candidate) ? candidate : null
}

/**
 * 从可能带元信息头部的工具返回文本中提取并校验 `gen-ui-patch` 补丁信封。
 */
export function extractGenUiPatchEnvelope(raw: string): PresentGenUiPatchEnvelope | null {
  const trimmed = raw.trim()
  if (!trimmed || !trimmed.includes('gen-ui-patch')) return null
  const direct = parseGenUiPatchEnvelope(trimmed)
  if (direct) return direct
  const match = /(?:^|\r?\n)\s*\{/.exec(trimmed)
  if (!match) return null
  const braceIdx = trimmed.indexOf('{', match.index)
  if (braceIdx < 0) return null
  return parseGenUiPatchEnvelope(trimmed.slice(braceIdx).trim())
}

export function presentRecoveryToolCallIds(messages: ChatMessage[]): string[] {
  return messages.filter(m => m.role === 'tool' && m.toolStatus === 'completed' && !m.presentResult && m.toolCallId &&
    (!m.toolContentText || m.toolContentText === m.toolTitle || isTruncatedToolOutputText(m.toolContentText) ||
      ((isPresentToolTitle(m.toolName) || isPresentToolTitle(m.toolTitle)) && !extractPresentJsonEnvelope(m.toolContentText)))
  ).map(m => m.toolCallId!).slice(-20)
}

/** 只补当前线程已有的成功工具消息；不新增消息，不替换已验证结果。 */
export function recoverPresentToolMessages(messages: ChatMessage[], outputs: Array<{toolCallId: string; text: string}>): ChatMessage[] {
  const byId = new Map(outputs.map(row => [row.toolCallId, row.text]))
  return messages.map(message => {
    const rawText = message.toolCallId ? byId.get(message.toolCallId) : undefined
    if (!rawText || message.role !== 'tool' || message.toolStatus !== 'completed' || message.presentResult) return message
    const text = extractPresentJsonEnvelope(rawText)
    if (!text) return message
    const result = parsePresentResult(text)
    return result ? {...message, text, toolContentText: text, presentResult: result, streaming: false} : message
  })
}

/**
 * `montree_present` 结果 enrich：工具文本 JSON → `presentResult` 挂载。
 * 与提议/章计划 enrich 同形：流式未完成且回合未收尾时跳过；
 * 解析失败保持原样（展示层给可读失败，不吞消息）。
 */
export function enrichToolMessageWithPresentResult(
  message: ChatMessage,
  isActiveStatus: (status: string | undefined) => boolean,
): ChatMessage {
  if (message.role !== 'tool' || message.presentResult) return message
  if (message.streaming || isActiveStatus(message.toolStatus)) {
    if (message.turnEnded !== true) return message
  }
  const text = message.toolContentText || message.text
  if (!text || (!text.includes('chapter-comparison') && !text.includes('html-artifact') && !text.includes('component-ui') && !text.includes('react-artifact') && !text.includes('gen-ui') && !text.includes('mcp-app'))) {
    return message
  }
  const envelope = extractPresentJsonEnvelope(text)
  if (!envelope) return message
  let parsed: MontreePresentResult | null = null
  try {
    parsed = parsePresentResult(envelope)
  } catch {
    return message
  }
  if (!parsed) return message
  return { ...message, presentResult: parsed }
}
