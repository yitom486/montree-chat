import { useMemo } from 'react'
import { GenUiCard as Renderer } from '@yitom/genui-react'
import { normalizeGenUiSelections } from '@yitom/genui-core'
import type { PresentGenUi } from '@yitom/contracts'
import type { GenerativeSubmitPayload } from '@yitom/chat-core'
import { useChatUiContext } from '../chat/chat-ui-context.js'
import type { GenUiCardProps, GenUiState } from './gen-ui-types.js'

/** 纯函数：将 GenUI 交互态 + 按钮负载组装成可读展示文案与发给模型的后续输入 */
export function buildGenUiSubmitPayload(
  result: Pick<PresentGenUi, 'id' | 'title'>,
  threadId: string,
  state: GenUiState,
  fieldLabels?: Map<string, string>,
  extraPayload?: Record<string, unknown>,
  buttonLabel?: string,
): GenerativeSubmitPayload {
  const merged: GenUiState = { ...state, ...(extraPayload ?? {}) }
  const selections = normalizeGenUiSelections(merged)

  // 纯追问胶囊点击（无其他交互态字段）：以自然追问语句呈现，不套“已提交（来自…）”表单壳
  if (
    extraPayload &&
    typeof extraPayload.prompt === 'string' &&
    extraPayload.prompt.trim().length > 0 &&
    Object.keys(extraPayload).length === 1 &&
    Object.keys(state).length === 0
  ) {
    const cleanPrompt = extraPayload.prompt.trim()
    return {
      resultId: result.id,
      threadId,
      title: result.title,
      selections,
      displayText: cleanPrompt,
      promptText: cleanPrompt,
    }
  }

  const entries = Object.entries(selections)
  const displayParts = entries.map(([key, value]) => {
    const label = fieldLabels?.get(key) ?? key
    const text = Array.isArray(value) ? (value.length ? value.join('、') : '（未选）') : value || '（空）'
    return `${label}=${text}`
  })
  const actionPrefix = buttonLabel && buttonLabel !== '确认' ? `「${buttonLabel}」` : ''
  const displayText =
    displayParts.length > 0
      ? `已提交${actionPrefix}（来自「${result.title}」）：${displayParts.join('；')}`
      : `已点击${actionPrefix || '确认'}（来自「${result.title}」）`

  const promptLines = [
    `[gen-ui-submit resultId=${result.id}]`,
    `界面「${result.title}」的用户交互提交${actionPrefix ? `（动作：${buttonLabel}）` : ''}：`,
    ...(entries.length > 0
      ? entries.map(([key, value]) => `- ${key}: ${Array.isArray(value) ? value.join(', ') : value}`)
      : ['- action: confirm']),
    '请基于以上交互结果继续回复（同一会话的后续回合）。',
  ]

  return {
    resultId: result.id,
    threadId,
    title: result.title,
    selections,
    displayText,
    promptText: promptLines.join('\n'),
  }
}

const LEGACY_FRAMED_TYPES = new Set(['Evidence', 'DocPatchPreview'])

// Keep thread metadata and the model follow-up format in the chat adapter.
export function GenUiCard({
  result, threadId = '', initialState, onSubmit, onCallTool, onStateChange,
  onAction, catalog, renderMermaid, ...rest
}: GenUiCardProps) {
  const { cardHostBridge: bridge, genUiCatalog, renderMermaid: defaultMermaid } = useChatUiContext()
  const initial = useMemo(
    () => initialState ?? bridge?.getInitialCardState?.(result.id),
    [initialState, bridge, result.id],
  )
  const components = useMemo(
    () => genUiCatalog ? { ...genUiCatalog, ...catalog } : catalog,
    [genUiCatalog, catalog],
  )
  return (
    <Renderer
      framedTypes={LEGACY_FRAMED_TYPES}
      {...rest}
      result={result}
      catalog={components}
      renderMermaid={renderMermaid ?? defaultMermaid}
      initialState={initial}
      onSubmit={onSubmit && ((event) => onSubmit(buildGenUiSubmitPayload(
        event.result, threadId, event.state, event.fieldLabels, event.extraPayload, event.buttonLabel,
      )))}
      onStateChange={(state, resolved) => {
        onStateChange?.(state, resolved)
        bridge?.onUpdateModelContext?.({
          cardId: result.id, kind: 'gen-ui', title: result.title, state, updatedAt: Date.now(),
        })
      }}
      onAction={onAction ?? (bridge?.onHostAction && ((action, payload) => {
        void bridge.onHostAction?.(action, payload, {
          cardId: result.id, kind: 'gen-ui', threadId, title: result.title,
        })
      }))}
      onCallTool={onCallTool
        ? (req) => onCallTool({ ...req, threadId })
        : bridge?.onCallTool && (({ toolName, args, state, buttonId, resultKey }) =>
            bridge.onCallTool?.({ cardId: result.id, kind: 'gen-ui', toolName, args, buttonId, resultKey, state, threadId }))}
    />
  )
}
