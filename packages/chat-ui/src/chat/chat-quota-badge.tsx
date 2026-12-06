import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import {
  formatQuotaCreditsPill,
  formatQuotaResetText,
  formatQuotaWindowTitle,
  resolveQuotaBadgeSummary,
  type ChatAgentQuota,
} from './chat-quota-format.js'
import { cn } from '../primitives/cn.js'

export interface ChatQuotaBadgeProps {
  quota: ChatAgentQuota | null | undefined
  refreshing?: boolean
  onRefresh?: () => void
  className?: string
}

/**
 * 通用聊天顶栏紧凑配额徽章：
 * - 常驻展示最紧迫或最早重置窗口（例如 `5h 82%` / `周 8%` / `¥18.5`）；
 * - 悬停或聚焦展开分组配额进度条与精确重置倒计时；
 * - 点击徽章或刷新图标可即时触发刷新回调。
 */
export function ChatQuotaBadge({
  quota,
  refreshing = false,
  onRefresh,
  className,
}: ChatQuotaBadgeProps) {
  const summary = resolveQuotaBadgeSummary(quota)
  const [open, setOpen] = useState(false)
  const closeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
      }
    }
  }, [])

  if (!quota || !summary) return null

  const scheduleOpen = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    setOpen(true)
  }

  const scheduleClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      setOpen(false)
    }, 120)
  }

  const pillColorClass =
    summary.severity === 'critical'
      ? 'bg-destructive/15 text-destructive hover:bg-destructive/25'
      : summary.severity === 'warning'
        ? 'bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-400'
        : 'bg-muted/80 text-muted-foreground hover:bg-muted hover:text-foreground'

  const distinctGroups = new Set(summary.windows.map((w) => w.group?.trim()).filter(Boolean))
  const showGroupHeaders = distinctGroups.size > 1

  return (
    <div
      className={cn('relative inline-flex shrink-0', className)}
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      onFocus={scheduleOpen}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          scheduleClose()
        }
      }}
    >
      <button
        type="button"
        data-testid="chat-quota-badge"
        onClick={(event) => {
          event.stopPropagation()
          onRefresh?.()
        }}
        aria-label={summary.isAlert ? '配额告警' : `配额状态：${summary.pillText}`}
        aria-expanded={open}
        className={cn(
          'inline-flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-full px-1.5 text-[10px] font-medium tabular-nums transition-all active:scale-95 motion-reduce:active:scale-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          pillColorClass,
        )}
      >
        {summary.isAlert ? <AlertTriangle className="size-2.5 shrink-0" /> : null}
        <span className="truncate">{summary.pillText}</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="配额详情"
          data-testid="chat-quota-popover"
          className="absolute top-full right-0 z-50 mt-1.5 w-64 rounded-xl border border-border/70 bg-popover p-3 text-xs text-popover-foreground shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">
                {quota.account?.plan || quota.account?.email || '使用额度与配额'}
              </p>
              {quota.account?.plan && quota.account?.email ? (
                <p className="truncate text-[10px] text-muted-foreground">{quota.account.email}</p>
              ) : null}
            </div>
            {onRefresh ? (
              <button
                type="button"
                disabled={refreshing}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  onRefresh()
                }}
                title="刷新配额状态"
                aria-label="悬浮卡刷新配额"
                className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />
              </button>
            ) : null}
          </div>

          {summary.windows.length > 0 ? (
            <div className="mt-2.5 space-y-2.5">
              {summary.windows.map((win, idx) => {
                const left = Math.max(0, Math.min(100, Math.round(win.percentLeft)))
                const resetText = formatQuotaResetText(win.resetsAt)
                const groupName = win.group?.trim()
                const prevGroupName = idx > 0 ? summary.windows[idx - 1]?.group?.trim() : undefined
                const barCls =
                  left <= 5 ? 'bg-destructive' : left <= 20 ? 'bg-amber-500' : 'bg-primary'
                return (
                  <div key={`${win.group ?? ''}-${win.label}-${idx}`} className="space-y-1">
                    {showGroupHeaders && groupName && groupName !== prevGroupName ? (
                      <p className="pt-0.5 text-[10px] font-medium tracking-wide text-muted-foreground">
                        {groupName}
                      </p>
                    ) : null}
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium text-foreground/90">
                        {formatQuotaWindowTitle(win)}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        剩余 {left}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/70">
                      <div
                        className={cn('h-full rounded-full transition-all duration-300', barCls)}
                        style={{ width: `${left}%` }}
                      />
                    </div>
                    {resetText ? (
                      <p className="text-[10px] text-muted-foreground/85">{resetText}</p>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : null}

          {quota.credits ? (
            <p className="mt-2 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
              账户余额：<span className="font-medium text-foreground">{formatQuotaCreditsPill(quota.credits)}</span>
            </p>
          ) : null}

          {quota.message ? (
            <p className="mt-2 rounded-md bg-muted/40 px-2 py-1 text-[10px] leading-relaxed text-muted-foreground">
              {quota.message}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
