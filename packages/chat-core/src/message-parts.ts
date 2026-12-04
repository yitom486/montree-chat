import type { MontreePresentResult } from '@yitom/contracts'
import type { ChatMessage } from './chat-message.js'
import type { AcpPlanEntry } from './plan.js'

/**
 * 单条 `ChatMessage` 的通用零件级拆分（headless API）：
 * 1. `approval` 前置（role=tool + needsApproval + toolCallId）
 * 2. 主块：`tool` / `plan` / `thought` / `text`
 * 3. `present`：呈现结果
 * 4. `plan`：计划条目（role=plan 时不重复产出）
 */
export type MessagePart =
  | { kind: 'text'; text: string }
  | { kind: 'thought'; text: string; streaming: boolean }
  | { kind: 'tool'; message: ChatMessage }
  | { kind: 'approval'; toolCallId: string }
  | { kind: 'present'; result: MontreePresentResult }
  | { kind: 'plan'; entries: AcpPlanEntry[] }

export interface SplitMessageOptions {
  needsApproval?: boolean
}

export function splitMessage(message: ChatMessage, opts?: SplitMessageOptions): MessagePart[] {
  const parts: MessagePart[] = []
  const needsApproval = opts?.needsApproval ?? false

  if (message.role === 'tool' && needsApproval && message.toolCallId) {
    parts.push({ kind: 'approval', toolCallId: message.toolCallId })
  }

  if (message.role === 'tool') {
    parts.push({ kind: 'tool', message })
  } else if (message.role === 'plan') {
    if ((message.planEntries?.length ?? 0) > 0) {
      parts.push({ kind: 'plan', entries: message.planEntries! })
    }
    return parts
  } else if (message.role === 'thought') {
    parts.push({ kind: 'thought', text: message.text, streaming: message.streaming ?? false })
  } else if (message.text.trim()) {
    parts.push({ kind: 'text', text: message.text })
  }

  if (message.presentResult) {
    parts.push({ kind: 'present', result: message.presentResult })
  }

  if ((message.planEntries?.length ?? 0) > 0) {
    parts.push({ kind: 'plan', entries: message.planEntries! })
  }

  return parts
}
