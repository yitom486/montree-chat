/**
 * `ChatMessageBubble`（M3b 整搬改名 + M3c 收敛：ToolCallCard/AgentResultEntry/ChapterMarkPlanCard/
 * ProposeMark* 改包内相对路径；ComponentUiCard.lazy 类型改 `@yitom/chat-ui`（M3d 新建，barrel 待接）；
 * stays 的 `ToolBusinessResult/AgentPlanCard` 改为可选渲染槽（M4 由宿主传入原组件；缺省不渲染）；
 * 富结果守卫 `hasBusinessResult` 改包内私有 `./business-result-guard`（宿主纯逻辑逐字复刻）。
 * M4 主题 prop 化：`theme?: ChatMarkdownTheme`（缺省 `light`），不再读宿主 store。
 */
import { Check, Copy, GitBranch, Pencil, RotateCcw } from 'lucide-react'
import { Fragment, Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AgentChatItem } from '../primitives/AgentChatItem.js'
import { BuiMessage } from '../primitives/BuiMessage.js'
import { BuiThinking } from '../primitives/BuiThinking.js'
import { AgentLoadingState, useElapsedSeconds, type currentRunStatus } from '../primitives/AgentLoadingState.js'
import { BeuiStreamingResponse } from '../primitives/BeuiStreamingResponse.js'
import { BeuiAgentProgress } from '../primitives/BeuiAgentProgress.js'
import { AgentToolCallCard } from './agent-tool-call-card.js'
import { AgentResultEntry } from './agent-result-entry.js'
import { ToolApprovalSlot } from './tool-approval-slot.js'
import { toolMessageNeedsApproval } from '@yitom/chat-core'
import type { AgentApprovalPending } from './agent-permission-card.js'
import { hasBusinessResult } from './business-result-guard.js'
import {
  hasInlineGenUiFence,
  splitInlineContent,
  stripInlineGenUiForCopy,
  type InlinePresentSlot,
} from '@yitom/chat-core'
import { isRichToolMessage } from '@yitom/chat-core'
import { ChatMarkdownFallback, ChatMarkdownLazy } from '../markdown/chat-markdown.lazy.js'
import type { ChatMarkdownTheme } from '../markdown/chat-markdown.js'
import { useChatUiContext, type InlineGenUiRenderProps } from './chat-ui-context.js'
import { cn } from '../primitives/cn.js'
import type { AcpPlanEntry, ChatMessage as AcpChatMessage, GenerativeSubmitPayload } from '@yitom/chat-core'
import type { PresentGenUiPatchEnvelope } from '@yitom/contracts'
import { ChatPlanCard, type ChatPlanStepAction } from './chat-plan-card.js'
import { ChatRichBlocks } from './chat-rich-blocks.js'
import { MessageGenUiScopeProvider } from './chat-gen-ui-scope.js'
import { PaceMarkdown } from './stream-motion.js'

export interface AssistantBodyRenderContext {
  streaming: boolean
  theme: ChatMarkdownTheme
  defaultBody: ReactNode
}

const InlineGenUiCardLazy = lazy(() =>
  import('../gen-ui/gen-ui-inline-card.js').then((m) => ({ default: m.InlineGenUiCard })),
)

