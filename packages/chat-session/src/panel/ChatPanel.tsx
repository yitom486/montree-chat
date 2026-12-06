import { useMemo, useRef, type ReactNode } from 'react'
import {
  AgentPermissionCard,
  ChatActivityGroup,
  ChatMessageBubble,
  ChatPanelHeader,
  ChatUiProvider,
  useChatTimeline,
  useChatUiContext,
  type AssistantBodyRenderContext,
  type ChatCardHostBridge,
  type ChatMarkdownTheme,
  type ChatPlanStepAction,
  type ChatSlashCommand,
  type GenerativeSubmitPayload,
} from '@yitom/chat-ui'
import {
  mergePresentGenUiMessages,
  timelineRendersInlineApproval,
  type AcpPlanEntry,
  type ChatMessage,
} from '@yitom/chat-core'
import type { ChatSessionStore } from '../session/store.js'
import { useActiveThread, useChatActions, useChatSessionStore } from '../session/use-chat-session.js'
import { ChatComposer } from './ChatComposer.js'

export interface ChatRuntimeOption {
  id: string
  name: string
}

export interface ChatPanelProps {
  store: ChatSessionStore
  /** 聊天 Markdown 主题（透传给 `ChatMessageBubble`；缺省 `light`）。 */
  theme?: ChatMarkdownTheme
  /** 运行时下拉选项；切换经 `selectRuntime(optionId)` 直写 `modelConfig`。 */
  runtimes: ChatRuntimeOption[]
  /** 思考档下拉选项；缺省（`undefined`/空数组）时不渲染思考档下拉。 */
  thoughtOptions?: string[]
  /** 根节点 className 透传（包内只给最小可用结构，不写应用主题）。 */
  className?: string
  /** 可选面板头标题（传入时渲染标准 `ChatPanelHeader`） */
  headerTitle?: ReactNode
  /** 可选面板头状态徽章 */
  statusBadge?: ReactNode
  /** 可选面板头右侧操作区 */
  headerActions?: ReactNode
  /** 可选 `/` 斜杠命令列表 */
  commands?: readonly ChatSlashCommand[]
  /** 可选运行中中途引导回调 */
  onSteer?: (text: string) => void
  /** 可选输入框占位文案 */
  placeholder?: string
  /**
   * 富业务结果槽（G1）：宿主业务卡渲染。缺省不渲染。
   */
  renderBusinessResult?: (
    message: ChatMessage,
    opts: {
      threadId?: string
      prompting?: boolean
      onGenerativeSubmit?: (payload: GenerativeSubmitPayload) => void
      compactResults?: boolean
    },
  ) => ReactNode
  /** 计划卡槽（G1）：缺省回退内置 `ChatPlanCard`。 */
  renderPlanCard?: (message: ChatMessage) => ReactNode
  /** 可选：将非空 `role: 'plan'` 提升为主时间线独立任务卡展示 */
  promotePlan?: boolean
  onPlanStepAction?: (action: ChatPlanStepAction, entry: AcpPlanEntry, index: number) => void
  onPlanSelectTool?: (toolMessage: ChatMessage, entry: AcpPlanEntry) => void
  onPlanSelectArtifact?: (artifactMessage: ChatMessage, entry: AcpPlanEntry) => void
  /** 宿主可选：替换特定 tool 消息的整张卡片渲染 */
  renderToolOverride?: (message: ChatMessage, ctx: { approvalSlot: ReactNode }) => ReactNode | null
  /** 宿主可选：工具失败时的自定义恢复/引导操作 */
  renderToolFailureGuide?: (message: ChatMessage) => ReactNode
  /** 宿主可选：在助手/用户消息气泡尾部追加业务块 */
  renderMessageExtras?: (message: ChatMessage) => ReactNode
  /** 宿主可选：覆盖助手消息正文渲染 */
  renderAssistantBody?: (message: ChatMessage, ctx: AssistantBodyRenderContext) => ReactNode | null | undefined
  /** 宿主可选：覆盖复制回答原文文本 */
  getCopyText?: (message: ChatMessage) => string | null
  /** 宿主可选：将某条工具/过程消息提升为主时间线单条展示 */
  isPromotedMessage?: (msg: ChatMessage, allMessages: ChatMessage[]) => boolean
  /**
   * 生成式提交（G2）：缺省不干扰。
   */
  onGenerativeSubmit?: (payload: GenerativeSubmitPayload) => void
  /**
   * 用户消息“编辑后继续”（G6）：缺省不渲染编辑按钮。
   */
  onEditMessage?: (text: string) => void
  /**
   * 统一卡片宿主桥（可选）：自动与 `store` 的线程级轻状态快照持久化联动。
   */
  cardHostBridge?: ChatCardHostBridge
  /**
   * 运行时切换后钩（P3 可选）。
   */
  onRuntimeChange?: (runtimeId: string) => void
}

