import {
  Bot,
  FilePenLine,
  FileText,
  FolderInput,
  Globe,
  Search,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
// 自宿主 `apps/desktop/src/components/agent/tools/AgentToolCallCard.tsx` 整搬改名改 props（M3c 工具卡批）：
// `AgentChatItem/AGENT_CHAT_PRE_CLASS` 改 `./AgentChatItem`；`AgentDiffPreview` 改包内私有 `./agent-diff-preview`；
// `ToolApprovalSlot` 改 `./tool-approval-slot`；`Tool*` 改包内私有 `./tool-shell`（宿主 `ai-elements/tool` 逐字复刻）；
// `Button` 改包内私有 `./button`；`toolMessageNeedsApproval/isProposeMarkToolTitle/toToolDisplayModel` 改 `@yitom/chat-core`；
// `AcpChatMessage/AcpToolLocation` 即 core 的 `ChatMessage/ChatToolLocation`；其余渲染逻辑逐字不变。
// props-ify（见 `docs/chat-render-m3-inventory.md`）：
// - `useAcpPendingPermission()` → 必填前可选 `pending`（包内 `AgentApprovalPending | null` 全量结构，宿主 store 值直传）
//   + 必填前可选 `onRespond`（宿主 `respondPermissionRequest` 直传；缺省静默不断言）；
// - 恢复操作 `openChapterForMarkRecovery/promptSelectTextForMarkRecovery` →
//   `onRecoverChapter?(flatIndex?)/onPromptSelectText?()`（宿主原函数直传；缺省静默）；
//   失败分类 `classifyMarkProposalFailure` 的 `reader-navigation-store` 读取改为可选 `navFlatIndex` prop（宿主传 `nav.flatIndex`；缺省 -1 即无可用章节）；
// - 宿主编排器 `ToolBusinessResult`（stays，不进包）→ 可选 `businessResultSlot?: ReactNode`
//  （宿主传 `<ToolBusinessResult message={message}/>`；缺省不渲染业务卡；`suppressBusinessResult` 照旧优先）。
import {
  AgentChatItem,
  AGENT_CHAT_PRE_CLASS,
} from '../primitives/AgentChatItem.js'
import { AgentDiffPreview } from './agent-diff-preview.js'
import { ChatRichBlocks } from './chat-rich-blocks.js'
import { useChatUiContext } from './chat-ui-context.js'
import { ToolApprovalSlot } from './tool-approval-slot.js'
import type { AgentApprovalPending } from './agent-permission-card.js'
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolOutput,
  ToolStateIcon,
  getToolStateBadge,
  type AiToolState,
} from '../primitives/tool-shell.js'
import { toolMessageNeedsApproval } from '@yitom/chat-core'
import {
  toToolDisplayModel,
  type ToolDisplayState,
} from '@yitom/chat-core'
import type { ChatMessage as AcpChatMessage, ChatToolLocation as AcpToolLocation } from '@yitom/chat-core'

function kindIcon(kind: string | undefined): ReactNode {
  const className = 'size-3.5 shrink-0 text-muted-foreground'
  switch (kind) {
    case 'read':
      return <FileText className={className} />
    case 'edit':
      return <FilePenLine className={className} />
    case 'delete':
      return <Trash2 className={className} />
    case 'move':
      return <FolderInput className={className} />
    case 'search':
      return <Search className={className} />
    case 'execute':
      return <Terminal className={className} />
    case 'think':
      return <Sparkles className={className} />
    case 'fetch':
      return <Globe className={className} />
    default:
      return <Wrench className={className} />
  }
}

/** ACP 展示状态 → 社区 Tool 状态（边界唯一映射：取消/未知不进成功）。 */
function toAiToolState(state: ToolDisplayState): AiToolState {
  switch (state) {
    case 'awaiting-approval':
      return 'awaiting-approval'
    case 'pending':
      return 'pending'
    case 'in-progress':
      return 'running'
    case 'completed':
      return 'completed'
    case 'failed':
      return 'error'
    case 'cancelled':
      return 'cancelled'
    case 'unknown':
      return 'unknown'
  }
}

