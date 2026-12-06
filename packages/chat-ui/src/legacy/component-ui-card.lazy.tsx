// 自 `apps/desktop/src/components/agent/generative/ComponentUiCard.lazy.tsx` 整搬（M3d present 批，pure）：
// 包内互引一律相对：`GenerativeSubmitPayload` 改 `./component-ui-card`，
// `BeuiAgentProgress` 改 `./BeuiAgentProgress`，懒块改 `./component-ui-card`；余逐字。
import { Suspense, lazy } from 'react'
import type { PresentComponentUi } from '@yitom/contracts'
import type { GenerativeSubmitPayload } from '@yitom/chat-core'
import { BeuiAgentProgress } from '../primitives/BeuiAgentProgress.js'

export type { GenerativeSubmitPayload }

const LazyCard = lazy(() =>
  import('./component-ui-card.js').then((m) => ({ default: m.ComponentUiCard })),
)

/**
 * 生成式 UI 懒加载入口（G2）：首屏不进包，命中 component-ui 结果时才加载
 * 官方 GenerativeUIRender 所在分块。fallback 为轻量占位，不抛错误。
 *
 * @deprecated 请迁移至 `GenUiCardLazy`（`@yitom/chat-ui/gen-ui`）或 `ChatOpenUICard`（`@yitom/chat-ui/open-ui`）。
 */
export function ComponentUiCardLazy(props: {
  result: PresentComponentUi
  threadId: string
  prompting?: boolean
  onSubmit?: (payload: GenerativeSubmitPayload) => void
  onLocateChapter?: (flatIndex: number, excerpt?: string) => void
  className?: string
}) {
  return (
    <Suspense
      fallback={
        <div
          className="rounded-xl border border-border/60 bg-card px-3 py-2 text-[11px] text-muted-foreground"
          data-testid="component-ui-loading"
        >
          <BeuiAgentProgress label="正在加载交互界面…" elapsedSeconds={null} />
        </div>
      }
    >
      <LazyCard {...props} />
    </Suspense>
  )
}
