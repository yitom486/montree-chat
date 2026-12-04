import { describe, expect, it, vi } from 'vitest'
import { escapeCurrencyDollars } from '@yitom/chat-core'
import {
  createIncrementalMarkdownNormalizer,
  normalizeLatexDelimiters,
  normalizeRawSvgDataUriImages,
} from './md-normalize.js'

const fullNormalize = (text: string) =>
  normalizeLatexDelimiters(escapeCurrencyDollars(normalizeRawSvgDataUriImages(text)))

describe('createIncrementalMarkdownNormalizer', () => {
  it('matches full-document normalization across multi-paragraph streaming chunks with fences, math, and currency', () => {
    const transform = vi.fn(fullNormalize)
    const normalize = createIncrementalMarkdownNormalizer(transform)

    const chunks = [
      '价格是 $100 美元，公式为 \\(a^2 + b^2\\)。\n\n',
      '价格是 $100 美元，公式为 \\(a^2 + b^2\\)。\n\n```ts\nconst x = "\\(not math\\)"\n',
      '价格是 $100 美元，公式为 \\(a^2 + b^2\\)。\n\n```ts\nconst x = "\\(not math\\)"\n```\n\n',
      '价格是 $100 美元，公式为 \\(a^2 + b^2\\)。\n\n```ts\nconst x = "\\(not math\\)"\n```\n\n\\[\nE = mc^2\n',
      '价格是 $100 美元，公式为 \\(a^2 + b^2\\)。\n\n```ts\nconst x = "\\(not math\\)"\n```\n\n\\[\nE = mc^2\n\\]\n\n结尾一段。',
    ]

    for (const chunk of chunks) {
      expect(normalize(chunk)).toBe(fullNormalize(chunk))
    }

    // 确认最终追加末尾段落时，不会把开头的价格段落再送进 transform 重算
    const lastInput = transform.mock.calls.at(-1)?.[0] ?? ''
    expect(lastInput).not.toContain('价格是 $100')
    expect(lastInput).toContain('结尾一段')
  })

  it('resets prefix cache cleanly when text is replaced rather than appended', () => {
    const normalize = createIncrementalMarkdownNormalizer(fullNormalize)
    expect(normalize('第一段\n\n第二段')).toBe('第一段\n\n第二段')
    expect(normalize('全新内容 \\(x+1\\)')).toBe('全新内容 $x+1$')
  })
})