export interface ChatMessageBubbleProps {
  message: AcpChatMessage
  inlinePresentSlots?: Map<number, InlinePresentSlot>
  inlineGenUiPatches?: Map<string, PresentGenUiPatchEnvelope[]>
  attachedPresentMessages?: AcpChatMessage[]
  suppressPresentResult?: boolean
  runStatus?: ReturnType<typeof currentRunStatus>
  /** 当前待审批（`null` 即无待审批） */
  pendingPermission: AgentApprovalPending | null
  /** 审批响应 */
  onPermissionRespond?: (optionId: string | null) => void
  threadId?: string
  prompting?: boolean
  onGenerativeSubmit?: (payload: GenerativeSubmitPayload) => void
  /**
   * 用户消息“编辑后继续”：把原文回填输入框由用户续改后发新回合。
   * 无分支重写语义；缺省时不渲染编辑按钮。
   */
  onEditMessage?: (text: string) => void
  /** 可选：从该条用户消息处分支会话（ACP `session/fork`）。 */
  onForkMessage?: (message: AcpChatMessage) => void
  /** 可选：回退至该条用户消息之前的检查点（ACP `session/rewind`）。 */
  onRewindMessage?: (message: AcpChatMessage) => void
  /** 富业务结果槽（缺省不渲染） */
  renderBusinessResult?: (
    message: AcpChatMessage,
    opts: { threadId?: string; prompting?: boolean; onGenerativeSubmit?: (payload: GenerativeSubmitPayload) => void; compactResults?: boolean },
  ) => ReactNode
  /** 计划卡槽（缺省回退内置 `ChatPlanCard`） */
  renderPlanCard?: (message: AcpChatMessage) => ReactNode
  /** 计划卡关联工具/产物所需的完整消息列表 */
  planContextMessages?: AcpChatMessage[]
  /** 计划卡紧凑嵌入模式（工作记录内默认开启） */
  compactPlan?: boolean
  onPlanStepAction?: (action: ChatPlanStepAction, entry: AcpPlanEntry, index: number) => void
  onPlanSelectTool?: (toolMessage: AcpChatMessage, entry: AcpPlanEntry) => void
  onPlanSelectArtifact?: (artifactMessage: AcpChatMessage, entry: AcpPlanEntry) => void
  /** 宿主可选：替换特定 tool 消息的整张卡片渲染（返回非 null 时生效，如自定义提议卡） */
  renderToolOverride?: (message: AcpChatMessage, ctx: { approvalSlot: ReactNode }) => ReactNode | null
  /** 宿主可选：工具失败时的自定义恢复/引导操作（渲染在折叠容器外） */
  renderToolFailureGuide?: (message: AcpChatMessage) => ReactNode
  /** 宿主可选：在助手/用户消息气泡尾部追加业务块（如领域提议列表、分步卡片） */
  renderMessageExtras?: (message: AcpChatMessage) => ReactNode
  /** 宿主可选：覆盖助手消息正文渲染（如结构化块、证据卡或错误态样式）；返回 null/undefined 回退默认 */
  renderAssistantBody?: (message: AcpChatMessage, ctx: AssistantBodyRenderContext) => ReactNode | null | undefined
  /** 宿主可选：覆盖「复制回答原文」文本；返回 null/空串隐藏复制按钮 */
  getCopyText?: (message: AcpChatMessage) => string | null
  /** 聊天 Markdown 主题（缺省 `light`） */
  theme?: ChatMarkdownTheme
}

