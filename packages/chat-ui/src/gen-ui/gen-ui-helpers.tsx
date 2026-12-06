import { Fragment, type ReactNode } from 'react'
import { resolveGenUiValue } from './gen-ui-expr.js'

export function str(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return fallback
}

export function num(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

export function rStr(v: unknown, scope: Record<string, unknown>, fallback = ''): string {
  return str(resolveGenUiValue(v, scope), fallback)
}

export function rNum(v: unknown, scope: Record<string, unknown>, fallback: number): number {
  return num(resolveGenUiValue(v, scope), fallback)
}

export function gapClass(gap: unknown): string {
  if (gap === 'sm') return 'gap-1.5'
  if (gap === 'lg') return 'gap-4'
  return 'gap-2.5'
}

export function renderInlineFormattedText(text: string): ReactNode {
  if (!text) return null
  if (!text.includes('`') && !text.includes('*')) return text
  const parts = text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g)
  if (parts.length <= 1) return text
  return parts.map((part, idx) => {
    if (!part) return null
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-muted/70 px-1 py-0.5 font-mono text-[0.9em] text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      )
    }
    return <Fragment key={idx}>{part}</Fragment>
  })
}
