import { Suspense, lazy } from 'react'
import { BeuiAgentProgress } from '../primitives/BeuiAgentProgress.js'
import type { GenUiCardProps } from './gen-ui-types.js'

const LazyGenUiCard = lazy(() =>
  import('./gen-ui-card.js').then((m) => ({ default: m.GenUiCard })),
)

/**
 * 声明式 Generative UI 懒加载入口：命中 gen-ui 结果时才加载渲染器与 SVG 图表分块。
 */
export function GenUiCardLazy(props: GenUiCardProps) {
  return (
    <Suspense
      fallback={
        <div
          className="rounded-xl border border-border/60 bg-card px-3 py-2 text-[11px] text-muted-foreground"
          data-testid="gen-ui-loading"
        >
          <BeuiAgentProgress label="正在加载交互视图…" elapsedSeconds={null} />
        </div>
      }
    >
      <LazyGenUiCard {...props} />
    </Suspense>
  )
}
