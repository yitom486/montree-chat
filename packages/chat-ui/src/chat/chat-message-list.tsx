/**
 * `ChatMessageList`（C6，自宿主 `ThreadMessageList` 整搬改名）。
 * 通用列表编排：assistant-ui runtime/provider/viewport、可见历史窗口与分页、
 * 时间线/气泡编排、贴底跟滚/上翻保持/滚动恢复、回到底部按钮、运行状态行。
 * 只吃 `ChatMessage[]` + 稳定线程身份 + 运行状态 + 滚动快照初值/变更通知 +
 * 可选业务渲染槽位；不读任何宿主 store/IPC/reader/持久化键，不 import `@/`。
 * 快照落盘由宿主经 `onScrollSnapshot` 执行，回调携带绑定线程 id，
 * 不在延迟回调里临时读活动线程（快速切换后不会写进新线程）。
 */
import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react'
import { ArrowDown } from 'lucide-react'
import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useExternalStoreRuntime,
} from '@assistant-ui/react'
import { planInlinePresent, timelineRendersInlineApproval } from '@yitom/chat-core'
import type { ChatMessage } from '@yitom/chat-core'
import { useChatTimeline } from '../headless/use-chat-timeline.js'
import {
  CHAT_HISTORY_INITIAL_COUNT,
  CHAT_HISTORY_PAGE_STEP,
  resolveScrollViewport,
  sliceChatWindow,
  type ChatScrollSnapshot,
} from '../headless/chat-history-window.js'
import { ChatMessageBubble } from './agent-message-bubble.js'
import { ChatActivityGroup, type ChatWorkLogItem } from './chat-activity-group.js'
import { AgentLoadingState, currentRunStatus } from '../primitives/AgentLoadingState.js'
import { AgentPermissionCard, type AgentApprovalPending } from './agent-permission-card.js'
import { AGENT_CHAT_COL_CLASS } from '../primitives/AgentChatItem.js'
import {
  ChatUiProvider,
  useChatUiContext,
  type ChatCardHostBridge,
  type ChatMarkdownComponents,
  type ChatMarkdownControls,
  type ChatMarkdownRenderProps,
  type ChatUiContextValue,
  type InlineGenUiRenderProps,
} from './chat-ui-context.js'
import { logAcpLayoutProbe } from '../primitives/layout-probe.js'
import { isChatUiDev } from '../primitives/dev-log.js'
import { cn } from '../primitives/cn.js'
import { ListMotion, reduceMotion } from './stream-motion.js'
import { useStreamFollow } from './use-stream-follow.js'

/** 业务透传（与 `ChatMessageBubble` 同名同义，宿主原值直传）。 */
type ChatMessageListBubbleContext = Omit<Pick<ComponentProps<typeof ChatMessageBubble>,
  | 'pendingPermission'
  | 'theme'
  | 'onPermissionRespond'
  | 'onEditMessage'
  | 'onForkMessage'
  | 'onRewindMessage'
  | 'threadId'
  | 'prompting'
  | 'onGenerativeSubmit'
  | 'renderBusinessResult'
  | 'renderPlanCard'
  | 'onPlanStepAction'
  | 'onPlanSelectTool'
  | 'onPlanSelectArtifact'
  | 'renderToolOverride'
  | 'renderToolFailureGuide'
  | 'renderMessageExtras'
  | 'renderAssistantBody'
  | 'getCopyText'
>, 'pendingPermission'> & {
  /** 当前待审批（无则 null；缺省 null） */
  pendingPermission?: AgentApprovalPending | null
  /** 宿主可选：将某条工具/过程消息提升为主时间线单条展示 */
  isPromotedMessage?: (msg: ChatMessage, allMessages: ChatMessage[]) => boolean
  /** 可选：将非空 `role: 'plan'` 提升为主时间线独立任务卡展示 */
  promotePlan?: boolean
}

