// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PresentGenUi } from '@yitom/contracts'
import { GenUiCard, buildGenUiSubmitPayload } from './gen-ui-card.js'
import type { GenUiCatalog } from './gen-ui-types.js'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

function makeDashboardResult(): PresentGenUi {
  return {
    schemaVersion: 1,
    kind: 'gen-ui',
    id: 'present-gen-ui-dash01',
    title: '方案对比看板',
    summary: '3 项核心指标 + 趋势图 + 交互决策',
    spec: {
      root: 'root',
      elements: {
        root: { type: 'Stack', props: { gap: 'md' }, children: ['kpis', 'tabs', 'form', 'submit'] },
        kpis: { type: 'Grid', props: { columns: 2 }, children: ['m1', 'm2'] },
        m1: { type: 'Metric', props: { label: '渲染成功率', value: '98.5%', change: '+42%', trend: 'up' } },
        m2: { type: 'Metric', props: { label: '首屏耗时', value: '12ms', change: '-65%', trend: 'down' } },
        tabs: {
          type: 'Tabs',
          props: {
            tabs: [
              { id: 'chart', label: '趋势图' },
              { id: 'table', label: '数据表' },
            ],
          },
          children: ['chartBar', 'cmpTable'],
        },
        chartBar: {
          type: 'Chart',
          props: {
            chartType: 'bar',
            title: '各模型成功率',
            xKey: 'model',
            data: [
              { model: 'Claude', score: 96 },
              { model: 'GPT-5', score: 94 },
              { model: 'Gemini', score: 92 },
            ],
          },
        },
        cmpTable: {
          type: 'Table',
          props: {
            columns: [
              { key: 'name', label: '方案' },
              { key: 'cost', label: '开销', align: 'right' },
            ],
            rows: [
              { name: '方案 B', cost: 80 },
              { name: '方案 A', cost: 20 },
              { name: '方案 C', cost: 50 },
            ],
          },
        },
        form: { type: 'Stack', children: ['sel', 'slider', 'chk', 'inp'] },
        sel: {
          type: 'Select',
          props: {
            id: 'plan',
            label: '推荐方案',
            defaultValue: 'A',
            options: [
              { value: 'A', label: '方案 A' },
              { value: 'B', label: '方案 B' },
            ],
          },
        },
        slider: { type: 'Slider', props: { id: 'budget', label: '预算上限', min: 10, max: 100, step: 10, defaultValue: 40, unit: '万' } },
        chk: {
          type: 'Checklist',
          props: {
            id: 'checks',
            label: '前置确认',
            items: [
              { id: 'sec', label: '安全沙箱', checked: true },
              { id: 'theme', label: '主题适配', checked: false },
            ],
          },
        },
        inp: { type: 'Input', props: { id: 'note', label: '补充说明', defaultValue: '先灰度' } },
        submit: { type: 'Button', props: { label: '应用该方案', action: 'submit', payload: { source: 'dashboard' } } },
      },
    },
  }
}

