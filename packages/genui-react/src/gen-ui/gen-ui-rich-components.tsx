import { useMemo, useState } from 'react'
import katex from 'katex'
import { Check, CheckCircle2, ChevronDown, ChevronRight, RotateCcw, XCircle } from 'lucide-react'
import { Button } from '../primitives/button.js'
import { cn } from '../primitives/cn.js'
import { renderGenUiRichText, renderInlineFormattedText, rStr, str } from './gen-ui-helpers.js'
import type { GenUiComponentProps } from './gen-ui-types.js'

function toneCardClass(tone: string): string {
  switch (tone) {
    case 'primary':
    case 'info':
      return 'border-primary/30 bg-primary/5'
    case 'success':
      return 'border-emerald-500/30 bg-emerald-500/5'
    case 'warning':
      return 'border-amber-500/30 bg-amber-500/5'
    case 'danger':
      return 'border-destructive/30 bg-destructive/5'
    default:
      return 'border-border/60 bg-card/60'
  }
}

function toneBadgeClass(tone: string): string {
  switch (tone) {
    case 'primary':
    case 'info':
      return 'bg-primary/12 text-primary'
    case 'success':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
    case 'warning':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
    case 'danger':
      return 'bg-destructive/15 text-destructive'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

/**
 * KaTeX 数学/算法公式组件：支持 {{expr}} 实时插值联动，trust: false 防止 XSS。
 */
export function MathComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawContent = rStr(props.content ?? props.latex ?? props.tex ?? props.formula, scope).trim()
  const display = props.display !== false && props.block !== false
  const label = rStr(props.label, scope)
  const caption = rStr(props.caption, scope)

  const html = useMemo(() => {
    if (!rawContent) return ''
    try {
      return katex.renderToString(rawContent, {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      })
    } catch {
      return ''
    }
  }, [rawContent, display])

  if (!rawContent) return null

  return (
    <div
      className={cn(
        'min-w-0 rounded-lg border border-border/60 bg-card/60 px-3 py-2.5',
        !display && 'inline-flex flex-wrap items-center gap-2 py-1.5',
      )}
      data-testid="gen-ui-math"
    >
      {label ? <p className="mb-1 text-[11px] font-medium text-muted-foreground">{renderInlineFormattedText(label)}</p> : null}
      {html ? (
        <div
          className={cn('overflow-x-auto text-foreground', display ? 'py-0.5 text-center' : 'inline-block')}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <code className="block overflow-x-auto font-mono text-xs text-foreground/90">{rawContent}</code>
      )}
      {caption ? <p className="mt-1 text-center text-[10px] text-muted-foreground">{renderInlineFormattedText(caption)}</p> : null}
    </div>
  )
}

/**
 * 结构化对照组件：支持多列方案对比（columns）与逐维左右对比（items）。
 */
export function CompareComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawColumns = Array.isArray(props.columns) ? (props.columns as Array<Record<string, unknown>>) : []
  const rawItems = Array.isArray(props.items)
    ? (props.items as Array<Record<string, unknown>>)
    : Array.isArray(props.rows)
      ? (props.rows as Array<Record<string, unknown>>)
      : []
  const leftLabel = rStr(props.leftLabel ?? props.beforeLabel, scope, '方案 A')
  const rightLabel = rStr(props.rightLabel ?? props.afterLabel, scope, '方案 B')

  if (rawColumns.length > 0) {
    const colCls = rawColumns.length >= 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
    return (
      <div className={cn('grid min-w-0 gap-2', colCls)} data-testid="gen-ui-compare">
        {rawColumns.map((col, idx) => {
          const tone = str(col.tone, idx === 0 ? 'neutral' : 'primary')
          const title = rStr(col.title ?? col.label, scope, `选项 ${idx + 1}`)
          const badge = rStr(col.badge, scope)
          const summary = rStr(col.summary ?? col.description, scope)
          const points = Array.isArray(col.points)
            ? col.points.map((p) => rStr(p, scope)).filter(Boolean)
            : Array.isArray(col.items)
              ? col.items.map((p) => rStr(p, scope)).filter(Boolean)
              : []
          return (
            <div key={idx} className={cn('min-w-0 rounded-lg border p-2.5 space-y-1.5', toneCardClass(tone))}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">{renderInlineFormattedText(title)}</p>
                {badge ? (
                  <span className={cn('shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium', toneBadgeClass(tone))}>
                    {badge}
                  </span>
                ) : null}
              </div>
              {summary ? <div className="text-[11px] leading-relaxed text-muted-foreground">{renderGenUiRichText(summary)}</div> : null}
              {points.length > 0 ? (
                <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-foreground/90">
                  {points.map((pt, pi) => (
                    <li key={pi} className="break-words [overflow-wrap:anywhere]">{renderInlineFormattedText(pt)}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          )
        })}
      </div>
    )
  }

  if (rawItems.length === 0) return null

  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-border/60 bg-card/60" data-testid="gen-ui-compare">
      <div className="grid grid-cols-[minmax(72px,0.85fr)_1fr_1fr] border-b border-border/50 bg-muted/40 text-[11px] font-semibold text-foreground/90">
        <div className="px-2.5 py-1.5">维度</div>
        <div className="border-l border-border/40 px-2.5 py-1.5">{renderInlineFormattedText(leftLabel)}</div>
        <div className="border-l border-border/40 px-2.5 py-1.5">{renderInlineFormattedText(rightLabel)}</div>
      </div>
      <div className="divide-y divide-border/35 text-[11px]">
        {rawItems.map((item, idx) => {
          const aspect = rStr(item.aspect ?? item.label ?? item.key, scope, `#${idx + 1}`)
          const left = rStr(item.left ?? item.before, scope, '—')
          const right = rStr(item.right ?? item.after, scope, '—')
          const highlight = str(item.highlight)
          const note = rStr(item.note, scope)
          return (
            <div key={idx} className="min-w-0">
              <div className="grid grid-cols-[minmax(72px,0.85fr)_1fr_1fr]">
                <div className="px-2.5 py-2 font-medium text-foreground/90 break-words">
                  {renderInlineFormattedText(aspect)}
                </div>
                <div className={cn('border-l border-border/35 px-2.5 py-2 break-words', highlight === 'left' ? 'bg-emerald-500/8 text-foreground' : 'text-foreground/85')}>
                  {renderInlineFormattedText(left)}
                </div>
                <div className={cn('border-l border-border/35 px-2.5 py-2 break-words', highlight === 'right' ? 'bg-emerald-500/8 text-foreground' : 'text-foreground/85')}>
                  {renderInlineFormattedText(right)}
                </div>
              </div>
              {note ? (
                <div className="border-t border-border/25 bg-muted/20 px-2.5 py-1 text-[10px] text-muted-foreground">
                  {renderInlineFormattedText(note)}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * 2×2 四象限 / N×M 决策矩阵组件。
 */
export function MatrixComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const xAxis = rStr(props.xAxis, scope)
  const yAxis = rStr(props.yAxis, scope)
  const quadrants = Array.isArray(props.quadrants) ? (props.quadrants as Array<Record<string, unknown>>) : []

  if (quadrants.length > 0) {
    return (
      <div className="min-w-0 space-y-1.5" data-testid="gen-ui-matrix">
        {yAxis ? <p className="text-[10px] font-medium text-muted-foreground">↑ {yAxis}</p> : null}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {quadrants.slice(0, 4).map((q, idx) => {
            const title = rStr(q.title ?? q.label, scope, `象限 ${idx + 1}`)
            const subtitle = rStr(q.subtitle, scope)
            const tone = str(q.tone, idx === 0 ? 'primary' : idx === 1 ? 'success' : idx === 2 ? 'warning' : 'neutral')
            const items = Array.isArray(q.items) ? q.items.map((it) => rStr(it, scope)).filter(Boolean) : []
            return (
              <div key={idx} className={cn('min-w-0 rounded-lg border p-2.5 space-y-1', toneCardClass(tone))}>
                <div className="flex items-baseline justify-between gap-1.5">
                  <p className="text-xs font-semibold text-foreground">{renderInlineFormattedText(title)}</p>
                  {subtitle ? <span className="text-[10px] text-muted-foreground">{subtitle}</span> : null}
                </div>
                {items.length > 0 ? (
                  <ul className="list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-foreground/90">
                    {items.map((item, ii) => (
                      <li key={ii} className="break-words">{renderInlineFormattedText(item)}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )
          })}
        </div>
        {xAxis ? <p className="text-right text-[10px] font-medium text-muted-foreground">{xAxis} →</p> : null}
      </div>
    )
  }

  const rows = Array.isArray(props.rows) ? props.rows.map((r) => rStr(r, scope)) : []
  const columns = Array.isArray(props.columns) ? props.columns.map((c) => rStr(c, scope)) : []
  const cells = Array.isArray(props.cells) ? (props.cells as unknown[][]) : []
  if (rows.length === 0 || columns.length === 0) return null

  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border border-border/60 bg-card/60" data-testid="gen-ui-matrix">
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-b border-border/50 bg-muted/40">
            <th className="px-2.5 py-1.5 text-left font-medium text-muted-foreground">{yAxis && xAxis ? `${yAxis} / ${xAxis}` : ''}</th>
            {columns.map((col, ci) => (
              <th key={ci} className="border-l border-border/40 px-2.5 py-1.5 text-left font-semibold text-foreground/90">
                {renderInlineFormattedText(col)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri} className="border-b border-border/35 last:border-b-0">
              <td className="bg-muted/20 px-2.5 py-2 font-medium text-foreground/90">{renderInlineFormattedText(row)}</td>
              {columns.map((_, ci) => {
                const rawCell = cells[ri]?.[ci]
                const obj = rawCell && typeof rawCell === 'object' ? (rawCell as Record<string, unknown>) : null
                const label = obj ? rStr(obj.label ?? obj.text ?? obj.value, scope, '—') : rStr(rawCell, scope, '—')
                const detail = obj ? rStr(obj.detail ?? obj.note, scope) : ''
                const tone = obj ? str(obj.tone, 'neutral') : 'neutral'
                return (
                  <td key={ci} className={cn('border-l border-border/35 px-2.5 py-2 align-top', tone !== 'neutral' ? toneCardClass(tone) : '')}>
                    <div className="text-foreground/90 break-words">{renderInlineFormattedText(label)}</div>
                    {detail ? <div className="mt-0.5 text-[10px] text-muted-foreground">{renderInlineFormattedText(detail)}</div> : null}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface TreeNodeView {
  id: string
  label: string
  badge?: string
  detail?: string
  tone: string
  defaultOpen: boolean
  children: TreeNodeView[]
}

function parseTreeNodes(raw: unknown, prefix: string, scope: Record<string, unknown>, depth = 0): TreeNodeView[] {
  if (!Array.isArray(raw) || depth > 8) return []
  return raw
    .map((item, idx): TreeNodeView | null => {
      if (typeof item === 'string') {
        return { id: `${prefix}-${idx}`, label: rStr(item, scope), tone: 'neutral', defaultOpen: depth < 2, children: [] }
      }
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const id = str(row.id, `${prefix}-${idx}`)
      return {
        id,
        label: rStr(row.label ?? row.title ?? row.name, scope, id),
        badge: rStr(row.badge, scope) || undefined,
        detail: rStr(row.detail ?? row.description, scope) || undefined,
        tone: str(row.tone, 'neutral'),
        defaultOpen: typeof row.defaultOpen === 'boolean' ? row.defaultOpen : depth < 2,
        children: parseTreeNodes(row.children ?? row.items, id, scope, depth + 1),
      }
    })
    .filter((n): n is TreeNodeView => n !== null)
}

function collectDefaultOpenTreeIds(nodes: TreeNodeView[], out: Set<string>) {
  for (const n of nodes) {
    if (n.defaultOpen && n.children.length > 0) out.add(n.id)
    collectDefaultOpenTreeIds(n.children, out)
  }
}

/**
 * 可折叠层级概念/目录树，可选绑定 state.id 响应选中节点。
 */
export function TreeComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const fieldId = str(props.id)
  const nodes = useMemo(
    () => parseTreeNodes(props.items ?? props.nodes, elId, scope),
    [props.items, props.nodes, elId, scope],
  )
  const [openIds, setOpenIds] = useState<Set<string>>(() => {
    const s = new Set<string>()
    collectDefaultOpenTreeIds(nodes, s)
    return s
  })
  const [localSelected, setLocalSelected] = useState<string>('')
  const selectedId = fieldId ? str(runtime.state[fieldId], localSelected) : localSelected

  if (nodes.length === 0) return null

  const toggleOpen = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectNode = (node: TreeNodeView) => {
    setLocalSelected(node.id)
    if (fieldId) runtime.setField(fieldId, node.id)
  }

  const renderBranch = (list: TreeNodeView[], depth: number) => (
    <ul className={cn('space-y-0.5', depth > 0 && 'ml-3.5 border-l border-border/50 pl-2')}>
      {list.map((node) => {
        const hasChildren = node.children.length > 0
        const isOpen = openIds.has(node.id)
        const isSelected = selectedId === node.id
        return (
          <li key={node.id} className="min-w-0">
            <div
              className={cn(
                'flex items-start gap-1 rounded-md px-1.5 py-1 text-[11px] transition-colors',
                isSelected ? 'bg-primary/10 text-primary' : 'hover:bg-muted/40 text-foreground/90',
              )}
            >
              {hasChildren ? (
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-label={isOpen ? `折叠 ${node.label}` : `展开 ${node.label}`}
                  onClick={() => toggleOpen(node.id)}
                  className="mt-0.5 shrink-0 cursor-pointer text-muted-foreground hover:text-foreground"
                >
                  {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                </button>
              ) : (
                <span className="mt-1.5 ml-1 mr-1 size-1.5 shrink-0 rounded-full bg-border" />
              )}
              <button
                type="button"
                onClick={() => selectNode(node)}
                className="min-w-0 flex-1 cursor-pointer text-left"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium break-words">{renderInlineFormattedText(node.label)}</span>
                  {node.badge ? (
                    <span className={cn('rounded-full px-1.5 py-0.2 text-[9.5px] font-medium', toneBadgeClass(node.tone))}>
                      {node.badge}
                    </span>
                  ) : null}
                </div>
                {node.detail ? (
                  <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground break-words">
                    {renderInlineFormattedText(node.detail)}
                  </p>
                ) : null}
              </button>
            </div>
            {hasChildren && isOpen ? renderBranch(node.children, depth + 1) : null}
          </li>
        )
      })}
    </ul>
  )

  return (
    <div className="min-w-0 rounded-lg border border-border/60 bg-card/60 p-2" data-testid="gen-ui-tree" role="tree">
      {renderBranch(nodes, 0)}
    </div>
  )
}

/**
 * 2–6 项横向分段切换器，比下拉选择更直观。
 */
export function SegmentedComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label)
  const rawOptions = Array.isArray(props.options) ? props.options : []
  const options = rawOptions.map((o) => {
    if (typeof o === 'string') return { value: o, label: o, badge: undefined }
    const row = (o ?? {}) as Record<string, unknown>
    return {
      value: str(row.value),
      label: str(row.label ?? row.value),
      badge: str(row.badge) || undefined,
    }
  })
  if (options.length === 0) return null

  const current = str(runtime.state[fieldId], str(props.defaultValue, options[0]!.value))

  return (
    <div className="min-w-0 space-y-1" data-testid="gen-ui-segmented">
      {label ? <p className="text-[11px] font-medium text-foreground/90">{label}</p> : null}
      <div
        role="radiogroup"
        aria-label={label || fieldId}
        className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border/60 bg-muted/45 p-1"
      >
        {options.map((opt) => {
          const active = current === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => runtime.setField(fieldId, opt.value)}
              className={cn(
                'inline-flex min-h-6.5 cursor-pointer items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-medium transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                active
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span>{opt.label}</span>
              {opt.badge ? (
                <span className="rounded bg-muted px-1 text-[9.5px] font-mono text-muted-foreground">
                  {opt.badge}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface NormalizedQuizQuestion {
  id: string
  type: 'single' | 'multi' | 'cloze'
  prompt: string
  options: Array<{ value: string; label: string }>
  answer: string[]
  explanation?: string
  hint?: string
  placeholder?: string
}

function normalizeQuizQuestions(raw: unknown, scope: Record<string, unknown>): NormalizedQuizQuestion[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item, idx): NormalizedQuizQuestion | null => {
      if (!item || typeof item !== 'object') return null
      const q = item as Record<string, unknown>
      const id = str(q.id, `q${idx + 1}`)
      const prompt = rStr(q.prompt ?? q.question, scope)
      if (!prompt) return null
      const options = Array.isArray(q.options)
        ? q.options.map((opt) => {
            if (typeof opt === 'string') return { value: opt, label: opt }
            const row = (opt ?? {}) as Record<string, unknown>
            const val = str(row.value ?? row.label)
            return { value: val, label: str(row.label ?? row.value) }
          })
        : []
      const rawType = str(q.type).toLowerCase()
      let answer: string[] = []
      if (Array.isArray(q.answer)) {
        answer = q.answer.map((a) => {
          if (typeof a === 'number' && options[a]) return options[a]!.value
          return str(a)
        }).filter(Boolean)
      } else if (typeof q.answer === 'number' && options[q.answer]) {
        answer = [options[q.answer]!.value]
      } else if (q.answer !== undefined && q.answer !== null) {
        const s = str(q.answer).trim()
        if (s) answer = [s]
      }
      const type: 'single' | 'multi' | 'cloze' =
        rawType === 'cloze' || rawType === 'fill' || options.length === 0
          ? 'cloze'
          : rawType === 'multi' || answer.length > 1
            ? 'multi'
            : 'single'
      return {
        id,
        type,
        prompt,
        options,
        answer,
        explanation: rStr(q.explanation, scope) || undefined,
        hint: rStr(q.hint, scope) || undefined,
        placeholder: rStr(q.placeholder, scope) || undefined,
      }
    })
    .filter((q): q is NormalizedQuizQuestion => q !== null)
}

function isQuestionCorrect(q: NormalizedQuizQuestion, userVal: string | string[] | undefined): boolean {
  if (q.answer.length === 0) return false
  if (q.type === 'cloze') {
    const typed = typeof userVal === 'string' ? userVal.trim().toLowerCase() : ''
    if (!typed) return false
    return q.answer.some((ans) => ans.trim().toLowerCase() === typed)
  }
  if (q.type === 'multi') {
    const picked = Array.isArray(userVal) ? [...userVal].sort() : []
    const expected = [...q.answer].sort()
    return picked.length === expected.length && picked.every((v, i) => v === expected[i])
  }
  return typeof userVal === 'string' && q.answer.includes(userVal)
}

/**
 * 端侧 0ms 即时判分与解析练习卡（支持单选 / 多选 / 填空 cloze）。
 */
export function QuizComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const fieldId = str(props.id)
  const title = rStr(props.title, scope)
  const allowRetry = props.allowRetry !== false
  const questions = useMemo(
    () => normalizeQuizQuestions(props.questions ?? props.items, scope),
    [props.questions, props.items, scope],
  )
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({})
  const [checked, setChecked] = useState(false)
  const [showHints, setShowHints] = useState<Record<string, boolean>>({})

  if (questions.length === 0) return null

  const answeredCount = questions.filter((q) => {
    const v = answers[q.id]
    return Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim().length > 0
  }).length
  const correctCount = checked ? questions.filter((q) => isQuestionCorrect(q, answers[q.id])).length : 0

  const handleCheck = () => {
    setChecked(true)
    const score = questions.filter((q) => isQuestionCorrect(q, answers[q.id])).length
    if (fieldId) {
      runtime.setField(fieldId, { score, total: questions.length, completed: true, answers })
    }
  }

  const handleRetry = () => {
    setAnswers({})
    setChecked(false)
    if (fieldId) {
      runtime.setField(fieldId, { score: 0, total: questions.length, completed: false, answers: {} })
    }
  }

  return (
    <div className="min-w-0 space-y-2.5 rounded-lg border border-border/60 bg-card/60 p-3" data-testid="gen-ui-quiz" data-quiz-id={elId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-foreground">{title || '互动自测'}</p>
        {checked ? (
          <span
            data-testid="gen-ui-quiz-score"
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
              correctCount === questions.length
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
            )}
          >
            得分 {correctCount} / {questions.length}
          </span>
        ) : (
          <span className="text-[10px] text-muted-foreground">
            已答 {answeredCount} / {questions.length}
          </span>
        )}
      </div>

      <div className="space-y-3">
        {questions.map((q, qi) => {
          const val = answers[q.id]
          const ok = checked ? isQuestionCorrect(q, val) : null
          return (
            <div key={q.id} className="space-y-1.5 rounded-md border border-border/45 bg-background/60 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium leading-relaxed text-foreground">
                  <span className="mr-1 font-mono text-muted-foreground">{qi + 1}.</span>
                  {renderInlineFormattedText(q.prompt)}
                  {q.type === 'multi' ? <span className="ml-1.5 text-[10px] text-muted-foreground">（多选）</span> : null}
                </p>
                {ok !== null ? (
                  ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" aria-label="回答正确" />
                  ) : (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="回答有误" />
                  )
                ) : null}
              </div>

              {q.type === 'cloze' ? (
                <input
                  type="text"
                  disabled={checked}
                  value={typeof val === 'string' ? val : ''}
                  placeholder={q.placeholder ?? '输入你的答案…'}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  className="w-full rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none disabled:opacity-75"
                />
              ) : (
                <div className="space-y-1">
                  {q.options.map((opt) => {
                    const selected = q.type === 'multi'
                      ? Array.isArray(val) && val.includes(opt.value)
                      : val === opt.value
                    const isRightOpt = checked && q.answer.includes(opt.value)
                    const isWrongPicked = checked && selected && !isRightOpt
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={checked}
                        aria-pressed={selected}
                        onClick={() => {
                          if (q.type === 'multi') {
                            const prevList = Array.isArray(val) ? val : []
                            const nextList = prevList.includes(opt.value)
                              ? prevList.filter((v) => v !== opt.value)
                              : [...prevList, opt.value]
                            setAnswers((prev) => ({ ...prev, [q.id]: nextList }))
                          } else {
                            setAnswers((prev) => ({ ...prev, [q.id]: opt.value }))
                          }
                        }}
                        className={cn(
                          'flex w-full cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors disabled:cursor-default',
                          isRightOpt
                            ? 'border-emerald-500/60 bg-emerald-500/10 text-foreground'
                            : isWrongPicked
                              ? 'border-destructive/60 bg-destructive/10 text-foreground'
                              : selected
                                ? 'border-primary/60 bg-primary/10 text-primary'
                                : 'border-border/50 bg-card/40 text-foreground/85 hover:border-border',
                        )}
                      >
                        <span
                          className={cn(
                            'flex size-3.5 shrink-0 items-center justify-center border text-[9px]',
                            q.type === 'multi' ? 'rounded-xs' : 'rounded-full',
                            selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40',
                          )}
                        >
                          {selected ? <Check className="size-2.5" /> : null}
                        </span>
                        <span className="flex-1 break-words">{renderInlineFormattedText(opt.label)}</span>
                      </button>
                    )
                  })}
                </div>
              )}

              {q.hint && !checked ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowHints((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                    className="cursor-pointer text-[10px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  >
                    {showHints[q.id] ? '收起提示' : '查看提示'}
                  </button>
                  {showHints[q.id] ? (
                    <p className="mt-1 rounded bg-muted/40 px-2 py-1 text-[10.5px] text-muted-foreground">
                      {renderInlineFormattedText(q.hint)}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {checked ? (
                <div className="space-y-0.5 rounded bg-muted/35 px-2.5 py-1.5 text-[11px]">
                  {!ok && q.answer.length > 0 ? (
                    <p className="text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300">
                      参考答案：{q.answer.join('、')}
                    </p>
                  ) : null}
                  {q.explanation ? (
                    <div className="text-muted-foreground">{renderGenUiRichText(q.explanation)}</div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>

      <div className="flex items-center gap-2">
        {!checked ? (
          <Button type="button" size="sm" onClick={handleCheck} disabled={answeredCount === 0}>
            检查答案
          </Button>
        ) : allowRetry ? (
          <Button type="button" size="sm" variant="outline" onClick={handleRetry} className="gap-1">
            <RotateCcw className="size-3" />
            <span>重新作答</span>
          </Button>
        ) : null}
      </div>
    </div>
  )
}
