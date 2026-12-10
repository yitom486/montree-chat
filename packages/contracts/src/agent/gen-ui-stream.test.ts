import { describe, expect, it } from 'vitest'
import { parseGenUiStream, toInlinePresentGenUi } from '../index.js'

describe('parseGenUiStream', () => {
  it('parses JSONL incrementally line by line and holds back unfinished trailing line', () => {
    const chunk1 = '{"meta":{"title":"成本推演","summary":"实时计算"}}\n{"state":{"qps":120'
    const res1 = parseGenUiStream(chunk1, { closed: false })
    expect(res1.title).toBe('成本推演')
    expect(res1.summary).toBe('实时计算')
    expect(res1.spec).toBeNull()
    expect(res1.failed).toBe(false)

    const chunk2 =
      '{"meta":{"title":"成本推演","summary":"实时计算"}}\n' +
      '{"state":{"qps":120},"computed":{"monthly":"qps * 18"}}\n' +
      '{"id":"root","type":"Stack","children":["kpi","btn"]}\n'
    const res2 = parseGenUiStream(chunk2, { closed: false })
    expect(res2.failed).toBe(false)
    expect(res2.spec?.root).toBe('root')
    expect(res2.spec?.state).toEqual({ qps: 120 })
    expect(res2.spec?.computed).toEqual({ monthly: 'qps * 18' })
    expect(res2.elementCount).toBe(1)

    const chunk3 = chunk2 + '{"id":"kpi","type":"Metric","props":{"label":"月度","value":"{{monthly}}"}}\n'
    const res3 = parseGenUiStream(chunk3, { closed: true })
    expect(res3.failed).toBe(false)
    expect(res3.elementCount).toBe(2)

    const present = toInlinePresentGenUi('inline-1', res3)
    expect(present).toMatchObject({
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'inline-1',
      title: '成本推演',
    })
  })

  it('isolates single bad JSON lines without breaking valid elements', () => {
    const raw = [
      '{"id":"root","type":"Stack","children":["a","b"]}',
      '{bad json syntax!!!',
      '{"id":"a","type":"Text","props":{"text":"Alias works"}}',
      '{"op":"remove","id":"b"}',
    ].join('\n')
    const res = parseGenUiStream(raw, { closed: true })
    expect(res.failed).toBe(false)
    expect(res.spec?.elements.a?.props?.content).toBe('Alias works')
    expect(res.spec?.elements.root?.children).toEqual(['a'])
    expect(res.diagnostics.some((d) => d.path === 'line:2')).toBe(true)
  })

  it('supports nested children inside JSONL lines and multi-line single JSON fallback on close', () => {
    const jsonlNested =
      '{"id":"root","type":"Stack","children":[{"type":"Badge","props":{"text":"Inline"}}]}\n'
    const resNested = parseGenUiStream(jsonlNested, { closed: true })
    expect(resNested.failed).toBe(false)
    expect(resNested.elementCount).toBe(2)

    const prettyJson = `{
      "title": "完整 JSON 兜底",
      "root": "r",
      "elements": {
        "r": { "type": "Text", "props": { "text": "Hello" } }
      }
    }`
    const openPretty = parseGenUiStream(prettyJson.slice(0, 40), { closed: false })
    expect(openPretty.spec).toBeNull()
    expect(openPretty.failed).toBe(false)

    const closedPretty = parseGenUiStream(prettyJson, { closed: true })
    expect(closedPretty.failed).toBe(false)
    expect(closedPretty.title).toBe('完整 JSON 兜底')
    expect(closedPretty.spec?.elements.r?.props?.content).toBe('Hello')
  })

  it('marks invalid closed payload as failed', () => {
    const res = parseGenUiStream('not valid json at all', { closed: true })
    expect(res.spec).toBeNull()
    expect(res.failed).toBe(true)
  })

  it('auto-wraps sequential ID-free JSONL elements in an implicit Stack and propagates meta.chrome', () => {
    const raw = [
      '{"meta":{"title":"复利倍增","chrome":"minimal"}}',
      '{"state":{"rate":8},"computed":{"years":"round(72 / rate)"}}',
      '{"type":"Slider","props":{"id":"rate","label":"年化","min":1,"max":20}}',
      '{"type":"Metric","props":{"label":"翻倍年数","value":"{{years}} 年"}}',
      '',
    ].join('\n')

    const streamingRes = parseGenUiStream(raw, { closed: false })
    expect(streamingRes.failed).toBe(false)
    expect(streamingRes.chrome).toBe('minimal')
    expect(streamingRes.spec?.root).toBe('__gen_ui_root')
    const rootEl = streamingRes.spec?.elements.__gen_ui_root
    expect(rootEl?.type).toBe('Stack')
    expect(rootEl?.children).toHaveLength(2)

    const present = toInlinePresentGenUi('inline-shorthand', streamingRes)
    expect(present?.chrome).toBe('minimal')
  })

  it('recovers gracefully when explicit root line is broken/missing on close', () => {
    const raw = [
      '{"meta":{"title":"容错恢复","root":"missing_root"}}',
      '{broken root line',
      '{"id":"m1","type":"Metric","props":{"label":"A","value":"1"}}',
      '{"id":"m2","type":"Metric","props":{"label":"B","value":"2"}}',
    ].join('\n')

    // 未闭合前继续等待缺失的显式 root
    const openRes = parseGenUiStream(`${raw}\n`, { closed: false })
    expect(openRes.spec).toBeNull()
    expect(openRes.failed).toBe(false)

    // 闭合后自动用隐式 Stack 救回有效元素
    const closedRes = parseGenUiStream(raw, { closed: true })
    expect(closedRes.failed).toBe(false)
    expect(closedRes.spec?.elements[closedRes.spec.root]?.type).toBe('Stack')
    expect(closedRes.spec?.elements[closedRes.spec.root]?.children).toEqual(['m1', 'm2'])
    expect(closedRes.diagnostics.some((d) => d.path === 'root')).toBe(true)
  })

  it('preserves trailing anonymous elements after an anonymous nested container on line 1', () => {
    const raw = [
      '{"meta":{"title":"匿名容器不吞后续元素"}}',
      '{"type":"Grid","props":{"columns":2},"children":[{"type":"Metric","props":{"label":"A","value":"1"}},{"type":"Metric","props":{"label":"B","value":"2"}}]}',
      '{"type":"Slider","props":{"id":"k","label":"系数","min":1,"max":10}}',
      '{"type":"Text","props":{"content":"当前系数 {{k}}"}}',
    ].join('\n')

    const res = parseGenUiStream(raw, { closed: true })
    expect(res.failed).toBe(false)
    expect(res.spec).not.toBeNull()
    const rootEl = res.spec?.elements[res.spec.root]
    expect(rootEl?.type).toBe('Stack')
    expect(rootEl?.children).toHaveLength(3)
    const childTypes = (rootEl?.children ?? []).map((cid) => res.spec?.elements[cid]?.type)
    expect(childTypes).toEqual(['Grid', 'Slider', 'Text'])
    const gridId = rootEl?.children?.[0]
    expect(gridId ? res.spec?.elements[gridId]?.children : []).toHaveLength(2)
  })
})