describe('GenUiCard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })

  it('renders KPIs, SVG bar chart, tabs switching and sortable table', () => {
    act(() => {
      root.render(createElement(GenUiCard, { result: makeDashboardResult(), threadId: 't-1' }))
    })

    expect(container.textContent).toContain('方案对比看板')
    expect(container.textContent).toContain('98.5%')
    expect(container.querySelector('[data-testid="gen-ui-chart"] svg')).not.toBeNull()

    // Switch to second tab (Table)
    const tabBtns = Array.from(container.querySelectorAll('[role="tab"]'))
    expect(tabBtns).toHaveLength(2)
    act(() => {
      ;(tabBtns[1] as HTMLButtonElement).click()
    })
    expect(container.querySelector('[data-testid="gen-ui-table"]')).not.toBeNull()

    // Sort by numeric column '开销'
    const costHeaderBtn = Array.from(container.querySelectorAll('th button')).find((b) =>
      b.textContent?.includes('开销'),
    ) as HTMLButtonElement
    act(() => {
      costHeaderBtn.click()
    })
    const rowsAsc = Array.from(container.querySelectorAll('tbody tr')).map((r) => r.textContent)
    expect(rowsAsc[0]).toContain('方案 A')
    expect(rowsAsc[2]).toContain('方案 B')
  })

  it('renders pie/donut and line charts without external chart libraries', () => {
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'present-gen-ui-charts',
      title: '多图表视图',
      spec: {
        root: 'root',
        elements: {
          root: { type: 'Grid', props: { columns: 2 }, children: ['pie', 'line'] },
          pie: {
            type: 'Chart',
            props: {
              chartType: 'donut',
              data: [
                { name: '前端', value: 60 },
                { name: '后端', value: 40 },
              ],
            },
          },
          line: {
            type: 'Chart',
            props: {
              chartType: 'area',
              xKey: 'day',
              data: [
                { day: '周一', pv: 10 },
                { day: '周二', pv: 30 },
              ],
            },
          },
        },
      },
    }
    act(() => {
      root.render(createElement(GenUiCard, { result: res }))
    })
    const charts = container.querySelectorAll('[data-testid="gen-ui-chart"] svg')
    expect(charts).toHaveLength(2)
  })

  it('collects interactive state changes and invokes onSubmit with structured payload', async () => {
    const onSubmit = vi.fn()
    act(() => {
      root.render(
        createElement(GenUiCard, {
          result: makeDashboardResult(),
          threadId: 'thread-42',
          onSubmit,
        }),
      )
    })

    // Select '方案 B'
    const planB = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === '方案 B')
    act(() => {
      planB?.click()
    })

    // Check '主题适配'
    const checkboxes = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    act(() => {
      checkboxes[1]?.click()
    })

    // Click submit button
    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('应用该方案'),
    )
    await act(async () => {
      submitBtn?.click()
    })

    expect(onSubmit).toHaveBeenCalledTimes(1)
    const payload = onSubmit.mock.calls[0]![0]
    expect(payload.resultId).toBe('present-gen-ui-dash01')
    expect(payload.threadId).toBe('thread-42')
    expect(payload.selections.plan).toBe('B')
    expect(payload.selections.checks).toEqual(['sec', 'theme'])
    expect(payload.selections.budget).toBe('40')
    expect(payload.selections.note).toBe('先灰度')
    expect(payload.selections.source).toBe('dashboard')
    expect(payload.displayText).toContain('推荐方案=B')
    expect(payload.promptText).toContain('[gen-ui-submit resultId=present-gen-ui-dash01]')
  })

  it('degrades unknown component types gracefully while still rendering children', () => {
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'present-gen-ui-unknown',
      title: '容错测试',
      spec: {
        root: 'root',
        elements: {
          root: { type: 'FancyFutureWidget', children: ['inner'] },
          inner: { type: 'Text', props: { text: '子内容依然可见' } },
        },
      },
    }
    act(() => {
      root.render(createElement(GenUiCard, { result: res }))
    })
    expect(container.querySelector('[data-testid="gen-ui-unknown"]')?.textContent).toContain('FancyFutureWidget')
    expect(container.textContent).toContain('子内容依然可见')
  })

  it('supports host custom catalog components and onOpenInPane', () => {
    const onAction = vi.fn()
    const onOpenInPane = vi.fn()
    const customCatalog: GenUiCatalog = {
      Citation: ({ props, runtime }) =>
        createElement(
          'button',
          {
            type: 'button',
            'data-testid': 'host-citation',
            onClick: () => runtime.triggerAction?.('open-citation', { chapter: props.chapter }),
          },
          `引用：${String(props.chapter)}`,
        ),
    }
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'present-gen-ui-custom',
      title: '宿主扩展组件',
      spec: {
        root: 'c',
        elements: {
          c: { type: 'Citation', props: { chapter: '第三章' } },
        },
      },
    }

    act(() => {
      root.render(
        createElement(GenUiCard, {
          result: res,
          catalog: customCatalog,
          onAction,
          onOpenInPane,
        }),
      )
    })

    act(() => {
      ;(container.querySelector('[data-testid="host-citation"]') as HTMLButtonElement).click()
    })
    expect(onAction).toHaveBeenCalledWith('open-citation', { chapter: '第三章' })

    const paneBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('展开面板'),
    )
    act(() => {
      paneBtn?.click()
    })
    expect(onOpenInPane).toHaveBeenCalledWith(res)
  })
})

describe('buildGenUiSubmitPayload', () => {
  it('formats empty state cleanly', () => {
    const out = buildGenUiSubmitPayload({ id: 'g1', title: '确认框' }, 't1', {})
    expect(out.displayText).toContain('已点击确认')
    expect(out.promptText).toContain('- action: confirm')
  })
})
