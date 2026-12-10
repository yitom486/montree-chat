import { describe, expect, it } from 'vitest'
import {
  PRESENT_COMPARE_MAX_ITEMS,
  PRESENT_MAX_HTML_BYTES,
  parsePresentResult,
  presentResultHash,
  presentResultId,
  presentResultSizeError,
} from './present-result.js'

const compare = {
  schemaVersion: 1,
  kind: 'chapter-comparison',
  id: 'present-chapter-comparison-abc123',
  title: '两章观点比较',
  documentFingerprint: '/books/a.epub',
  documentLabel: 'a.epub',
  chapters: [
    { key: 'c1', label: '第一章', flatIndex: 0 },
    { key: 'c2', label: '第二章' },
  ],
  items: [
    { id: 'i1', dimension: '核心观点', chapterKey: 'c1', excerpt: '原文一', verified: true, flatIndex: 0 },
    { id: 'i2', dimension: '核心观点', chapterKey: 'c2', note: '无摘录', verified: false },
  ],
}

describe('parsePresentResult', () => {
  it('接受合法比较卡（含未验证条目）', () => {
    const parsed = parsePresentResult(JSON.stringify(compare))
    expect(parsed?.kind).toBe('chapter-comparison')
    if (parsed?.kind === 'chapter-comparison') {
      expect(parsed.items).toHaveLength(2)
      expect(parsed.items[1]?.verified).toBe(false)
      expect(parsed.items[1]?.flatIndex).toBeUndefined()
    }
  })

  it('缺失来源指纹的比较卡拒绝（定位无法验归属）', () => {
    const { documentFingerprint: _dropped, ...rest } = compare
    void _dropped
    expect(parsePresentResult(rest)).toBeNull()
  })

  it('拒绝未知版本/未知类型/章节数越界/野指针', () => {
    expect(parsePresentResult({ ...compare, schemaVersion: 2 })).toBeNull()
    expect(parsePresentResult({ ...compare, kind: 'json-render' })).toBeNull()
    expect(parsePresentResult({ ...compare, chapters: [{ key: 'c1', label: '一' }] })).toBeNull()
    expect(
      parsePresentResult({
        ...compare,
        items: [{ id: 'x', dimension: 'd', chapterKey: 'ghost', verified: true }],
      }),
    ).toBeNull()
    expect(parsePresentResult('not json')).toBeNull()
  })

  it('条目上限与 HTML 上限', () => {
    const items = Array.from({ length: PRESENT_COMPARE_MAX_ITEMS + 1 }, (_, i) => ({
      id: `i${i}`,
      dimension: 'd',
      chapterKey: 'c1',
      verified: false,
    }))
    expect(parsePresentResult({ ...compare, items })).toBeNull()
    const big = { schemaVersion: 1, kind: 'html-artifact', id: 'x', title: 't', html: 'x'.repeat(PRESENT_MAX_HTML_BYTES + 1) }
    expect(parsePresentResult(big)).toBeNull()
    expect(
      parsePresentResult({ schemaVersion: 1, kind: 'html-artifact', id: 'x', title: 't', html: '<p>hi</p>' })?.kind,
    ).toBe('html-artifact')
  })

  it('稳定 ID 与整体上限', () => {
    expect(presentResultId('chapter-comparison', 'a')).toBe(presentResultId('chapter-comparison', 'a'))
    expect(presentResultId('chapter-comparison', 'a')).not.toBe(presentResultId('chapter-comparison', 'b'))
    expect(presentResultHash('')).toHaveLength(8)
    const parsed = parsePresentResult(compare)!
    expect(presentResultSizeError(parsed)).toBeNull()
  })

  it('parses and clamps optional chrome and initialHeight on react-artifact and html-artifact', () => {
    const bareReact = parsePresentResult({
      schemaVersion: 1,
      kind: 'react-artifact',
      id: 'present-react-bare',
      title: '轻量微件',
      source: 'export default function App(){return null}',
      chrome: 'bare',
      initialHeight: 20,
    })
    expect(bareReact?.kind).toBe('react-artifact')
    if (bareReact?.kind === 'react-artifact') {
      expect(bareReact.chrome).toBe('bare')
      expect(bareReact.initialHeight).toBe(64)
    }

    const tallHtml = parsePresentResult({
      schemaVersion: 1,
      kind: 'html-artifact',
      id: 'present-html-min',
      title: '轻量 HTML',
      html: '<p>ok</p>',
      chrome: 'minimal',
      initialHeight: 9999,
    })
    expect(tallHtml?.kind).toBe('html-artifact')
    if (tallHtml?.kind === 'html-artifact') {
      expect(tallHtml.chrome).toBe('minimal')
      expect(tallHtml.initialHeight).toBe(640)
    }

    const invalidExtras = parsePresentResult({
      schemaVersion: 1,
      kind: 'react-artifact',
      id: 'present-react-bad-extra',
      title: '非法附加字段静默忽略',
      source: 'export default function App(){return null}',
      chrome: 'unknown-mode',
      initialHeight: -50,
    })
    expect(invalidExtras?.kind).toBe('react-artifact')
    if (invalidExtras?.kind === 'react-artifact') {
      expect(invalidExtras.chrome).toBeUndefined()
      expect(invalidExtras.initialHeight).toBeUndefined()
    }
  })
})
