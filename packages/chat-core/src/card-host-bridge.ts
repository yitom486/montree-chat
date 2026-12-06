export type ChatCardKind = 'gen-ui' | 'react-artifact' | 'mcp-app'

export interface ChatCardHostActionMeta {
  cardId: string
  kind: ChatCardKind
  title?: string
  threadId?: string
}

export interface ChatCardToolCallRequest {
  cardId: string
  kind: ChatCardKind
  toolName: string
  args: Record<string, unknown>
  buttonId?: string
  resultKey?: string
  state?: Record<string, unknown>
  threadId?: string
}

export interface ChatCardUiContextSnapshot {
  cardId: string
  kind: ChatCardKind
  title?: string
  state?: Record<string, unknown>
  summary?: string
  updatedAt: number
}

export const CHAT_UI_CONTEXT_MAX_CARDS = 20
export const CHAT_UI_CONTEXT_MAX_BYTES = 4096

function formatCompactStateValue(value: unknown): string {
  if (typeof value === 'string') {
    return value.length > 80 ? `${value.slice(0, 77)}...` : value
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return String(value)
  }
  try {
    const json = JSON.stringify(value)
    return json.length > 80 ? `${json.slice(0, 77)}...` : json
  } catch {
    return '[object]'
  }
}

/**
 * 将线程内记录的多张交互卡片轻状态快照压缩为提示词可用的 `[ui-context]` 文本块。
 * 无有效状态或摘要时返回空串；按 `updatedAt` 降序截断并严格控制卡片数与总字符预算。
 */
export function formatUiContextForPrompt(
  snapshots: Record<string, ChatCardUiContextSnapshot> | readonly ChatCardUiContextSnapshot[] | undefined,
  opts: { maxCards?: number; maxChars?: number } = {},
): string {
  if (!snapshots) return ''
  const rawList = Array.isArray(snapshots) ? snapshots : Object.values(snapshots)
  const valid = rawList.filter((item): item is ChatCardUiContextSnapshot => {
    if (!item || typeof item.cardId !== 'string' || !item.cardId.trim()) return false
    const hasSummary = typeof item.summary === 'string' && item.summary.trim().length > 0
    const hasState = Boolean(
      item.state &&
      typeof item.state === 'object' &&
      !Array.isArray(item.state) &&
      Object.keys(item.state).length > 0,
    )
    return hasSummary || hasState
  })
  if (valid.length === 0) return ''

  const maxCards = Math.max(1, opts.maxCards ?? 8)
  const maxChars = Math.max(64, opts.maxChars ?? 2400)

  const sorted = [...valid]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, maxCards)

  const header = '[ui-context]\n'
  const footer = '\n[/ui-context]'
  const lines: string[] = []
  let usedChars = header.length + footer.length

  for (const item of sorted) {
    const label = item.title?.trim() || item.cardId
    const parts: string[] = []
    if (typeof item.summary === 'string' && item.summary.trim()) {
      parts.push(item.summary.trim())
    }
    if (item.state && Object.keys(item.state).length > 0) {
      const pairs = Object.entries(item.state).map(([k, v]) => `${k}=${formatCompactStateValue(v)}`)
      parts.push(pairs.join(', '))
    }
    const line = `- [${label} (${item.cardId}, ${item.kind})]: ${parts.join('；')}`
    const extra = lines.length > 0 ? line.length + 1 : line.length
    if (usedChars + extra > maxChars) {
      if (lines.length === 0) {
        const room = Math.max(12, maxChars - header.length - footer.length - 3)
        lines.push(`${line.slice(0, room)}...`)
      }
      break
    }
    lines.push(line)
    usedChars += extra
  }

  return lines.length > 0 ? `${header}${lines.join('\n')}${footer}` : ''
}
