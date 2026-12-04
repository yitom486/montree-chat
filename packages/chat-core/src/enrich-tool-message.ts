import type { ChatMessage } from './chat-message.js'
import { isToolActiveStatus } from './chat-message.js'
import { enrichToolMessageWithPresentResult } from './parse-present-result.js'

/** 通用 tool 消息 enrich：解析呈现结果；业务扩展经宿主 enrichToolMessage 钩子接入。 */
export function enrichAcpToolMessage(
  message: ChatMessage,
  extraEnrich?: (message: ChatMessage) => ChatMessage,
): ChatMessage {
  const base = enrichToolMessageWithPresentResult(message, isToolActiveStatus)
  return extraEnrich ? extraEnrich(base) : base
}