export interface ChatMessageListProps extends ChatMessageListBubbleContext, HTMLAttributes<HTMLDivElement> {
  /** 包权威 feed 消息（宿主经 `useAcpActiveMessages` 等订阅后传入） */
  messages: ChatMessage[]
  /**
   * 稳定线程身份：时间线 `scopeKey`、滚动快照绑定、气泡 `threadId` 均用此值。
   * 宿主切线程时改 `key` 重挂载（与旧 `ThreadMessageList` 一致），迟到回调仍带旧 id。
   */
  threadId: string
  /** 回合进行中（宿主 `prompting` 直传；缺省 false） */
  prompting?: boolean
  /**
   * 线程用量后缀文案（如“已用 8.3k tokens”，宿主 `formatUsageText` 计算后传入；
   * 只在 thinking/composing 相且有值时显示；缺省不显示）。
   */
  usageText?: string
  /** 滚动快照初值（宿主按线程记忆传入；无则贴底） */
  initialScroll?: ChatScrollSnapshot | null
  /** 滚动快照变更通知（宿主落盘；首参即绑定线程 id） */
  onScrollSnapshot?: (threadId: string, snapshot: ChatScrollSnapshot) => void
  /** 外部消息容器 ref（宿主右键选区/布局探针共用；缺省包内自持） */
  contentRef?: Ref<HTMLDivElement>
  /** 底部哨兵 ref（外部滚动定位契约；缺省包内自持） */
  bottomRef?: Ref<HTMLDivElement>
  /** 空态（宿主品牌标识/认证提示/运行时名；无消息时渲染；缺省空） */
  emptyState?: ReactNode
  /**
   * 工作记录渲染槽（缺省包内 `ChatActivityGroup` + 同组业务透传；
   * 仅当宿主需要替换整组渲染时传入）。
   */
  renderWorkLog?: (group: ChatWorkLogItem, running: boolean) => ReactNode
  /**
   * 每条消息气泡下方追加的宿主内容（朗读按钮、来源标签等）。缺省不渲染，
   * DOM 与未提供时一致（不新增包裹层）。`message.id` 即宿主原始消息 id，
   * 宿主可据此回查自己的数据；空内容时返回 `null` 即可不占位。
   */
  renderMessageFooter?: (message: ChatMessage) => ReactNode
  /**
   * 外链点击拦截：返回 `true` 表示宿主已处理（组件 `preventDefault`），返回 `false` 保留默认。
   * 桌面宿主（Tauri / Electron）必须接管，否则 webview 会就地导航。
   */
  onLinkClick?: (href: string) => boolean | void
  /** 自定义 URL 策略（覆盖默认 `sanitizeAgentUrl`） */
  urlTransform?: (url: string, key?: string) => string
  /** 段落/列表项/表格单元格（`p`/`li`/`td`/`th`）内子节点转换 */
  transformMarkdownChildren?: (children: ReactNode) => ReactNode
  /** 叠加或覆盖 Markdown 标签渲染组件 */
  markdownComponents?: ChatMarkdownComponents
  /** Streamdown 控件配置 */
  markdownControls?: ChatMarkdownControls
  /** 替换列表内 Markdown 正文渲染器 */
  renderMarkdown?: (props: ChatMarkdownRenderProps) => ReactNode
  /** 声明式 UI 的 Mermaid 图表渲染槽 */
  renderMermaid?: (source: string) => ReactNode
  /** 可选：覆盖助手正文内联 ` ```gen-ui ` 流式片段渲染器 */
  renderInlineGenUi?: (props: InlineGenUiRenderProps) => ReactNode
  genUiOptions?: ChatUiContextValue['genUiOptions']
  /** 声明式 UI 宿主扩展组件目录（透传给内联 `gen-ui` 卡片） */
  genUiCatalog?: ChatUiContextValue['genUiCatalog']
  /** 声明式 UI 卡片内 `action: "callTool"` 工具回调 */
  onGenUiCallTool?: ChatUiContextValue['onGenUiCallTool']
  /** 声明式 UI 卡片宿主动作回调 */
  onGenUiAction?: ChatUiContextValue['onGenUiAction']
  /** 声明式 UI 卡片交互状态变更回调 */
  onGenUiStateChange?: ChatUiContextValue['onGenUiStateChange']
  /** 声明式 UI 卡片初始状态恢复函数 */
  getGenUiInitialState?: ChatUiContextValue['getGenUiInitialState']
  /** 统一卡片宿主桥（同时服务 GenUiCard / ReactArtifactCard / McpAppCard） */
  cardHostBridge?: ChatCardHostBridge
  /** 点击工具调用或资源链接中的文件路径/行号定位时回调 */
  onOpenLocation?: ChatUiContextValue['onOpenLocation']
  /** 渲染工具调用内嵌的实时 ACP 终端输出 */
  renderEmbeddedTerminal?: ChatUiContextValue['renderEmbeddedTerminal']
  /** 点击工具调用引用的子代理会话时回调 */
  onOpenSubagentSession?: ChatUiContextValue['onOpenSubagentSession']
  /** 多待审批队列翻页上下文 */
  permissionQueue?: ChatUiContextValue['permissionQueue']
  // 其余未知 props（`className/style/onContextMenu/data-*` 等）透传根容器：
  // 右键外壳 `asChild` 经 Slot 把 `onContextMenu` 注入直接子节点，
  // 宿主传包组件作子节点时由此落在根 div，行为与旧裸 div 一致。
}

