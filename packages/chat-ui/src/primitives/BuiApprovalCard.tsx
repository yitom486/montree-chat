// Beautiful UI ApprovalCard 视觉参考，本地适配；MIT © 2026 Shane Levine，见 ../LICENSE.beautiful-ui。
import { Check, ChevronLeft, ChevronRight, Loader2, ShieldAlert } from 'lucide-react'
// 自 `apps/desktop/src/components/agent/permission/BuiApprovalCard.tsx` 整搬（M3b 纯展示批）：
// `Button` 改引包内 `./button`（宿主 `components/ui/button` 逐字复刻）；`cn` 改 `./cn`。
import { Button } from './button.js'
import { cn } from './cn.js'

export interface BuiApprovalOption {
  id: string
  label: string
  kind?: string
}

interface BuiApprovalCardProps {
  title: string
  options: Array<BuiApprovalOption>
  selectedId?: string | null
  busyId?: string | null
  busy?: boolean
  requestKey: string
  /** 多请求排队时的 0-based 索引与总数（缺省按 1/1 静态展示） */
  queueIndex?: number
  queueTotal?: number
  onPrev?: () => void
  onNext?: () => void
  onSelect: (id: string) => void
  onCancel: () => void
}

function isAllowKind(kind?: string): boolean {
  return (kind ?? '').toLowerCase().includes('allow')
}

export function BuiApprovalCard({
  title,
  options,
  selectedId,
  busyId,
  busy = false,
  requestKey,
  queueIndex,
  queueTotal,
  onPrev,
  onNext,
  onSelect,
  onCancel,
}: BuiApprovalCardProps) {
  // 跨渲染幂等由调用方既有领取逻辑保证；此处仅用禁用态挡住处理中的重复点击。
  const locked = busy || busyId != null
  const total = typeof queueTotal === 'number' && queueTotal > 1 ? queueTotal : 1
  const currentPos = total > 1 ? Math.min(total, Math.max(1, (queueIndex ?? 0) + 1)) : 1
  return (
    <div
      role="group"
      aria-label={title}
      aria-busy={locked}
      data-testid="bui-approval-card"
      data-request-key={requestKey}
      className="bui-anim w-full rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5"
      style={{ animation: 'bui-pop-in 260ms cubic-bezier(0.23,1,0.32,1) both' }}
    >
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[13px] font-medium text-foreground [overflow-wrap:anywhere]">{title}</p>
            {total > 1 ? (
              <div className="flex shrink-0 items-center gap-0.5 text-[11px] tabular-nums text-muted-foreground">
                {onPrev ? (
                  <button
                    type="button"
                    aria-label="上一条待审批请求"
                    disabled={locked || currentPos <= 1}
                    onClick={onPrev}
                    className="inline-flex size-5 items-center justify-center rounded hover:bg-amber-500/20 disabled:opacity-40"
                  >
                    <ChevronLeft className="size-3" />
                  </button>
                ) : null}
                <span aria-label={`第 ${currentPos} 条，共 ${total} 条审批请求`}>
                  {currentPos}/{total}
                </span>
                {onNext ? (
                  <button
                    type="button"
                    aria-label="下一条待审批请求"
                    disabled={locked || currentPos >= total}
                    onClick={onNext}
                    className="inline-flex size-5 items-center justify-center rounded hover:bg-amber-500/20 disabled:opacity-40"
                  >
                    <ChevronRight className="size-3" />
                  </button>
                ) : null}
              </div>
            ) : (
              <span aria-label="单个审批请求" className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                1/1
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-col gap-1">
            {options.map((option) => {
              const selected = selectedId === option.id
              const running = busyId === option.id
              return (
                <Button
                  key={option.id}
                  type="button"
                  size="sm"
                  variant={isAllowKind(option.kind) ? 'default' : 'outline'}
                  aria-pressed={selected}
                  aria-label={option.label}
                  disabled={locked}
                  onClick={() => onSelect(option.id)}
                  className={cn('h-auto min-h-9 w-full justify-start gap-2 whitespace-normal px-2.5 py-2 text-[13px]', selected && 'font-semibold')}
                >
                  {running ? (
                    <Loader2 className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
                  ) : selected ? (
                    <Check className="size-3.5 shrink-0" aria-hidden />
                  ) : null}
                  <span className="min-w-0 flex-1 break-words text-left [overflow-wrap:anywhere]">{option.label}</span>
                </Button>
              )
            })}
          </div>
          <div className="mt-2 flex items-center justify-end">
            <Button type="button" variant="ghost" size="sm" disabled={locked} onClick={onCancel}>
              取消
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
