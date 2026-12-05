import { describe, expect, it } from 'vitest'
import {
  buildGenUiPresentResult,
  normalizeGenUiSpec,
  parsePresentResult,
} from '../index.js'

describe('gen-ui contract & tolerant validation', () => {
  it('builds a deterministic PresentGenUi envelope without requiring chapters or Select', () => {
    const args = {
      title: 'Q3 核心指标看板',
      summary: '无需打开文档即可渲染',
      root: 'main',
      elements: {
        main: { type: 'Grid', props: { columns: 2 }, children: ['m1', 'm2'] },
        m1: { type: 'Metric', props: { label: '月活', value: '42.8k', delta: '+18%', trend: 'up' } },
        m2: { type: 'Metric', props: { label: '转化率', value: '6.4%', delta: '+0.8%', trend: 'up' } },
      },
    }
    const first = buildGenUiPresentResult(args)
    const second = buildGenUiPresentResult(args)
    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(first.value.id).toBe(second.value.id)
    expect(first.value.kind).toBe('gen-ui')
    const reparsed = parsePresentResult(JSON.stringify(first.value))
    expect(reparsed).toEqual(first.value)
  })

  it('tolerates unknown component types and extra props instead of rejecting whole UI', () => {
    const res = normalizeGenUiSpec({
      root: 'main',
      elements: {
        main: { type: 'Stack', props: { gap: 'md', extraHint: true }, children: ['x1'] },
        x1: { type: 'CustomSparkline', props: { values: [1, 2, 3] } },
      },
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.value.elements.x1?.type).toBe('CustomSparkline')
  })

  it('rejects cycles and strips prototype-pollution keys', () => {
    const cycle = normalizeGenUiSpec({
      root: 'a',
      elements: {
        a: { type: 'Stack', children: ['b'] },
        b: { type: 'Stack', children: ['a'] },
      },
    })
    expect(cycle.ok).toBe(false)

    const polluted = JSON.parse(
      '{"root":"a","elements":{"a":{"type":"Text","props":{"content":"hi","__proto__":{"polluted":true},"constructor":"bad"}}}}',
    )
    const cleaned = normalizeGenUiSpec(polluted)
    expect(cleaned.ok).toBe(true)
    if (!cleaned.ok) return
    expect(Object.prototype.hasOwnProperty.call(cleaned.value.elements.a!.props!, '__proto__')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(cleaned.value.elements.a!.props!, 'constructor')).toBe(false)
    expect(cleaned.value.elements.a!.props!.content).toBe('hi')
  })

  it('rejects missing root or empty elements', () => {
    expect(normalizeGenUiSpec({ root: 'missing', elements: { a: { type: 'Text' } } }).ok).toBe(false)
    expect(normalizeGenUiSpec({ root: 'a', elements: {} }).ok).toBe(false)
  })

  it('preserves computed expressions and visibleWhen while stripping forbidden keys', () => {
    const built = buildGenUiPresentResult({
      title: '本地实时推演',
      root: 'r',
      state: { threshold: 430 },
      computed: JSON.parse('{"p95":"450 - 35","__proto__":"bad","constructor":"bad"}'),
      elements: {
        r: { type: 'Stack', children: ['warn'] },
        warn: { type: 'Callout', props: { content: '超时' }, visibleWhen: 'p95 > threshold' },
      },
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.value.spec.computed).toEqual({ p95: '450 - 35' })
    expect(built.value.spec.elements.warn?.visibleWhen).toBe('p95 > threshold')
  })
})
