import { describe, expect, it } from 'vitest'
import { formatUiContextForPrompt, type ChatCardUiContextSnapshot } from './card-host-bridge.js'

describe('formatUiContextForPrompt', () => {
  it('returns empty string when snapshots are empty or carry no summary/state', () => {
    expect(formatUiContextForPrompt(undefined)).toBe('')
    expect(formatUiContextForPrompt({})).toBe('')
    expect(
      formatUiContextForPrompt([
        { cardId: 'c1', kind: 'gen-ui', title: '空卡', state: {}, summary: '   ', updatedAt: 10 },
      ]),
    ).toBe('')
  })

  it('sorts descending by updatedAt, formats both map and array inputs, and respects maxCards and maxChars', () => {
    const snapshots: Record<string, ChatCardUiContextSnapshot> = {
      older: {
        cardId: 'card-1',
        kind: 'gen-ui',
        title: '成本推演',
        state: { qps: 120, cache: true },
        updatedAt: 100,
      },
      newer: {
        cardId: 'card-2',
        kind: 'react-artifact',
        title: '几何模拟',
        summary: '角度已调至 45°',
        state: { angle: 45 },
        updatedAt: 200,
      },
      oldest: {
        cardId: 'card-3',
        kind: 'mcp-app',
        summary: '已选中第 2 章',
        updatedAt: 50,
      },
    }

    const formatted = formatUiContextForPrompt(snapshots, { maxCards: 2 })
    expect(formatted.startsWith('[ui-context]\n')).toBe(true)
    expect(formatted.endsWith('\n[/ui-context]')).toBe(true)
    const idxNew = formatted.indexOf('card-2')
    const idxOld = formatted.indexOf('card-1')
    expect(idxNew).toBeGreaterThan(-1)
    expect(idxOld).toBeGreaterThan(idxNew)
    expect(formatted).not.toContain('card-3')
    expect(formatted).toContain('角度已调至 45°')
    expect(formatted).toContain('qps=120')

    const capped = formatUiContextForPrompt(snapshots, { maxChars: 90 })
    expect(capped.length).toBeLessThanOrEqual(90)
    expect(capped).toContain('[ui-context]')
  })
})
