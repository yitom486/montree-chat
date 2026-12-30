import type { GenerativeSubmitPayload } from '@yitom/chat-core'
import type { GenUiCardProps as CardProps, GenUiToolCallRequest as ToolCall } from '@yitom/genui-react'

export {
  collectInitialGenUiState, type GenUiState, type GenUiToolCallResult, type GenUiRuntimeContext,
  type GenUiComponentProps, type GenUiCatalog,
} from '@yitom/genui-react'

export interface GenUiToolCallRequest extends ToolCall {
  threadId: string
}

export interface GenUiCardProps extends Omit<CardProps, 'onCallTool' | 'onSubmit'> {
  threadId?: string
  onSubmit?: (payload: GenerativeSubmitPayload) => void | Promise<void>
  onCallTool?: (req: GenUiToolCallRequest) => ReturnType<NonNullable<CardProps['onCallTool']>>
}