interface AgentToolCallCardProps {
  message: AcpChatMessage
  /**
   * 结果入口外壳使用：只渲染紧凑过程行与详情，不内嵌业务结果卡
   * （业务卡由结果入口独立渲染，单次调用只出现一处）。
   */
  suppressBusinessResult?: boolean
  /** 结果入口使用：跳过外层卡片壳，由入口提供唯一外壳，避免双层描边。 */
  bare?: boolean
  /** 工作记录已提供展开按钮，直接显示详情，不再叠第二层工具头。 */
  detailsOnly?: boolean
  /** 当前待审批（`null` 即无待审批） */
  pending?: AgentApprovalPending | null
  /** 审批响应（缺省静默） */
  onRespond?: (optionId: string | null) => void
  /** 宿主可选：工具失败时的自定义恢复/引导操作（渲染在折叠容器外） */
  renderFailureGuide?: (message: AcpChatMessage) => ReactNode
  /** 宿主业务结果槽（缺省不渲染；`suppressBusinessResult` 照旧优先）。 */
  businessResultSlot?: ReactNode
}

export function AgentToolCallCard({ message, suppressBusinessResult, bare, detailsOnly, pending = null, onRespond, renderFailureGuide, businessResultSlot }: AgentToolCallCardProps) {
  const { onOpenLocation, renderEmbeddedTerminal, onOpenSubagentSession } = useChatUiContext()
  const pendingPermission = pending
  const needsApproval = toolMessageNeedsApproval(message, pendingPermission)
  const display = toToolDisplayModel(message, { needsApproval })
  const aiState = toAiToolState(display.state)
  // 进行中判定只看消息自身的 streaming（store 归并已保证 active 即 streaming），
  // 不再用 toolStatus 兜底：落定的未知残留不再顶着进行中样式。
  const streaming = Boolean(message.streaming) || needsApproval

  // 展开规则：成功/失败默认收起（失败摘要与恢复操作在行外常驻）；
  // 流式进行中也默认收起。富业务结果不再强制展开——结果入口自带独立呈现，
  // 此处只留紧凑过程行。用户手动切换后不再被流式更新重置；
  // 未主动选择时随 completed/cancelled/unknown 落定自动收起；
  // 流式 chunk 本身不碰 open。
  const diffs = message.toolDiffs ?? []
  const detail = message.toolContentText || message.text
  const locations = message.toolLocations ?? []
  const terminalIds = message.toolTerminalIds ?? []
  const sessionRefs = message.toolSessionRefs ?? []
  const richBlocks = message.richBlocks ?? []
  const hasRenderedTerminals = terminalIds.length > 0 && Boolean(renderEmbeddedTerminal)
  const [open, setOpen] = useState(false)
  const userTouchedRef = useRef(false)
  const handleOpenChange = useCallback((next: boolean) => {
    userTouchedRef.current = true
    setOpen(next)
  }, [])
  useEffect(() => {
    if (
      (display.state === 'completed' ||
        display.state === 'cancelled' ||
        display.state === 'unknown') &&
      !userTouchedRef.current
    ) {
      setOpen(false)
    }
  }, [display.state])

  const failed = display.state === 'failed'
  const isRedundantTerminalPlaceholder =
    hasRenderedTerminals &&
    terminalIds.every((tid) => detail.trim() === `终端 ${tid}` || detail.trim() === '终端')
  // 失败时用业务说明，不再把原始报错塞进 pre
  const hasTextDetail =
    Boolean(detail && detail !== message.toolTitle && diffs.length === 0 && !isRedundantTerminalPlaceholder) && !failed
  const recoveryActions = failed ? renderFailureGuide?.(message) ?? null : null

  const details = (
    <>
      {locations.length > 0 && diffs.length === 0 ? (
        <ul className="min-w-0 space-y-0.5">
          {locations.map((loc: AcpToolLocation) => {
            const label = `${loc.path.split(/[\\/]/).pop() || loc.path}${loc.line != null ? `:${loc.line}` : ''}`
            const tooltip = `${loc.path}${loc.line != null ? `:${loc.line}` : ''}`
            return (
              <li key={`${loc.path}:${loc.line ?? ''}`} className="truncate font-mono text-[10px] text-muted-foreground" title={tooltip}>
                {onOpenLocation ? (
                  <button
                    type="button"
                    data-testid="tool-location-link"
                    onClick={() => onOpenLocation(loc)}
                    className="max-w-full cursor-pointer truncate rounded px-1 py-0.5 text-left text-primary/90 underline-offset-2 transition-colors hover:bg-muted/70 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    {label}
                  </button>
                ) : (
                  label
                )}
              </li>
            )
          })}
        </ul>
      ) : null}
      {diffs.length > 0 ? <AgentDiffPreview diffs={diffs} /> : null}
      {hasRenderedTerminals ? (
        <div className="space-y-1.5" data-testid="tool-embedded-terminals">
          {terminalIds.map((terminalId) => (
            <div key={terminalId}>{renderEmbeddedTerminal!(terminalId, message)}</div>
          ))}
        </div>
      ) : null}
      {sessionRefs.length > 0 ? (
        <div className="flex flex-wrap gap-1.5" data-testid="tool-session-refs">
          {sessionRefs.map((sessionId) => (
            <button
              key={sessionId}
              type="button"
              data-testid="tool-subagent-link"
              disabled={!onOpenSubagentSession}
              onClick={() => onOpenSubagentSession?.(sessionId)}
              title={`子代理会话：${sessionId}`}
              className={
                onOpenSubagentSession
                  ? 'inline-flex cursor-pointer items-center gap-1 rounded-md border border-border/60 bg-background/80 px-2 py-0.5 text-[10.5px] font-medium text-foreground/90 transition-colors hover:border-primary/40 hover:text-primary'
                  : 'inline-flex items-center gap-1 rounded-md border border-border/50 bg-muted/40 px-2 py-0.5 text-[10.5px] text-muted-foreground'
              }
            >
              <Bot className="size-3 shrink-0" />
              <span className="font-mono">子代理 {sessionId.slice(0, 10)}</span>
            </button>
          ))}
        </div>
      ) : null}
      {display.errorBody ? <ToolOutput errorText={display.errorBody} rawDetail={display.errorRawSummary} /> : null}
      {suppressBusinessResult ? null : businessResultSlot}
      {richBlocks.length > 0 ? <ChatRichBlocks blocks={richBlocks} className="mt-1" /> : null}
      {hasTextDetail ? <pre className={AGENT_CHAT_PRE_CLASS}>{detail}</pre> : null}
    </>
  )
  const body = (
    <>
      {detailsOnly ? details : !display.hasBodyDetails ? (
        <div className="flex w-full min-w-0 items-center gap-2 px-2.5 py-1.5">
          <ToolStateIcon state={aiState} />
          {kindIcon(message.toolKind)}
          <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground/90">
            {display.title}
            {display.targetSummary ? (
              <span className="ml-1.5 font-normal text-muted-foreground">
                {display.targetSummary}
              </span>
            ) : null}
          </span>
          {getToolStateBadge(aiState)}
        </div>
      ) : (
        <Tool open={open} onOpenChange={handleOpenChange}>
          <ToolHeader
            title={display.title}
            target={display.targetSummary}
            state={aiState}
            summary={display.errorHeadline}
            kindIcon={kindIcon(message.toolKind)}
          />
          <ToolContent>
            {details}
          </ToolContent>
        </Tool>
      )}
      {recoveryActions}
      {/* 审批操作在折叠容器外：收起工具详情不影响批准/拒绝，且全时间线只有这一份；
          无正文的静态行同样外挂，保证待审批工具永远有一份可见操作 */}
      {needsApproval ? (
        <div className="px-2.5 pb-2">
          <ToolApprovalSlot
            message={message}
            pending={pendingPermission}
            onRespond={(optionId) => onRespond?.(optionId)}
          />
        </div>
      ) : null}
    </>
  )

  if (bare) return body
  return (
    <AgentChatItem
      variant="card"
      tone={needsApproval ? 'tool-pending' : 'tool'}
      streaming={streaming}
      probe="tool"
      messageId={message.id}
      role="tool"
    >
      {body}
    </AgentChatItem>
  )
}
