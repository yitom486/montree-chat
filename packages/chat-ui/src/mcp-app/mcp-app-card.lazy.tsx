import { Suspense, lazy } from 'react'
import { BeuiAgentProgress } from '../primitives/BeuiAgentProgress.js'
import type { McpAppCardProps } from './mcp-app-card.js'

const LazyMcpAppCard = lazy(() =>
  import('./mcp-app-card.js').then((m) => ({ default: m.McpAppCard })),
)

/**
 * MCP Apps (SEP-1865) 懒加载入口：首屏零体积开销。
 */
export function McpAppCardLazy(props: McpAppCardProps) {
  return (
    <Suspense
      fallback={
        <div
          className="rounded-xl border border-border/60 bg-card px-3 py-2 text-[11px] text-muted-foreground"
          data-testid="mcp-app-loading"
        >
          <BeuiAgentProgress label="正在加载交互应用…" elapsedSeconds={null} />
        </div>
      }
    >
      <LazyMcpAppCard {...props} />
    </Suspense>
  )
}
