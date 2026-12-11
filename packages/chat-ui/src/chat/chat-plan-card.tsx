import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  ChevronDown,
  Circle,
  FileText,
  Layers,
  ListChecks,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Wrench,
  XCircle,
} from 'lucide-react'
import {
  linkPlanEntriesToMessages,
  readableToolTitle,
  summarizePlanDetails,
  type AcpPlanEntry,
  type ChatMessage,
} from '@yitom/chat-core'
import { Button } from '../primitives/button.js'
import { cn } from '../primitives/cn.js'
import { resultCardClassName } from '../primitives/result-card.js'
import { useChatUiContext } from './chat-ui-context.js'

export type ChatPlanStepAction = 'retry' | 'skip' | 'run'

export interface ChatPlanCardProps {
  entries: AcpPlanEntry[]
  title?: string
  /** ACP v1 `PlanMarkdown` 纯 Markdown 计划正文（entries 为空时渲染） */
  markdown?: string
  /** ACP v1 `PlanMarkdown.path` 关联计划文件绝对路径 */
  filePath?: string
  /** 可选：完整会话消息（用于关联工具调用与呈现产物） */
  messages?: ChatMessage[]
  /** 紧凑嵌入模式（如放在工作记录内部时） */
  compact?: boolean
  defaultOpen?: boolean
  onStepAction?: (action: ChatPlanStepAction, entry: AcpPlanEntry, index: number) => void
  onSelectTool?: (toolMessage: ChatMessage, entry: AcpPlanEntry) => void
  onSelectArtifact?: (artifactMessage: ChatMessage, entry: AcpPlanEntry) => void
  className?: string
}

function StepStatusIcon({ status }: { status: AcpPlanEntry['status'] }) {
  const cls = 'size-3.5 shrink-0'
  switch (status) {
    case 'completed':
      return <CheckCircle2 className={cn(cls, 'text-primary')} />
    case 'in_progress':
      return <Loader2 className={cn(cls, 'animate-spin motion-reduce:animate-none text-primary')} />
    case 'failed':
      return <XCircle className={cn(cls, 'text-destructive')} />
    case 'blocked':
      return <ShieldAlert className={cn(cls, 'text-destructive')} />
    case 'skipped':
      return <SkipForward className={cn(cls, 'text-muted-foreground')} />
    default:
      return <Circle className={cn(cls, 'text-muted-foreground')} />
  }
}

function priorityLabel(priority: string | undefined): string | null {
  if (!priority) return null
  if (priority === 'high') return '高'
  if (priority === 'medium') return '中'
  if (priority === 'low') return '低'
  return priority
}

/**
 * 内置任务计划卡：展示步骤进度、前置依赖、挂起审批、关联工具/产物，
 * 并可选触发单步运行、重试或跳过。全程仅使用语义主题 token。
 */