export interface ChatMessageListHandle {
  /** 回到底部并恢复跟随（宿主右键“回到底部”等经此调用） */
  scrollToBottom: () => void
}

/**
 * 平滑滚到底：部分环境（jsdom、老 WebView）没有 `Element.scrollTo`，
 * 直接调用会抛 TypeError 打断整个渲染。缺方法时退回设置 `scrollTop`。
 */
function scrollToBottomOf(el: HTMLElement, behavior: ScrollBehavior) {
  if (typeof el.scrollTo === 'function') {
    el.scrollTo({ top: el.scrollHeight, behavior })
    return
  }
  el.scrollTop = el.scrollHeight
}

function assignRef(ref: Ref<HTMLDivElement> | undefined, el: HTMLDivElement | null) {
  if (!ref) return
  if (typeof ref === 'function') {
    ref(el)
    return
  }
  ;(ref as RefObject<HTMLDivElement | null>).current = el
}

export const ChatMessageList = memo(function ChatMessageList(
  props: ChatMessageListProps & { ref?: Ref<ChatMessageListHandle> },
) {
  const {
    messages,
    threadId,
    prompting = false,
    pendingPermission = null,
    usageText,
    initialScroll,
    onScrollSnapshot,
    contentRef: contentRefProp,
    bottomRef: bottomRefProp,
    emptyState,
    renderWorkLog,
    renderMessageFooter,
    onLinkClick,
    urlTransform,
    transformMarkdownChildren,
    markdownComponents,
    markdownControls,
    renderMarkdown,
    renderMermaid,
    renderInlineGenUi,
    genUiOptions,
    genUiCatalog,
    onGenUiCallTool,
    onGenUiAction,
    onGenUiStateChange,
    getGenUiInitialState,
    cardHostBridge,
    onOpenLocation,
    renderEmbeddedTerminal,
    onOpenSubagentSession,
    permissionQueue,
    ref,
    theme,
    onPermissionRespond,
    onEditMessage,
    onForkMessage,
    onRewindMessage,
    onGenerativeSubmit,
    renderBusinessResult,
    renderPlanCard,
    onPlanStepAction,
    onPlanSelectTool,
    onPlanSelectArtifact,
    renderToolOverride,
    renderToolFailureGuide,
    renderMessageExtras,
    renderAssistantBody,
    getCopyText,
    isPromotedMessage,
    promotePlan,
    // 根 DOM 透传：右键外壳 `asChild` 经 Slot 把 `onContextMenu` 等注入直接子节点，
    // 此处铺根 div（className 与内部合并），行为与旧裸 div 一致。
    className: rootClassName,
    ...rootDomProps
  } = props
  const bubbleContext = {
    theme,
    onPermissionRespond,
    onEditMessage,
    onGenerativeSubmit,
    renderBusinessResult,
    renderPlanCard,
    renderToolOverride,
    renderToolFailureGuide,
    renderMessageExtras,
    renderAssistantBody,
    getCopyText,
  }
  const [nowMs, setNowMs] = useState(() => Date.now())
  // 宿主能力经 context 下传：气泡、工具卡里渲染的 Markdown 都能拿到外链拦截与渲染定制
  const parentUiContext = useChatUiContext()
  const uiContext = useMemo(
    () => ({
      ...parentUiContext,
      ...(onLinkClick !== undefined ? { onLinkClick } : {}),
      ...(urlTransform !== undefined ? { urlTransform } : {}),
      ...(transformMarkdownChildren !== undefined ? { transformMarkdownChildren } : {}),
      ...(markdownComponents !== undefined
        ? {
            markdownComponents: parentUiContext.markdownComponents
              ? { ...parentUiContext.markdownComponents, ...markdownComponents }
              : markdownComponents,
          }
        : {}),
      ...(markdownControls !== undefined ? { markdownControls } : {}),
      ...(renderMarkdown !== undefined ? { renderMarkdown } : {}),
      ...(renderMermaid !== undefined ? { renderMermaid } : {}),
      ...(renderInlineGenUi !== undefined ? { renderInlineGenUi } : {}),
      ...(genUiOptions !== undefined
        ? { genUiOptions: { ...parentUiContext.genUiOptions, ...genUiOptions } }
        : {}),
      ...(genUiCatalog !== undefined
        ? {
            genUiCatalog: parentUiContext.genUiCatalog
              ? { ...parentUiContext.genUiCatalog, ...genUiCatalog }
              : genUiCatalog,
          }
        : {}),
      ...(onGenUiCallTool !== undefined ? { onGenUiCallTool } : {}),
      ...(onGenUiAction !== undefined ? { onGenUiAction } : {}),
      ...(onGenUiStateChange !== undefined ? { onGenUiStateChange } : {}),
      ...(getGenUiInitialState !== undefined ? { getGenUiInitialState } : {}),
      ...(cardHostBridge !== undefined
        ? {
            cardHostBridge: parentUiContext.cardHostBridge
              ? { ...parentUiContext.cardHostBridge, ...cardHostBridge }
              : cardHostBridge,
          }
        : {}),
      ...(onOpenLocation !== undefined ? { onOpenLocation } : {}),
      ...(renderEmbeddedTerminal !== undefined ? { renderEmbeddedTerminal } : {}),
      ...(onOpenSubagentSession !== undefined ? { onOpenSubagentSession } : {}),
      ...(permissionQueue !== undefined ? { permissionQueue } : {}),
    }),
    [
      parentUiContext,
      onLinkClick,
      urlTransform,
      transformMarkdownChildren,
      markdownComponents,
      markdownControls,
      renderMarkdown,
      renderMermaid,
      renderInlineGenUi,
      genUiOptions,
      genUiCatalog,
      onGenUiCallTool,
      onGenUiAction,
      onGenUiStateChange,
      getGenUiInitialState,
      cardHostBridge,
      onOpenLocation,
      renderEmbeddedTerminal,
      onOpenSubagentSession,
      permissionQueue,
    ],
  )
  const streamingAny = messages.some((m) => m.streaming) || prompting
  const runStatus = currentRunStatus(messages, pendingPermission != null, prompting)
  // 底部状态行显隐：有可见流式内容（思考/带文本回答）时让位；
  // 空占位（首包未到的 agent 空壳）只在 thinking 相让位给底部行（气泡自身返回 null），
  // 工具运行/组织回答等阶段气泡自带状态行，底部行让位，避免双行。
  const streamingContent = messages.some((m) => m.streaming && (m.role === 'thought' || (m.role === 'agent' && (Boolean(m.text.trim()) || Boolean(m.richBlocks?.length)))))
  const emptyPlaceholder = messages.some((m) => m.streaming && m.role === 'agent' && !m.text.trim() && !m.richBlocks?.length)
  const showRunStatusRow = prompting && !streamingContent && (runStatus.phase === 'thinking' || !emptyPlaceholder)
  const runStartedAt = messages.findLast(message => message.role === 'user')?.createdAt
  const viewportRef = useRef<HTMLDivElement>(null)
  const contentInnerRef = useRef<HTMLDivElement | null>(null)
  const isNearBottomRef = useRef(initialScroll?.pinned !== false)
  // 用户上翻看历史的意图（可信滚轮/触摸）：真向上滚轮或触摸滑动时置位；
  // 向下滚回底部或点「回到底部」时复位。置位期间新回合不抢滚动位置。
  const userScrolledUpRef = useRef(initialScroll?.pinned === false)
  const streamingAnyRef = useRef(streamingAny)
  streamingAnyRef.current = streamingAny
  const prevScrollTopRef = useRef<number | null>(null)
  const draggingScrollbarRef = useRef(false)
  const submittedWhileReading = useRef(false)
  const programmaticScrollUntilRef = useRef(0)
  const onScrollSnapshotRef = useRef(onScrollSnapshot)
  onScrollSnapshotRef.current = onScrollSnapshot
  const initialScrollRef = useRef(initialScroll)

  const setContentRef = useCallback((el: HTMLDivElement | null) => {
    contentInnerRef.current = el
    assignRef(contentRefProp, el)
  }, [contentRefProp])

  const checkNearBottom = useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    const prevTop = prevScrollTopRef.current
    const curTop = el.scrollTop
    prevScrollTopRef.current = curTop
    const distance = el.scrollHeight - curTop - el.clientHeight
    // Layout shifts from cards and focus changes can also reduce scrollTop.
    const scrolledUp = draggingScrollbarRef.current && prevTop !== null && curTop < prevTop - 1
    if (scrolledUp && distance > 2 && Date.now() >= programmaticScrollUntilRef.current) {
      userScrolledUpRef.current = true
      programmaticScrollUntilRef.current = 0
    }
    const near = distance <= (userScrolledUpRef.current ? 2 : 96)
    // 主动离底后，必须真正滚回底部才恢复跟随。
    if (near) {
      submittedWhileReading.current = false
      userScrolledUpRef.current = false
      programmaticScrollUntilRef.current = 0
    }
    const inProgrammaticScroll = Date.now() < programmaticScrollUntilRef.current
    // 非用户上翻导致的短暂离底（平滑滚底中或回合内高卡片撑高）不回写快照也不改窗口
    if (!near && !userScrolledUpRef.current && (inProgrammaticScroll || (streamingAnyRef.current && !scrolledUp))) {
      return
    }
    // 只有用户真实上翻看历史（滚轮/触摸或上拖滚动条）才冻结分页窗；
    // 被动因高卡片/iframe 撑高 scrollHeight 导致离底但 scrollTop 未上移时（含回合刚结束的尾包窗口），
    // 不得冻结 chatWindow.start，否则紧接着落地的助手回复会被 sliceChatWindow 裁在屏外。
    const detachedForHistory = !near && (userScrolledUpRef.current || scrolledUp)
    isNearBottomRef.current = !detachedForHistory
    // 离底看历史时冻结当前窗口；重新贴底才恢复底锚跟随新消息。
    setChatWindow((prev) => {
      const start = detachedForHistory
        ? prev.start ?? Math.max(0, messagesLengthRef.current - prev.count)
        : near
          ? null
          : prev.start
      return start === prev.start ? prev : { ...prev, start }
    })
    // 滚动快照即通知宿主落盘：离底/贴底翻转不依赖后续 scroll 事件
    //（无位移滚轮、程序化滚动可能无事件，导致历史恢复读不到）。
    // 高频但宿主侧无订阅者重渲染，落盘由宿主 persist 节流合并。
    // 携带绑定线程 id，不临时读活动线程：切线程后本实例迟到回调仍写旧线程。
    const pinnedSnapshot = !detachedForHistory
    onScrollSnapshotRef.current?.(threadId, {
      scrollTop: curTop,
      pinned: pinnedSnapshot,
      windowStart: pinnedSnapshot
        ? null
        : windowRef.current.start ?? Math.max(0, messagesLengthRef.current - windowRef.current.count),
      windowCount: windowRef.current.count,
    })
  }, [threadId])

  // 每个列表独立跟随，缺少测量能力时交回 Viewport。
  const { motion, supported } = useStreamFollow(
    threadId, viewportRef, contentInnerRef, isNearBottomRef, userScrolledUpRef, streamingAnyRef,
  )

  // 新发送提问或进入思考：重置贴底并滚到底部
  const lastUserMsgId = useMemo(
    () => messages.findLast((m) => m.role === 'user')?.id,
    [messages],
  )
  const prevUserMsgIdRef = useRef(lastUserMsgId)
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const mark = (e: Event) => {
      if ('deltaY' in e && typeof (e as WheelEvent).deltaY === 'number') {
        const { deltaY } = e as WheelEvent
        if (deltaY < 0) {
          userScrolledUpRef.current = true
          programmaticScrollUntilRef.current = 0
        } else if (deltaY > 0 && isNearBottomRef.current) {
          userScrolledUpRef.current = false
        }
      } else {
        userScrolledUpRef.current = true
        programmaticScrollUntilRef.current = 0
      }
    }
    let frame: number | undefined
    const onDisclosure = (event: MouseEvent) => {
      const control = event.target instanceof Element ? event.target.closest('summary, [aria-expanded]') : null
      if (!control || !el.contains(control) || control.hasAttribute('aria-haspopup')) return
      const opening = control.matches('summary')
        ? !control.parentElement?.hasAttribute('open')
        : control.getAttribute('aria-expanded') === 'false'
      if (opening) mark(event)
      if (frame !== undefined) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(checkNearBottom)
    }
    const onPointerDown = (event: PointerEvent) => {
      const left = el.getBoundingClientRect().left + el.clientLeft
      draggingScrollbarRef.current = event.target === el && (event.clientX < left || event.clientX >= left + el.clientWidth)
      if (draggingScrollbarRef.current) programmaticScrollUntilRef.current = 0
    }
    const endDrag = () => { draggingScrollbarRef.current = false }
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.target instanceof Element &&
        event.target.closest('input, textarea, select, [contenteditable], [role=slider]')) return
      if (['ArrowUp', 'PageUp', 'Home'].includes(event.key) || (event.key === ' ' && event.shiftKey)) mark(event)
    }
    el.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointerup', endDrag, true)
    window.addEventListener('pointercancel', endDrag, true)
    el.addEventListener('keydown', onKey)
    el.addEventListener('click', onDisclosure, true)
    el.addEventListener('wheel', mark, { passive: true, capture: true })
    el.addEventListener('touchmove', mark, { passive: true })
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      endDrag()
      el.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointerup', endDrag, true)
      window.removeEventListener('pointercancel', endDrag, true)
      el.removeEventListener('keydown', onKey)
      el.removeEventListener('click', onDisclosure, true)
      el.removeEventListener('wheel', mark, { capture: true })
      el.removeEventListener('touchmove', mark)
    }
  }, [checkNearBottom])
  useEffect(() => {
    const newTurn = lastUserMsgId && lastUserMsgId !== prevUserMsgIdRef.current
    if (newTurn) submittedWhileReading.current = userScrolledUpRef.current
    if (submittedWhileReading.current && userScrolledUpRef.current) {
      // Keep late tools and replies in the window without moving the reader.
      setChatWindow(prev => prev.start === null || prev.start + prev.count >= messages.length
        ? prev
        : { ...prev, count: messages.length - prev.start })
    } else if (newTurn) {
      // 新提问属于用户主动开始的新回合，恢复最新窗口（用户正在看历史时不抢位置）。
      isNearBottomRef.current = true
      programmaticScrollUntilRef.current = Date.now() + 800
      prevScrollTopRef.current = null
      setChatWindow((prev) => (prev.start !== null ? { ...prev, start: null } : prev))
      const el = viewportRef.current
      if (el) {
        scrollToBottomOf(el, reduceMotion() ? 'instant' : 'smooth')
      }
    }
    prevUserMsgIdRef.current = lastUserMsgId
  }, [lastUserMsgId, messages.length])

  useEffect(() => {
    if (prompting && isNearBottomRef.current && !userScrolledUpRef.current) {
      const el = viewportRef.current
      if (el) {
        el.scrollTop = el.scrollHeight
        prevScrollTopRef.current = el.scrollTop
      }
    }
  }, [prompting])

  // 初次装载：有离底快照则恢复位置，否则贴底。
  // 用被动 effect：子级视口自身的挂载置底先跑，本级后跑才盖得住；
  // 挂载后 rAF 再补一次，防懒加载块撑高后的跟滚。
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const saved = initialScrollRef.current
    if (!saved || saved.pinned !== false) {
      el.scrollTop = el.scrollHeight
      prevScrollTopRef.current = el.scrollTop
      return
    }
    el.scrollTop = saved.scrollTop
    prevScrollTopRef.current = el.scrollTop
    // 挂载后下一帧再设一次：子级 autoScroll 与懒加载块撑高都可能抢置底，
    // 用户一帧内无法操作，无条件补设是安全的。
    const frame = requestAnimationFrame(() => {
      const target = viewportRef.current
      if (target) {
        target.scrollTop = saved.scrollTop
        prevScrollTopRef.current = target.scrollTop
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [threadId])

  const handleScrollToBottom = useCallback(() => {
    submittedWhileReading.current = false
    isNearBottomRef.current = true
    userScrolledUpRef.current = false
    programmaticScrollUntilRef.current = Date.now() + 800
    prevScrollTopRef.current = null
    setChatWindow((prev) => (prev.start !== null ? { ...prev, start: null } : prev))
    const el = viewportRef.current
    if (el) {
      scrollToBottomOf(el, reduceMotion() ? 'instant' : 'smooth')
    }
  }, [])

  useImperativeHandle(ref, () => ({ scrollToBottom: handleScrollToBottom }), [handleScrollToBottom])

  // 历史分页窗：初次只看末尾 N 条，上滑向前加载
  const [chatWindow, setChatWindow] = useState<{ start: number | null; count: number }>(() => {
    const saved = initialScroll
    return {
      start: saved?.pinned === false ? saved.windowStart ?? null : null,
      count:
        saved?.windowCount && Number.isSafeInteger(saved.windowCount)
          ? Math.max(CHAT_HISTORY_INITIAL_COUNT, Math.min(300, saved.windowCount))
          : CHAT_HISTORY_INITIAL_COUNT,
    }
  })
  const windowRef = useRef(chatWindow)
  windowRef.current = chatWindow
  const messagesLengthRef = useRef(messages.length)
  messagesLengthRef.current = messages.length

  // 转换为 assistant-ui Runtime 消息
  const convertedMessages = useMemo(() => {
    return messages.map((m) => ({
      id: m.id,
      role: m.role === 'user' ? ('user' as const) : m.role === 'system' ? ('system' as const) : ('assistant' as const),
      content: [{ type: 'text' as const, text: m.text || '' }],
    }))
  }, [messages])

  const runtime = useExternalStoreRuntime({
    messages: convertedMessages,
    convertMessage: (m) => m,
    isRunning: streamingAny,
    onNew: async () => {},
    onCancel: async () => {},
  })

  const visibleMessages = useMemo(() => {
    // 流式更新不能覆盖用户的历史窗口；贴底、主动发送或回底操作才恢复底锚。
    return sliceChatWindow(messages, isNearBottomRef.current ? null : chatWindow.start, chatWindow.count)
  }, [messages, chatWindow])
  const remainingOlder = messages.length - visibleMessages.length

  const preserveRef = useRef<{ height: number; top: number } | null>(null)

  const loadMore = useCallback(() => {
    const total = messagesLengthRef.current
    const w = windowRef.current
    const base = w.start ?? Math.max(0, total - w.count)
    if (base <= 0 && total <= w.count) return
    const el = contentInnerRef.current
    const viewport = viewportRef.current ?? resolveScrollViewport(el) ?? el?.parentElement
    if (viewport) {
      preserveRef.current = { height: viewport.scrollHeight, top: viewport.scrollTop }
    }
    isNearBottomRef.current = false
    setChatWindow({
      start: Math.max(0, base - CHAT_HISTORY_PAGE_STEP),
      count: w.count + CHAT_HISTORY_PAGE_STEP,
    })
  }, [])

  // 前补导致内容增高：paint 前恢复偏移
  const windowKey = `${chatWindow.start ?? 'end'}-${chatWindow.count}-${messages.length}`
  useLayoutEffect(() => {
    const preserved = preserveRef.current
    if (!preserved) return
    preserveRef.current = null
    const el = contentInnerRef.current
    const viewport = viewportRef.current ?? resolveScrollViewport(el) ?? el?.parentElement
    if (!viewport) return
    viewport.scrollTop = preserved.top + (viewport.scrollHeight - preserved.height)
    prevScrollTopRef.current = viewport.scrollTop
  }, [windowKey])

  const inlinePresent = useMemo(() => planInlinePresent(messages, new Set(visibleMessages.map(m => m.id))), [messages, visibleMessages])

  const visibleIds = useMemo(() => new Set(visibleMessages.map((m) => m.id)), [visibleMessages])
  const timeline = useChatTimeline(messages, {
    pendingToolCallId: pendingPermission?.toolCallId,
    nowMs,
    visibleIds,
    scopeKey: threadId ?? 'default',
    isPromotedMessage,
    claimedToolIds: inlinePresent.claimedToolIds,
    promotePlan,
  })

  // 滑到顶部自动向前补（懒加载）
  const hasOlder = remainingOlder > 0
  useEffect(() => {
    if (!hasOlder) return
    const el = contentInnerRef.current
    if (!el) return
    const scroller = viewportRef.current ?? resolveScrollViewport(el) ?? el.parentElement?.parentElement ?? el.parentElement
    if (!scroller) return
    let frame: number | null = null
    let lastTop = scroller.scrollTop
    const onScroll = () => {
      const top = scroller.scrollTop
      const movingUp = top < lastTop
      lastTop = top
      if (!movingUp || top > 200) return
      if (frame !== null) return
      frame = window.requestAnimationFrame(() => {
        frame = null
        if (scroller.scrollTop > top || scroller.scrollHeight <= scroller.clientHeight) return
        loadMore()
      })
    }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', onScroll)
    }
  }, [hasOlder, loadMore])

  const pendingOrphan =
    pendingPermission != null &&
    !timelineRendersInlineApproval(timeline, pendingPermission.toolCallId)

  useEffect(() => {
    if (!prompting) return
    setNowMs(Date.now())
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [prompting])

  const prevStreamingAny = useRef(streamingAny)

  useEffect(() => {
    if (!isChatUiDev()) return
    const flipped = prevStreamingAny.current !== streamingAny
    prevStreamingAny.current = streamingAny
    const id = window.requestAnimationFrame(() => {
      logAcpLayoutProbe(contentInnerRef.current, {
        tag: 'ChatMessageList',
        role: 'list',
        streaming: streamingAny,
        force: flipped,
      })
    })
    return () => window.cancelAnimationFrame(id)
  }, [messages, streamingAny])

  return (
    <ChatUiProvider value={uiContext}>
    <ListMotion.Provider value={motion}>
    <div className={cn('relative min-h-0 min-w-0 flex-1', rootClassName)} {...rootDomProps}>
      <AssistantRuntimeProvider runtime={runtime}>
        <ThreadPrimitive.Root className="flex-1 flex flex-col min-h-0 h-full">
          <ThreadPrimitive.Viewport
            ref={viewportRef}
            data-testid="chat-viewport"
            autoScroll={!supported}
            scrollToBottomOnInitialize={false}
            scrollToBottomOnRunStart={false}
            scrollToBottomOnThreadSwitch={false}
            onScroll={checkNearBottom}
            className="flex-1 overflow-y-auto overflow-x-hidden p-3 [scrollbar-gutter:stable]"
          >
            <div
              ref={setContentRef}
              data-acp-probe="message-list"
              className={cn('flex flex-col gap-3 min-w-0 max-w-full pb-8', AGENT_CHAT_COL_CLASS)}
            >
              {messages.length === 0 && emptyState ? <>{emptyState}</> : null}

              {remainingOlder > 0 ? (
                <div className="flex justify-center">
                  <button
                    type="button"
                    data-testid="chat-load-more"
                    onClick={() => loadMore()}
                    className="rounded-full border border-border/60 bg-muted/40 px-3 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer shadow-xs"
                  >
                    加载更早消息（还剩 {remainingOlder} 条）
                  </button>
                </div>
              ) : null}

              {timeline.map((item) => {
                if (item.kind === 'work-log') {
                  const running =
                    item.turnKey ===
                      (lastUserMsgId
                        ? `turn:${threadId}:${lastUserMsgId}`
                        : `prefix:${threadId ?? 'default'}`) &&
                    (streamingAny || item.isActive)
                  return renderWorkLog ? (
                    <div key={item.key}>{renderWorkLog(item, running)}</div>
                  ) : (
                    <ChatActivityGroup
                      key={item.key}
                      group={item}
                      running={running}
                      claimedToolIds={inlinePresent.claimedToolIds}
                      pendingPermission={pendingPermission}
                      theme={theme}
                      onPermissionRespond={onPermissionRespond}
                      onEditMessage={onEditMessage}
                      threadId={threadId}
                      prompting={prompting}
                      onGenerativeSubmit={onGenerativeSubmit}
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
                    />
                  )
                }

                const bubble = (
                  <ChatMessageBubble
                    key={item.key}
                    message={item.message}
                    inlinePresentSlots={inlinePresent.slotsByMessage.get(item.message.id)}
                    inlineGenUiPatches={inlinePresent.inlineGenUiPatches}
                    attachedPresentMessages={inlinePresent.attachedByMessage.get(item.message.id)}
                    suppressPresentResult={inlinePresent.claimedToolIds.has(item.message.id)}
                    runStatus={runStatus}
                    pendingPermission={pendingPermission}
                    onPermissionRespond={(optionId) => {
                      onPermissionRespond?.(optionId)
                    }}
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
                    threadId={threadId}
                    prompting={prompting}
                    onGenerativeSubmit={onGenerativeSubmit}
                    onEditMessage={onEditMessage}
                    onForkMessage={onForkMessage}
                    onRewindMessage={onRewindMessage}
                    theme={theme}
                  />
                )
                // 未提供插槽时直接返回气泡本身：DOM 与旧行为逐字一致，不多包一层。
                if (!renderMessageFooter) return bubble
                const messageFooter = renderMessageFooter(item.message)
                if (!messageFooter) return bubble
                return (
                  <div
                    key={item.key}
                    className={cn('flex min-w-0 max-w-full flex-col', AGENT_CHAT_COL_CLASS)}
                  >
                    {bubble}
                    <div data-slot="chat-message-footer" className="min-w-0 max-w-full px-1">
                      {messageFooter}
                    </div>
                  </div>
                )
              })}

              {showRunStatusRow ? (
                <AgentLoadingState label={runStatus.label} awaitingApproval={runStatus.phase === 'approval'} seconds={runStartedAt ? Math.max(0, Math.floor((nowMs - runStartedAt) / 1000)) : null} usageText={usageText} />
              ) : null}

              {pendingOrphan && pendingPermission ? (
                <AgentPermissionCard
                  pending={pendingPermission}
                  onRespond={(optionId) => onPermissionRespond?.(optionId)}
                />
              ) : null}

              <div ref={bottomRefProp} />
            </div>

            <ThreadPrimitive.ViewportFooter className="sticky bottom-0 z-10 flex justify-end pr-3 pointer-events-none h-0 overflow-visible">
              <ThreadPrimitive.ScrollToBottom asChild>
                <button
                  type="button"
                  aria-label="回到底部"
                  hidden={supported && chatWindow.start === null}
                  title="回到底部"
                  onClick={handleScrollToBottom}
                  className="absolute right-3 bottom-2.5 pointer-events-auto flex size-8 items-center justify-center rounded-full border border-border/80 bg-card/95 backdrop-blur text-muted-foreground hover:text-primary hover:border-primary/40 shadow-md transition-all active:scale-95 cursor-pointer disabled:invisible disabled:pointer-events-none"
                >
                  <ArrowDown className="size-4" />
                  <span className="sr-only">回到底部</span>
                </button>
              </ThreadPrimitive.ScrollToBottom>
            </ThreadPrimitive.ViewportFooter>
          </ThreadPrimitive.Viewport>
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
    </div>
    </ListMotion.Provider>
    </ChatUiProvider>
  )
})
