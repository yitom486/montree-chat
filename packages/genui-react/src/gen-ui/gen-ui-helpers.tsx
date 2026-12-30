import { Fragment, type ReactNode } from 'react'
import { cn } from '../primitives/cn.js'
import { resolveGenUiValue } from '@yitom/genui-core/expression'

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

/**
 * 规整大模型在 JSON / 表达式字符串里常见的字面转义换行，同时避免误伤 Windows 路径 (`C:\notes`) 或 LaTeX (`\nabla`)。
 */
export function normalizeGenUiText(text: string): string {
  if (!text) return ''
  let out = text.replace(/\r\n?/g, '\n')
  out = out.replace(/(^|[^\\])\\n(?![a-z])/g, '$1\n')
  out = out.replace(/(^|[^\\])\\n(?![a-z])/g, '$1\n')
  out = out.replace(/\n\\n(?=[a-z])/g, '\n\n')
  return out
}

const INLINE_TOKEN_RE =
  /(`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)\n]+\)|\*\*\*[^\n]+?\*\*\*|\*\*(?:[^*\n]|\*(?:[^\s*][^*\n]*?[^\s*]|[^\s*])\*|\*(?!\*))+?\*\*|~~[^\n]+?~~|\*(?:[^\s*][^*\n]*?[^\s*]|[^\s*])\*)/g

function renderInlineNodes(text: string, depth: number): ReactNode {
  if (!text) return null
  if (depth >= 3 || (!text.includes('`') && !text.includes('*') && !text.includes('~') && !text.includes('['))) {
    return text
  }
  const parts = text.split(INLINE_TOKEN_RE)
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
    if (part.startsWith('[') && part.endsWith(')')) {
      const mid = part.indexOf('](')
      if (mid > 1) {
        const label = part.slice(1, mid)
        const href = part.slice(mid + 2, -1)
        if (/^https?:\/\//i.test(href)) {
          return (
            <a
              key={idx}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-2 hover:opacity-80"
            >
              {renderInlineNodes(label, depth + 1)}
            </a>
          )
        }
      }
    }
    if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          <em className="italic">{renderInlineNodes(part.slice(3, -3), depth + 1)}</em>
        </strong>
      )
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {renderInlineNodes(part.slice(2, -2), depth + 1)}
        </strong>
      )
    }
    if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      return (
        <del key={idx} className="line-through opacity-75">
          {renderInlineNodes(part.slice(2, -2), depth + 1)}
        </del>
      )
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 3) {
      return (
        <em key={idx} className="italic">
          {renderInlineNodes(part.slice(1, -1), depth + 1)}
        </em>
      )
    }
    return <Fragment key={idx}>{part}</Fragment>
  })
}

export function renderInlineFormattedText(rawText: string): ReactNode {
  const text = normalizeGenUiText(rawText)
  return renderInlineNodes(text, 0)
}

type RichBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; start: number; items: string[] }
  | { kind: 'p'; lines: string[] }

/**
 * 渲染 GenUI 字符串属性的轻量 Markdown（行内格式 + 分段 + 有序/无序列表 + 小标题）。
 */
export function renderGenUiRichText(rawText: string): ReactNode {
  const text = normalizeGenUiText(rawText)
  if (!text) return null

  const lines = text.split('\n')
  const blocks: RichBlock[] = []

  const flushParagraph = (paraLines: string[]) => {
    if (paraLines.length > 0) {
      blocks.push({ kind: 'p', lines: [...paraLines] })
      paraLines.length = 0
    }
  }

  let paraLines: string[] = []

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      flushParagraph(paraLines)
      continue
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (headingMatch) {
      flushParagraph(paraLines)
      blocks.push({ kind: 'heading', level: headingMatch[1]!.length, text: headingMatch[2]! })
      continue
    }

    const ulMatch = rawLine.match(/^\s*(?:[-*•])\s+(.+)$/)
    if (ulMatch) {
      flushParagraph(paraLines)
      const prev = blocks[blocks.length - 1]
      if (prev?.kind === 'ul') {
        prev.items.push(ulMatch[1]!)
      } else {
        blocks.push({ kind: 'ul', items: [ulMatch[1]!] })
      }
      continue
    }

    const olMatch = rawLine.match(/^\s*(\d+)[.、)]\s+(.+)$/)
    if (olMatch) {
      flushParagraph(paraLines)
      const prev = blocks[blocks.length - 1]
      if (prev?.kind === 'ol') {
        prev.items.push(olMatch[2]!)
      } else {
        blocks.push({ kind: 'ol', start: Number(olMatch[1]), items: [olMatch[2]!] })
      }
      continue
    }

    paraLines.push(rawLine)
  }
  flushParagraph(paraLines)

  if (blocks.length === 0) return null

  return blocks.map((block, idx) => {
    if (block.kind === 'heading') {
      return (
        <p
          key={idx}
          className={cn(
            'font-semibold text-foreground',
            block.level === 1 ? 'text-[13px]' : block.level === 2 ? 'text-xs' : 'text-[11px]',
          )}
        >
          {renderInlineNodes(block.text, 0)}
        </p>
      )
    }
    if (block.kind === 'ul') {
      return (
        <ul key={idx} className="list-disc space-y-0.5 pl-4">
          {block.items.map((item, itemIdx) => (
            <li key={itemIdx} className="break-words [overflow-wrap:anywhere]">
              {renderInlineNodes(item, 0)}
            </li>
          ))}
        </ul>
      )
    }
    if (block.kind === 'ol') {
      return (
        <ol key={idx} start={block.start} className="list-decimal space-y-0.5 pl-4">
          {block.items.map((item, itemIdx) => (
            <li key={itemIdx} className="break-words [overflow-wrap:anywhere]">
              {renderInlineNodes(item, 0)}
            </li>
          ))}
        </ol>
      )
    }
    return (
      <p key={idx} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
        {renderInlineNodes(block.lines.join('\n'), 0)}
      </p>
    )
  })
}