export function ChatPlanCard({
  entries,
  title,
  markdown,
  filePath,
  messages = [],
  compact = false,
  defaultOpen = true,
  onStepAction,
  onSelectTool,
  onSelectArtifact,
  className,
}: ChatPlanCardProps) {
  const { onOpenLocation } = useChatUiContext()
  const [open, setOpen] = useState(defaultOpen)
  const summary = useMemo(() => summarizePlanDetails(entries), [entries])
  const linkedEntries = useMemo(
    () => linkPlanEntriesToMessages(entries, messages),
    [entries, messages],
  )

  const trimmedMarkdown = markdown?.trim() ?? ''
  if (entries.length === 0 && !trimmedMarkdown) return null

  const pct = summary.total > 0 ? Math.round((summary.completed / summary.total) * 100) : 0
  const hasAttention = summary.failed > 0 || summary.blocked > 0
  const statusLabel = entries.length === 0
    ? '计划文档'
    : hasAttention
      ? '存在异常'
      : summary.inProgress > 0
        ? '进行中'
        : summary.completed === summary.total
          ? '已完成'
          : '待开始'

  return (
    <section
      aria-label={title || '任务计划'}
      data-testid="chat-plan-card"
      className={cn(
        resultCardClassName(),
        compact ? 'rounded-lg bg-background/70' : '',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border/60 bg-muted text-foreground">
            <ListChecks className="size-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h4 className="truncate text-xs font-semibold text-foreground">
                {title?.trim() || '任务计划'}
              </h4>
              <span
                className={cn(
                  'shrink-0 rounded-full border px-2 py-px text-[10px] font-medium',
                  hasAttention
                    ? 'border-destructive/30 bg-destructive/10 text-destructive'
                    : summary.inProgress > 0 || summary.completed === summary.total
                      ? 'border-primary/30 bg-primary/10 text-primary'
                      : 'border-border bg-muted text-muted-foreground',
                )}
              >
                {statusLabel}
              </span>
            </div>
            {entries.length > 0 ? (
              <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                {summary.completed}/{summary.total} 已完成
                {summary.failed > 0 ? ` · 失败 ${summary.failed}` : ''}
                {summary.blocked > 0 ? ` · 阻塞 ${summary.blocked}` : ''}
                {summary.skipped > 0 ? ` · 已跳过 ${summary.skipped}` : ''}
              </p>
            ) : filePath ? (
              <button
                type="button"
                data-testid="chat-plan-file-link"
                disabled={!onOpenLocation}
                onClick={() => onOpenLocation?.({ path: filePath })}
                title={filePath}
                className={cn(
                  'mt-0.5 inline-flex max-w-full items-center gap-1 font-mono text-[10px] text-muted-foreground',
                  onOpenLocation ? 'cursor-pointer hover:text-primary hover:underline' : 'cursor-default',
                )}
              >
                <FileText className="size-2.5 shrink-0" />
                <span className="truncate">{filePath.split(/[\\/]/).pop() || filePath}</span>
              </button>
            ) : null}
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-expanded={open}
          aria-label={open ? '收起任务计划' : '展开任务计划'}
          onClick={() => setOpen((v) => !v)}
          className="h-6 w-6 shrink-0 p-0 text-muted-foreground hover:text-foreground"
        >
          <ChevronDown
            className={cn(
              'size-3.5 transition-transform motion-reduce:transition-none',
              open ? 'rotate-180' : '',
            )}
          />
        </Button>
      </div>

      {entries.length > 0 ? (
        <div className="h-1 w-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div
            className={cn(
              'h-full transition-all duration-300 motion-reduce:transition-none',
              hasAttention ? 'bg-destructive' : 'bg-primary',
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}

      {open && entries.length === 0 && trimmedMarkdown ? (
        <pre
          data-testid="chat-plan-markdown"
          className={cn(
            'max-h-72 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-foreground/90',
            compact ? 'px-2.5 py-2' : 'px-3 py-2.5',
          )}
        >
          {trimmedMarkdown}
        </pre>
      ) : null}

      {open && entries.length > 0 ? (
        <ol className={cn('divide-y divide-border/40', compact ? 'px-2.5 py-1.5' : 'px-3 py-2')}>
          {linkedEntries.map(({ key, entry, linkedTools, linkedArtifacts, blockedBy }, index) => {
            const status = entry.status ?? 'pending'
            const prio = priorityLabel(entry.priority)
            const hasMeta =
              Boolean(entry.detail) ||
              (entry.dependsOn?.length ?? 0) > 0 ||
              entry.approvalRequestId !== undefined ||
              linkedTools.length > 0 ||
              linkedArtifacts.length > 0

            const canRetry = status === 'failed' || status === 'blocked'
            const canRun = status === 'pending' && blockedBy.length === 0
            const canSkip = status === 'pending' || status === 'failed' || status === 'blocked'

            return (
              <li
                key={key}
                data-testid="chat-plan-step"
                data-step-status={status}
                className="py-2 first:pt-1 last:pb-1"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span className="mt-0.5">
                      <StepStatusIcon status={status} />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'max-w-prose break-words text-xs leading-relaxed',
                            status === 'completed'
                              ? 'text-muted-foreground'
                              : status === 'skipped'
                                ? 'text-muted-foreground line-through'
                                : 'font-medium text-foreground',
                          )}
                        >
                          {entry.content}
                        </span>
                        {prio ? (
                          <span className="rounded border border-border bg-muted px-1 py-px text-[10px] font-medium text-muted-foreground">
                            {prio}
                          </span>
                        ) : null}
                        {entry.approvalRequestId !== undefined ? (
                          <span className="rounded-full border border-destructive/30 bg-destructive/10 px-1.5 py-px text-[10px] font-medium text-destructive">
                            待审批
                          </span>
                        ) : null}
                      </div>

                      {hasMeta ? (
                        <div className="space-y-1">
                          {entry.detail ? (
                            <p className="max-w-prose text-[11px] leading-relaxed text-muted-foreground">
                              {entry.detail}
                            </p>
                          ) : null}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {entry.dependsOn?.map((depId) => {
                              const unresolved = blockedBy.includes(depId)
                              return (
                                <span
                                  key={depId}
                                  className={cn(
                                    'rounded border px-1.5 py-px font-mono text-[10px]',
                                    unresolved
                                      ? 'border-destructive/30 bg-destructive/10 text-destructive'
                                      : 'border-border bg-muted text-muted-foreground',
                                  )}
                                >
                                  依赖 {depId}
                                </span>
                              )
                            })}
                            {linkedTools.map((toolMsg) => (
                              <button
                                key={toolMsg.id}
                                type="button"
                                data-testid="chat-plan-tool-link"
                                onClick={() => onSelectTool?.(toolMsg, entry)}
                                disabled={!onSelectTool}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-px text-[10px] text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                                  onSelectTool ? 'cursor-pointer hover:bg-accent hover:text-accent-foreground' : 'cursor-default opacity-80',
                                )}
                              >
                                <Wrench className="size-2.5 text-muted-foreground" />
                                <span className="max-w-[10rem] truncate">
                                  {readableToolTitle(toolMsg.toolTitle)}
                                </span>
                              </button>
                            ))}
                            {linkedArtifacts.map((artMsg) => (
                              <button
                                key={artMsg.id}
                                type="button"
                                data-testid="chat-plan-artifact-link"
                                onClick={() => onSelectArtifact?.(artMsg, entry)}
                                disabled={!onSelectArtifact}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded border border-primary/30 bg-primary/10 px-1.5 py-px text-[10px] text-primary transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                                  onSelectArtifact ? 'cursor-pointer hover:bg-primary/15' : 'cursor-default opacity-85',
                                )}
                              >
                                <Layers className="size-2.5" />
                                <span className="max-w-[10rem] truncate">
                                  {artMsg.presentResult?.title ?? '产物'}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {onStepAction && (canRetry || canRun || canSkip) ? (
                    <div className="flex shrink-0 items-center gap-1">
                      {canRetry ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid="chat-plan-action-retry"
                          onClick={() => onStepAction('retry', entry, index)}
                          className="h-6 gap-1 px-1.5 text-[10px]"
                        >
                          <RotateCcw className="size-2.5" />
                          <span>重试</span>
                        </Button>
                      ) : null}
                      {canRun ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid="chat-plan-action-run"
                          onClick={() => onStepAction('run', entry, index)}
                          className="h-6 gap-1 px-1.5 text-[10px]"
                        >
                          <Play className="size-2.5" />
                          <span>执行</span>
                        </Button>
                      ) : null}
                      {canSkip ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          data-testid="chat-plan-action-skip"
                          onClick={() => onStepAction('skip', entry, index)}
                          className="h-6 gap-1 px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
                        >
                          <SkipForward className="size-2.5" />
                          <span>跳过</span>
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      ) : null}
    </section>
  )
}