export function ChatMessageBubble({
  message,
  inlinePresentSlots,
  inlineGenUiPatches,
  attachedPresentMessages,
  suppressPresentResult,
  runStatus,
  pendingPermission,
  onPermissionRespond,
  threadId,
  prompting,
  onGenerativeSubmit,
  onEditMessage,
  onForkMessage,
  onRewindMessage,
  renderBusinessResult,
  renderPlanCard,
  planContextMessages,
  compactPlan,
  onPlanStepAction,
  onPlanSelectTool,
  onPlanSelectArtifact,
  renderToolOverride,
  renderToolFailureGuide,
  renderMessageExtras,
  renderAssistantBody,
  getCopyText,
  theme = 'light',
}: ChatMessageBubbleProps) {
  const { renderMarkdown, renderInlineGenUi } = useChatUiContext()
  const [copied, setCopied] = useState(false)
  // 流式 chunk 不重置选择；思考落定只自动收起一次，之后仍可手动查看。
  const [thoughtOpen, setThoughtOpen] = useState(Boolean(message.streaming))
  const wasThinking = useRef(Boolean(message.streaming))
  useEffect(() => {
    if (message.role === 'thought' && wasThinking.current && !message.streaming) setThoughtOpen(false)
    wasThinking.current = Boolean(message.streaming)
  }, [message.role, message.streaming])
  const elapsedSeconds = useElapsedSeconds(message.createdAt, Boolean(message.streaming) && (message.role === 'thought' || !message.text.trim()), message.updatedAt)

  const copyText = async (text: string) => {
    if (!text || copied) return
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // 剪贴板异常静默（与图表复制一致）
    }
  }

  const active = Boolean(message.streaming)
  // 始终先按原文拆卡片，只有默认 Markdown 尾段参与吐字。
  const renderText = message.text
  const markdownClassName = useMemo(
    () =>
      cn(
        'markdown-preview agent-md min-w-0 max-w-full break-words text-[14px] [overflow-wrap:anywhere]',
        '[&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0',
        '[&_.mermaid]:my-2 [&_.mermaid]:overflow-x-auto [&_.mermaid]:rounded-md [&_.mermaid]:bg-muted/40 [&_.mermaid]:p-2',
      ),
    [],
  )
  const renderMarkdownNode = (mdText: string, mdStreaming: boolean, key?: number) => {
    if (renderMarkdown) {
      return <Fragment key={key}>{renderMarkdown({ text: mdText, streaming: mdStreaming, className: markdownClassName, theme })}</Fragment>
    }
    return (
      <PaceMarkdown.Provider key={JSON.stringify([threadId, message.id, key])} value>
        <ChatMarkdownLazy text={mdText} streaming={mdStreaming} className={markdownClassName} theme={theme} />
      </PaceMarkdown.Provider>
    )
  }

  if (message.role === 'system') {
    return (
      <BuiMessage from="system">
        {message.text}
      </BuiMessage>
    )
  }

  if (message.role === 'tool') {
    if (suppressPresentResult && !toolMessageNeedsApproval(message, pendingPermission)) {
      return (
        <AgentToolCallCard
          message={message}
          suppressBusinessResult
          pending={pendingPermission}
          onRespond={(optionId) => onPermissionRespond?.(optionId)}
          renderFailureGuide={renderToolFailureGuide}
        />
      )
    }
    if (renderToolOverride) {
      const approvalSlot = (
        <ToolApprovalSlot
          message={message}
          pending={pendingPermission}
          onRespond={(optionId) => onPermissionRespond?.(optionId)}
        />
      )
      const override = renderToolOverride(message, { approvalSlot })
      if (override != null) return <>{override}</>
    }
    // 富业务结果走独立入口：紧凑过程行 + 独立业务卡，单次调用只渲染一处。
    // 审批优先：待审批仍走工具卡（审批槽在折叠外），不进结果入口。
    const detail = message.toolContentText || message.text
    const needsApproval = toolMessageNeedsApproval(message, pendingPermission)
    if (
      !needsApproval &&
      isRichToolMessage(message) &&
      hasBusinessResult(detail, message.toolTitle, message.presentResult)
    ) {
      return (
        <AgentResultEntry
          message={message}
          threadId={threadId}
          prompting={prompting}
          onGenerativeSubmit={onGenerativeSubmit}
          pending={pendingPermission}
          onRespond={(optionId) => onPermissionRespond?.(optionId)}
          renderToolFailureGuide={renderToolFailureGuide}
          businessResultSlot={renderBusinessResult?.(message, { threadId, prompting, onGenerativeSubmit, compactResults: true })}
        />
      )
    }
    return (
      <AgentToolCallCard
        message={message}
        pending={pendingPermission}
        onRespond={(optionId) => onPermissionRespond?.(optionId)}
        renderFailureGuide={renderToolFailureGuide}
        businessResultSlot={renderBusinessResult?.(message, {})}
      />
    )
  }

  if (message.role === 'plan') {
    if (renderPlanCard) return <>{renderPlanCard(message)}</>
    if (!message.planEntries?.length && !message.planMarkdown?.trim()) return null
    return (
      <ChatPlanCard
        entries={message.planEntries ?? []}
        title={message.planTitle || (message.planMarkdown ? undefined : message.text.trim() || undefined)}
        markdown={message.planMarkdown}
        filePath={message.planFilePath}
        messages={planContextMessages}
        compact={compactPlan}
        onStepAction={onPlanStepAction}
        onSelectTool={onPlanSelectTool}
        onSelectArtifact={onPlanSelectArtifact}
      />
    )
  }

  if (message.role === 'thought') {
    const collapsedLabel = message.streaming
      ? '思考中'
      : '已思考'

    return (
      <div data-acp-probe="thought" data-message-id={message.id} className="mb-0 min-w-0">
        <BuiThinking
          state={message.streaming ? 'running' : 'done'}
          titleActive="思考中"
          titleDone={collapsedLabel}
          elapsedSeconds={elapsedSeconds}
          rows={[]}
          expanded={thoughtOpen}
          onToggle={() => setThoughtOpen((v) => !v)}
          partKey={`thought-${message.id}`}
          body={
            renderMarkdown ? (
              renderMarkdownNode(renderText, Boolean(message.streaming))
            ) : (
              <Suspense fallback={<ChatMarkdownFallback text={message.text} />}>
                {renderMarkdownNode(renderText, Boolean(message.streaming))}
              </Suspense>
            )
          }
        />
      </div>
    )
  }

  const isUser = message.role === 'user'
  const hasRichBlocks = (message.richBlocks?.length ?? 0) > 0
  const showEmptyStreaming = !isUser && message.streaming && !message.text.trim() && !hasRichBlocks
  const showStreaming = active && !isUser
  if (showEmptyStreaming && runStatus?.phase === 'thinking') return null

  return (
    <AgentChatItem
      variant="bubble"
      bare
      tone={isUser ? 'user' : 'agent'}
      align={isUser ? 'end' : 'start'}
      streaming={isUser ? Boolean(message.streaming) : active}
      probe={isUser ? 'user' : 'agent'}
      messageId={message.id}
      role={message.role}
    >
      {isUser ? (
        <BuiMessage
          from="user"
          actions={
            <>
              <button
                type="button"
                aria-label="复制正文"
                title="复制正文"
                onClick={() => void copyText(message.text)}
                className="flex size-8 items-center justify-center rounded-md text-muted-foreground/80 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
              >
                {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
              </button>
              {onEditMessage && message.text.trim() ? (
                <button
                  type="button"
                  aria-label="编辑后继续"
                  title="拿回输入框续改（发送后为新回合）"
                  onClick={() => onEditMessage(message.text)}
                  className="flex size-8 items-center justify-center rounded-md text-muted-foreground/80 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <Pencil className="size-3.5" />
                </button>
              ) : null}
              {onForkMessage ? (
                <button
                  type="button"
                  aria-label="从此处分支对话"
                  title="从此轮消息创建新分支会话"
                  disabled={prompting}
                  onClick={() => onForkMessage(message)}
                  className="flex size-8 items-center justify-center rounded-md text-muted-foreground/80 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40"
                >
                  <GitBranch className="size-3.5" />
                </button>
              ) : null}
              {onRewindMessage ? (
                <button
                  type="button"
                  aria-label="回退到此轮之前"
                  title="回退会话与文件改动至此轮之前"
                  disabled={prompting}
                  onClick={() => onRewindMessage(message)}
                  className="flex size-8 items-center justify-center rounded-md text-muted-foreground/80 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-40"
                >
                  <RotateCcw className="size-3.5" />
                </button>
              ) : null}
            </>
          }
        >
          {(message.attachments?.length ?? 0) > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {message.attachments!.map((att) => (
                <div
                  key={att.id}
                  className={cn(
                    'inline-flex max-w-[11rem] items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                    'border-primary-foreground/30 bg-primary-foreground/12',
                  )}
                  title={att.absolutePath ?? att.name}
                >
                  {att.kind === 'image' && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt=""
                      className="size-5 shrink-0 rounded object-cover"
                    />
                  ) : null}
                  <span className="min-w-0 truncate">{att.name}</span>
                </div>
              ))}
            </div>
          ) : null}
          {message.text.trim() ? (
            <div className="min-w-0 break-words whitespace-pre-wrap [overflow-wrap:anywhere]">
              {message.text}
            </div>
          ) : null}
          {hasRichBlocks ? <ChatRichBlocks blocks={message.richBlocks!} /> : null}
          {message.createdAt ? (
            <div className="flex items-center justify-end gap-0.5 pt-0.5 select-none font-mono text-[10px] text-muted-foreground/60">
              {new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </div>
          ) : null}
        </BuiMessage>
      ) : showEmptyStreaming ? (
        <AgentLoadingState label={runStatus?.label ?? (pendingPermission ? '等待批准' : '等待响应')} seconds={elapsedSeconds} awaitingApproval={runStatus?.phase === 'approval' || pendingPermission != null} />
      ) : (() => {
        const hasInline = Boolean(inlinePresentSlots?.size) || hasInlineGenUiFence(renderText)
        const defaultMarkdown = hasInline
          ? (() => {
              const parts = splitInlineContent(renderText)
              return (
                <MessageGenUiScopeProvider>
                  {parts.map((part, idx) => {
                if (part.kind === 'markdown') {
                  return renderMarkdownNode(part.text, showStreaming && idx === parts.length - 1, part.offset)
                }
                if (part.kind === 'gen-ui-inline') {
                  const cardId = `inline-gen-ui-${message.id}-${part.offset}`
                  const patches = inlineGenUiPatches?.get(cardId)
                  const inlineProps: InlineGenUiRenderProps = {
                    cardId,
                    raw: part.raw,
                    closed: part.closed,
                    streaming: showStreaming,
                    ...(patches?.length ? { patches } : {}),
                    threadId,
                    prompting,
                    onSubmit: onGenerativeSubmit,
                  }
                  return (
                    <div key={part.offset} data-testid="inline-gen-ui" className="my-3 min-w-0 max-w-full">
                      {renderInlineGenUi ? (
                        renderInlineGenUi(inlineProps)
                      ) : (
                        <Suspense
                          fallback={
                            <div
                              data-testid="gen-ui-loading"
                              className="rounded-xl border border-border/60 bg-card px-3 py-2 text-[11px] text-muted-foreground"
                            >
                              <BeuiAgentProgress label="正在加载交互视图…" elapsedSeconds={null} />
                            </div>
                          }
                        >
                          <InlineGenUiCardLazy {...inlineProps} />
                        </Suspense>
                      )}
                    </div>
                  )
                }
                const slot = inlinePresentSlots?.get(part.offset)
                return slot?.state === 'ready' && slot.message ? (
                  <div key={part.offset} data-testid="inline-present" className="my-3 min-w-0 max-w-full">
                    {renderBusinessResult?.(slot.message, { threadId, prompting, onGenerativeSubmit })}
                  </div>
                ) : slot?.state === 'streaming' ? (
                  <div key={part.offset} data-testid="inline-present-loading" className="my-3 rounded-xl border border-border/60 bg-card px-3 py-2">
                    <BeuiAgentProgress label="交互组件将在回答完成后嵌入此处" elapsedSeconds={null} />
                  </div>
                ) : (
                  <p key={part.offset} className="my-2 text-xs text-muted-foreground" role="status">
                    {slot?.state === 'duplicate' ? '该组件已在上文展示' : '引用的组件不可用，请查看工具结果或重新生成'}
                  </p>
                )
                  })}
                </MessageGenUiScopeProvider>
              )
            })()
          : renderText.trim()
            ? renderMarkdownNode(renderText, showStreaming)
            : null
        const defaultBody = (
          <>
            {defaultMarkdown ? (
              renderMarkdown ? defaultMarkdown : (
                <Suspense
                  fallback={
                    <ChatMarkdownFallback text={renderText} className={markdownClassName} />
                  }
                >
                  {defaultMarkdown}
                </Suspense>
              )
            ) : null}
            {hasRichBlocks ? <ChatRichBlocks blocks={message.richBlocks!} /> : null}
          </>
        )
        const customBody = renderAssistantBody?.(message, { streaming: showStreaming, theme, defaultBody })
        const body = customBody !== undefined && customBody !== null ? customBody : defaultBody
        const copySource =
          getCopyText !== undefined
            ? (getCopyText(message) ?? '')
            : hasInlineGenUiFence(message.text)
              ? stripInlineGenUiForCopy(message.text)
              : message.text
        return (
          <BuiMessage from="assistant" streaming={showStreaming}>
            <BeuiStreamingResponse streaming={showStreaming} actions={copySource ? (
              <button type="button" aria-label="复制回答原文" title="复制回答原文（Markdown）" onClick={() => void copyText(copySource)} className="flex size-8 items-center justify-center rounded-md text-muted-foreground/80 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring">
                {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
              </button>
            ) : null}>
              {body}
              {attachedPresentMessages?.length
                ? attachedPresentMessages.map((toolMsg) => (
                    <div key={toolMsg.id} data-testid="inline-present-auto" className="mt-3 min-w-0 max-w-full">
                      {renderBusinessResult?.(toolMsg, { threadId, prompting, onGenerativeSubmit })}
                    </div>
                  ))
                : null}
            </BeuiStreamingResponse>
          </BuiMessage>
        )
      })()}
      {renderMessageExtras?.(message)}
    </AgentChatItem>
  )
}
