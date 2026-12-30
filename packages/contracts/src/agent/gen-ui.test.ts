import { describe, expect, it } from 'vitest'
import {
  GEN_UI_PATCH_TOOL_INPUT_SCHEMA,
  GEN_UI_TOOL_INPUT_SCHEMA,
  applyGenUiPatch,
  applyPresentGenUiPatch,
  buildGenUiInlinePrompt,
  buildGenUiPresentResult,
  buildGenUiToolDescription,
  normalizeGenUiSpec,
  parseGenUiPatchEnvelope,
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

  it('auto-flattens nested children and single-root nested trees with collision-safe IDs', () => {
    const nested = normalizeGenUiSpec({
      root: 'main',
      elements: {
        main: {
          type: 'Stack',
          children: [
            { id: 'hero', type: 'Text', props: { text: 'Nested Hero' } },
            {
              type: 'Card',
              props: { title: 'Card' },
              children: [{ type: 'Badge', props: { text: 'Beta' } }],
            },
          ],
        },
        hero: { type: 'Separator' },
      },
    })
    expect(nested.ok).toBe(true)
    if (!nested.ok) return
    expect(nested.value.elements.hero?.type).toBe('Separator')
    const mainChildren = nested.value.elements.main?.children ?? []
    expect(mainChildren).toHaveLength(2)
    expect(mainChildren[0]).toBe('main_c0')
    expect(nested.value.elements.main_c0?.props?.content).toBe('Nested Hero')
    expect(nested.value.elements[mainChildren[1]!]?.type).toBe('Card')
    const badgeId = nested.value.elements[mainChildren[1]!]?.children?.[0]
    expect(badgeId && nested.value.elements[badgeId]?.props?.label).toBe('Beta')

    const singleRoot = normalizeGenUiSpec({
      type: 'Stack',
      state: { x: 1 },
      children: { type: 'Text', props: { value: 'Single child obj' } },
    })
    expect(singleRoot.ok).toBe(true)
    if (!singleRoot.ok) return
    expect(singleRoot.value.root).toBe('root')
    expect(singleRoot.value.state).toEqual({ x: 1 })
    const cId = singleRoot.value.elements.root?.children?.[0]
    expect(cId && singleRoot.value.elements[cId]?.props?.content).toBe('Single child obj')
  })

  it('normalizes prop aliases, infers omitted root with warning, and rejects explicit invalid root with diagnostics', () => {
    const inferred = normalizeGenUiSpec({
      elements: {
        first: {
          type: 'Stack',
          children: ['t1', 'b1', 'c1', 's1', 'tabs1', 'tbl1', 'diag1', 'code1', 'chart1', 'm1'],
        },
        t1: { type: 'Text', props: { text: 'Hello' } },
        b1: { type: 'Badge', props: { text: 'OK' } },
        c1: { type: 'Callout', props: { message: 'Note' } },
        s1: { type: 'Select', props: { id: 'sel', options: ['a', 'b'] } },
        tabs1: { type: 'Tabs', props: { tabs: ['Tab A', 'Tab B'] } },
        tbl1: { type: 'Table', props: { columns: ['col1', 'col2'], rows: [] } },
        diag1: { type: 'Diagram', props: { mermaidCode: 'graph TD; A-->B' } },
        code1: { type: 'CodeBlock', props: { lang: 'ts', content: 'const x = 1' } },
        chart1: { type: 'Chart', props: { type: 'bar', series: [{ label: 'Missing Key' }], data: [] } },
        m1: { type: 'Metric', props: { label: 'Cost', value: '10', change: '-5%' } },
      },
    })
    expect(inferred.ok).toBe(true)
    if (!inferred.ok) return
    expect(inferred.value.root).toBe('first')
    expect(inferred.value.elements.t1?.props?.content).toBe('Hello')
    expect(inferred.value.elements.b1?.props?.label).toBe('OK')
    expect(inferred.value.elements.c1?.props?.content).toBe('Note')
    expect(inferred.value.elements.s1?.props?.options).toEqual([
      { value: 'a', label: 'a' },
      { value: 'b', label: 'b' },
    ])
    expect(inferred.value.elements.tabs1?.props?.tabs).toEqual([
      { id: '0', label: 'Tab A' },
      { id: '1', label: 'Tab B' },
    ])
    expect(inferred.value.elements.tbl1?.props?.columns).toEqual([
      { key: 'col1', label: 'col1' },
      { key: 'col2', label: 'col2' },
    ])
    expect(inferred.value.elements.diag1?.props?.code).toBe('graph TD; A-->B')
    expect(inferred.value.elements.code1?.props).toMatchObject({ code: 'const x = 1', language: 'ts' })
    expect(inferred.value.elements.chart1?.props?.chartType).toBe('bar')
    expect(inferred.value.elements.m1?.props?.delta).toBe('-5%')
    expect(inferred.warnings?.some((w) => w.path === 'root')).toBe(true)
    expect(inferred.warnings?.some((w) => w.path === 'elements.chart1.props.series[0]')).toBe(true)

    const badRoot = normalizeGenUiSpec({ root: 'missing', elements: { a: { type: 'Text' } } })
    expect(badRoot.ok).toBe(false)
    if (badRoot.ok) return
    expect(badRoot.diagnostics[0]?.path).toBe('root')
  })

  it('builds declarative catalog-driven tool & inline prompts with custom overrides', () => {
    const toolDesc = buildGenUiToolDescription([
      { type: 'ReaderHighlight', category: 'custom', signature: 'ReaderHighlight({ quote, chapter })' },
      { type: 'Text', category: 'display', signature: 'Text({ content, customTone? })' },
    ])
    expect(toolDesc).toContain('ReaderHighlight({ quote, chapter })')
    expect(toolDesc).toContain('Text({ content, customTone? })')
    expect(toolDesc).toContain('可用组件目录（共 34 种）')
    expect(toolDesc).toContain('交互控件 state 值类型速查')
    expect(toolDesc).not.toContain('请围绕当前问题自由设计')

    const inlinePrompt = buildGenUiInlinePrompt()
    expect(inlinePrompt).toContain('```gen-ui')
    expect(inlinePrompt).toContain('可用组件目录（共 33 种）')
    expect(inlinePrompt).toContain('交互控件 state 值类型速查')
    expect(inlinePrompt).toContain('单行内联 `children:')
    expect(inlinePrompt).toContain('黄金范例 1')
    expect(inlinePrompt).toContain('黄金范例 2')
    expect(inlinePrompt).toContain('SvgVisual')
  })

  it('normalizes Math, Segmented, Tree, Quiz, and SvgVisual aliases and lists 33 builtins + 14 chart types', () => {
    const res = normalizeGenUiSpec({
      root: 'root',
      elements: {
        root: { type: 'Stack', children: ['f1', 'seg', 'tr', 'qz', 'sv'] },
        f1: { type: 'Math', props: { latex: 'E = mc^2', block: true } },
        seg: { type: 'Segmented', props: { id: 'mode', options: ['快览', '精读'] } },
        tr: { type: 'Tree', props: { nodes: [{ id: 'n1', label: '根节点' }] } },
        qz: {
          type: 'Quiz',
          props: {
            items: [{ question: '1+1=?', options: ['1', '2'], answer: 1 }],
          },
        },
        sv: { type: 'SvgVisual', props: { code: "<svg viewBox='0 0 100 40'><rect width='100' height='40'/></svg>" } },
      },
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.value.elements.f1?.props?.content).toBe('E = mc^2')
    expect(res.value.elements.f1?.props?.display).toBe(true)
    expect(res.value.elements.sv?.props?.svg).toContain('<rect')
    expect(res.value.elements.seg?.props?.options).toEqual([
      { value: '快览', label: '快览' },
      { value: '精读', label: '精读' },
    ])
    expect(res.value.elements.tr?.props?.items).toEqual([{ id: 'n1', label: '根节点' }])
    const q0 = (res.value.elements.qz?.props?.questions as Array<Record<string, unknown>>)?.[0]
    expect(q0?.prompt).toBe('1+1=?')
    expect(q0?.options).toEqual([
      { value: '1', label: '1' },
      { value: '2', label: '2' },
    ])

    const desc = buildGenUiToolDescription()
    expect(desc).toContain('共 33 种')
    for (const chartType of ['stackedBar', 'horizontalBar', 'radar', 'scatter', 'heatmap', 'funnel', 'gauge', 'waterfall', 'treemap']) {
      expect(desc).toContain(chartType)
    }
    for (const comp of ['Math', 'Compare', 'Matrix', 'Tree', 'Segmented', 'Quiz', 'ActionChips', 'SvgVisual']) {
      expect(desc).toContain(comp)
    }
  })

  it('applies incremental GenUiPatch and preserves stable targetId', () => {
    const base = buildGenUiPresentResult({
      targetId: 'present-gen-ui-fixed01',
      title: '初始看板',
      root: 'root',
      state: { threshold: 50, keepMe: 'yes' },
      computed: { doubled: 'threshold * 2', oldExpr: '1 + 1' },
      elements: {
        root: { type: 'Stack', children: ['m1', 'old'] },
        m1: { type: 'Metric', props: { label: '阈值', value: '{{threshold}}' } },
        old: { type: 'Text', props: { content: '将删除' } },
      },
    })
    expect(base.ok).toBe(true)
    if (!base.ok) return
    expect(base.value.id).toBe('present-gen-ui-fixed01')

    const specPatch = applyGenUiPatch(base.value.spec, {
      state: { threshold: 80 },
      computed: { oldExpr: null },
      removeElements: ['old'],
      upsertElements: {
        m2: { type: 'Text', props: { text: '新增节点' } },
        root: { type: 'Stack', children: ['m1', 'm2'] },
      },
    })
    expect(specPatch.ok).toBe(true)
    if (!specPatch.ok) return
    expect(specPatch.value.state).toEqual({ threshold: 80, keepMe: 'yes' })
    expect(specPatch.value.computed).toEqual({ doubled: 'threshold * 2' })
    expect(specPatch.value.elements.old).toBeUndefined()
    expect(specPatch.value.elements.m2?.props?.content).toBe('新增节点')

    const env = parseGenUiPatchEnvelope({
      schemaVersion: 1,
      kind: 'gen-ui-patch',
      targetId: 'present-gen-ui-fixed01',
      patch: {
        title: '更新后看板',
        state: { threshold: 90 },
      },
    })
    expect(env).not.toBeNull()
    const applied = applyPresentGenUiPatch(base.value, env)
    expect(applied.ok).toBe(true)
    if (!applied.ok) return
    expect(applied.value.id).toBe('present-gen-ui-fixed01')
    expect(applied.value.title).toBe('更新后看板')
    expect(applied.value.spec.state?.threshold).toBe(90)
  })

  it('aligns GEN_UI schemas and buildGenUiPresentResult with forgiving single-root and nested children inputs', () => {
    expect(GEN_UI_TOOL_INPUT_SCHEMA.required).toEqual(['title'])
    expect(GEN_UI_TOOL_INPUT_SCHEMA.properties.elements.additionalProperties.properties.children).toHaveProperty('anyOf')
    expect(GEN_UI_PATCH_TOOL_INPUT_SCHEMA.properties.upsertElements.additionalProperties.properties.children).toHaveProperty('anyOf')

    const singleRootEnvelope = buildGenUiPresentResult({
      title: '单根嵌套卡',
      type: 'Stack',
      children: [{ type: 'Text', props: { text: 'ok' } }],
    })
    expect(singleRootEnvelope.ok).toBe(true)
    if (!singleRootEnvelope.ok) return
    expect(singleRootEnvelope.value.spec.root).toBe('root')
    const cId = singleRootEnvelope.value.spec.elements.root?.children?.[0]
    expect(cId && singleRootEnvelope.value.spec.elements[cId]?.props?.content).toBe('ok')
  })
})

it('documents sharedScope and preserves it for flat, nested and wrapped tool inputs', () => {
  expect(buildGenUiInlinePrompt()).toContain('{"meta":{"sharedScope":"watch"}}')
  expect(buildGenUiToolDescription()).toContain('sharedScope')
  expect(GEN_UI_TOOL_INPUT_SCHEMA.properties.sharedScope.maxLength).toBe(40)
  const text = { type: 'Text', props: { content: 'episode' } }
  for (const shape of [text, { elements: { root: text } }, { spec: text }]) {
    const result = buildGenUiPresentResult({ title: 'Test', sharedScope: 'watch', ...shape })
    expect(result.ok && result.value.spec.sharedScope).toBe('watch')
  }
  const unsafe = buildGenUiPresentResult({ title: 'Test', sharedScope: '__proto__', ...text })
  expect(unsafe.ok && unsafe.value.spec.sharedScope).toBeUndefined()
})