const EMPTY_MESSAGES: ChatMessage[] = []

/**
 * 可工作的最小聊天面板（S2）：业务代码只调此组件即工作。
 * 壳级布局（侧栏/底栏/滚动容器）由应用自备，包内只给最小可用结构 + className 透传。
 *
 * - 时间线：`useChatTimeline(messages)` 分组；`message` 项用 `ChatMessageBubble`
 *   （回调全接 store/transport，见下）；`work-log` 复用 `ChatActivityGroup`，
 *   与宿主共用进度摘要、最新工具行与回合落定后的历史折叠行为。
 * - 审批：`AgentPermissionCard` 接 `respondPermission`（`transport.respondPermission
 *   + clearPermission`，见 `useChatActions`）。
 * - 顶部最小模型行：runtime `<select>`（`selectRuntime`）+ thinking `<select>`
 *   （`setThinking`，无 `thoughtOptions` 则不渲染）。
 * - 底部 `ChatComposer`。
 */
export function ChatPanel({
  store,
  theme = 'light',
  runtimes,
  thoughtOptions,
  className,
  headerTitle,
  statusBadge,
  headerActions,
  commands,
  onSteer,
  placeholder,
  renderBusinessResult,
  renderPlanCard,
  promotePlan,
  onPlanStepAction,
  onPlanSelectTool,
  onPlanSelectArtifact,
  renderToolOverride,
  renderToolFailureGuide,
  renderMessageExtras,
  renderAssistantBody,
  getCopyText,
  isPromotedMessage,
  onGenerativeSubmit,
  onEditMessage,
  cardHostBridge,
  onRuntimeChange,
}: ChatPanelProps) {
  const state = useChatSessionStore(store)
  const thread = useActiveThread(store)
  const actions = useChatActions(store)
  const parentUiContext = useChatUiContext()
  const activeThreadIdRef = useRef(thread?.id)
  activeThreadIdRef.current = thread?.id

  const panelUiContext = useMemo(() => {
    const parentBridge = parentUiContext.cardHostBridge
    const mergedBridge: ChatCardHostBridge = {
      ...(parentBridge ?? {}),
      ...(cardHostBridge ?? {}),
      getInitialCardState: (cardId: string) => {
        const direct = cardHostBridge?.getInitialCardState?.(cardId)
        if (direct !== undefined) return direct
        const fromParent = parentBridge?.getInitialCardState?.(cardId)
        if (fromParent !== undefined) return fromParent
        const tid = activeThreadIdRef.current
        const currentThread = tid
          ? store.getState().threads.find((t) => t.id === tid)
          : undefined
        return currentThread?.uiContextByCardId?.[cardId]?.state
      },
      onUpdateModelContext: (snapshot) => {
        store.updateCardUiContext(snapshot, activeThreadIdRef.current)
        cardHostBridge?.onUpdateModelContext?.(snapshot)
        parentBridge?.onUpdateModelContext?.(snapshot)
      },
    }
    return {
      ...parentUiContext,
      cardHostBridge: mergedBridge,
    }
  }, [cardHostBridge, parentUiContext, store])

  const messages = thread?.feed.messages ?? EMPTY_MESSAGES
  const inlineGenUiPatches = useMemo(
    () => mergePresentGenUiMessages(messages).inlineGenUiPatches,
    [messages],
  )
  const timeline = useChatTimeline(messages, {
    pendingToolCallId: state.pendingPermission?.toolCallId ?? null,
    scopeKey: thread?.id ?? 'default',
    isPromotedMessage,
    promotePlan,
  })

  const thinkingValue = state.modelConfig.thinkingLevel ?? thoughtOptions?.[0] ?? ''

  return (
    <ChatUiProvider value={panelUiContext}>
    <div className={className ?? 'flex min-h-0 flex-1 flex-col'} data-testid="chat-panel">
      {headerTitle || statusBadge || headerActions ? (
        <ChatPanelHeader
          title={headerTitle ?? '对话'}
          status={statusBadge}
          actions={headerActions}
        />
      ) : null}
      {runtimes.length > 0 ? (
        <div
          data-testid="chat-model-row"
          className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/50 px-3 py-1.5 text-xs"
        >
          <select
            data-testid="chat-runtime-select"
            aria-label="运行时"
            value={state.modelConfig.runtimeId}
            onChange={(e) => {
              actions.selectRuntime(e.target.value)
              onRuntimeChange?.(e.target.value)
            }}
            className="h-7 rounded-md border border-border/60 bg-background px-2 text-xs text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {runtimes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {thoughtOptions && thoughtOptions.length > 0 ? (
            <select
              data-testid="chat-thinking-select"
              aria-label="思考档"
              value={thinkingValue}
              onChange={(e) => actions.setThinking(e.target.value)}
              className="h-7 rounded-md border border-border/60 bg-background px-2 text-xs text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              {thoughtOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}
      <div data-testid="chat-timeline" className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {timeline.map((item) =>
          item.kind === 'message' ? (
            <ChatMessageBubble
              key={item.key}
              message={item.message}
              inlineGenUiPatches={inlineGenUiPatches}
              threadId={thread?.id}
              theme={theme}
              pendingPermission={state.pendingPermission}
              onPermissionRespond={actions.respondPermission}
              renderBusinessResult={renderBusinessResult}
              renderPlanCard={renderPlanCard}
              planContextMessages={messages}
              onPlanStepAction={onPlanStepAction}
              onPlanSelectTool={onPlanSelectTool}
              onPlanSelectArtifact={onPlanSelectArtifact}
              renderToolOverride={renderToolOverride}
              renderToolFailureGuide={renderToolFailureGuide}
              renderMessageExtras={renderMessageExtras}
              renderAssistantBody={renderAssistantBody}
              getCopyText={getCopyText}
              onGenerativeSubmit={onGenerativeSubmit}
              onEditMessage={onEditMessage}
            />
          ) : (
            <div key={item.key} data-testid="chat-work-log">
              <ChatActivityGroup
                group={item}
                theme={theme}
                threadId={thread?.id}
                pendingPermission={state.pendingPermission}
                onPermissionRespond={actions.respondPermission}
                renderBusinessResult={renderBusinessResult}
                renderPlanCard={renderPlanCard}
                planContextMessages={messages}
                onPlanStepAction={onPlanStepAction}
                onPlanSelectTool={onPlanSelectTool}
                onPlanSelectArtifact={onPlanSelectArtifact}
                renderToolOverride={renderToolOverride}
                renderToolFailureGuide={renderToolFailureGuide}
                renderMessageExtras={renderMessageExtras}
                renderAssistantBody={renderAssistantBody}
                getCopyText={getCopyText}
                onGenerativeSubmit={onGenerativeSubmit}
                onEditMessage={onEditMessage}
              />
            </div>
          ),
        )}
      </div>
      {state.pendingPermission && !timelineRendersInlineApproval(timeline, state.pendingPermission.toolCallId) ? (
        <AgentPermissionCard
          pending={state.pendingPermission}
          onRespond={actions.respondPermission}
        />
      ) : null}
      <ChatComposer
        onSend={actions.sendText}
        commands={commands}
        onSteer={onSteer}
        placeholder={placeholder}
      />
    </div>
    </ChatUiProvider>
  )
}
