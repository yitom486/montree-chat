// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PresentGenUi } from '@yitom/contracts'
import { GenUiCard, buildGenUiSubmitPayload } from './gen-ui-card.js'
import { ChatUiProvider } from '../chat/chat-ui-context.js'
import { MessageGenUiScopeProvider } from '../chat/chat-gen-ui-scope.js'
import type { GenerativeSubmitPayload } from '@yitom/chat-core'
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

  it('shows immediate submitting feedback on async submit and supports instant reset/setState and custom action fallback', async () => {
    let resolveSubmit!: () => void
    const onSubmit = vi.fn(
      (_payload: GenerativeSubmitPayload) =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve
        }),
    )
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'present-gen-ui-responsive',
      title: '按钮实时响应测试',
      spec: {
        root: 'root',
        elements: {
          root: { type: 'Stack', children: ['sel', 'btns'] },
          sel: {
            type: 'Select',
            props: {
              id: 'mode',
              label: '模式',
              defaultValue: 'fast',
              options: [
                { value: 'fast', label: '快速' },
                { value: 'deep', label: '深度' },
              ],
            },
          },
          btns: { type: 'Stack', props: { direction: 'horizontal' }, children: ['preset', 'reset', 'custom'] },
          preset: { type: 'Button', props: { label: '切到深度', action: 'setState', payload: { mode: 'deep' } } },
          reset: { type: 'Button', props: { label: '重置', action: 'reset' } },
          custom: { type: 'Button', props: { label: '立即执行', action: 'confirm', payload: { source: 'cta' } } },
        },
      },
    }

    act(() => {
      root.render(createElement(GenUiCard, { result: res, threadId: 't-resp', onSubmit }))
    })

    const presetBtn = container.querySelector('[data-action="setState"]') as HTMLButtonElement
    const resetBtn = container.querySelector('[data-action="reset"]') as HTMLButtonElement
    const customBtn = container.querySelector('[data-action="confirm"]') as HTMLButtonElement
    const deepRadio = Array.from(container.querySelectorAll('[role="radio"]')).find((b) => b.textContent === '深度') as HTMLButtonElement

    // 1) setState updates local state in 0ms and flashes feedback
    expect(deepRadio.getAttribute('aria-checked')).toBe('false')
    act(() => {
      presetBtn.click()
    })
    expect(deepRadio.getAttribute('aria-checked')).toBe('true')
    expect(presetBtn.textContent).toContain('已应用')

    // 2) reset restores initial state in 0ms and flashes feedback
    act(() => {
      resetBtn.click()
    })
    expect(deepRadio.getAttribute('aria-checked')).toBe('false')
    expect(resetBtn.textContent).toContain('已重置')

    // 3) custom action without onAction falls back to onSubmit and shows immediate 发送中… -> 已提交
    act(() => {
      customBtn.click()
    })
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]?.[0]?.selections).toMatchObject({ mode: 'fast', action: 'confirm', source: 'cta' })
    expect(customBtn.textContent).toContain('发送中…')
    expect(customBtn.getAttribute('aria-busy')).toBe('true')
    expect(customBtn.disabled).toBe(true)

    await act(async () => {
      resolveSubmit()
      await Promise.resolve()
    })
    expect(customBtn.textContent).toContain('已提交')
    expect(customBtn.disabled).toBe(false)
  })

  it('updates metrics, charts, threshold lines, and conditional callouts in 0ms locally without invoking onSubmit', () => {
    const onSubmit = vi.fn()
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'present-gen-ui-local-reactive',
      title: '零往返实时推演看板',
      spec: {
        root: 'root',
        state: { threshold: 430, opts: ['eu', 'cache'] },
        computed: {
          p95: "455 - (has(opts, 'eu') ? 35 : 0) - (has(opts, 'cache') ? 15 : 0)",
          savings: "has(opts, 'light') ? 2400 : 0",
          alerting: 'p95 > threshold',
        },
        elements: {
          root: { type: 'Stack', children: ['kpis', 'chart', 'warn', 'threshold', 'opts'] },
          kpis: { type: 'Grid', props: { columns: 2 }, children: ['mP95', 'mSave'] },
          mP95: { type: 'Metric', props: { label: '预计 P95', value: '{{p95}}ms' } },
          mSave: { type: 'Metric', props: { label: '月省成本', value: '${{savings}}' } },
          chart: {
            type: 'Chart',
            props: {
              chartType: 'bar',
              xKey: 'region',
              thresholdKey: 'threshold',
              data: [
                { region: '欧区', p95: "{{455 - (has(opts, 'eu') ? 35 : 0)}}" },
                { region: '亚太', p95: 380 },
              ],
            },
          },
          warn: {
            type: 'Callout',
            visibleWhen: 'alerting',
            props: { tone: 'warning', title: '超出阈值', content: '当前 P95={{p95}}ms > {{threshold}}ms' },
          },
          threshold: { type: 'Slider', props: { id: 'threshold', label: 'P95 阈值', min: 350, max: 500, step: 10, defaultValue: 430, unit: 'ms' } },
          opts: {
            type: 'Checklist',
            props: {
              id: 'opts',
              label: '优化项',
              items: [
                { id: 'eu', label: '欧区节点扩容' },
                { id: 'cache', label: '延长缓存 TTL' },
                { id: 'light', label: '分流至轻量模型' },
              ],
            },
          },
        },
      },
    }

    act(() => {
      root.render(createElement(GenUiCard, { result: res, threadId: 't-local', onSubmit }))
    })

    // 初始：eu+cache 勾选 -> p95=405ms, threshold=430ms, savings=$0, 不告警；勾选文本无删除线
    expect(container.textContent).toContain('405ms')
    expect(container.textContent).toContain('$0')
    expect(container.textContent).not.toContain('超出阈值')
    expect(container.querySelector('[data-testid="gen-ui-chart-threshold"]')?.textContent).toContain('430')
    const euSpan = Array.from(container.querySelectorAll('[data-testid="gen-ui-checklist"] span')).find(
      (el) => el.textContent === '欧区节点扩容',
    )
    expect(euSpan?.className).not.toContain('line-through')

    // 1) 取消勾选 eu -> p95 立刻跳到 440ms (>430ms)，0ms 出现告警 Callout
    const checkboxes = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    act(() => {
      checkboxes[0]?.click()
      checkboxes[2]?.click()
    })
    expect(container.textContent).toContain('440ms')
    expect(container.textContent).toContain('$2400')
    expect(container.textContent).toContain('超出阈值')
    expect(container.textContent).toContain('当前 P95=440ms > 430ms')

    // 2) 拖动滑块把阈值调高到 460 -> 0ms 更新阈值线，告警自动消失
    const slider = container.querySelector('input[type="range"]') as HTMLInputElement
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
      setter?.call(slider, '460')
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      slider.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(container.querySelector('[data-testid="gen-ui-chart-threshold"]')?.textContent).toContain('460')
    expect(container.textContent).not.toContain('超出阈值')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('renders Stepper, Switch, Accordion, FlipCard, KeyValue, Diagram, and formatted Text with 0ms linkage', () => {
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'present-gen-ui-diverse-components',
      title: 'TCP 握手交互拆解',
      spec: {
        root: 'root',
        state: { step: 0, tlsEnabled: false },
        computed: {
          rttCount: 'tlsEnabled ? 2 : 1',
        },
        elements: {
          root: { type: 'Stack', children: ['intro', 'tls', 'kv', 'stepper', 'acc', 'flip', 'diag'] },
          intro: { type: 'Text', props: { content: '关键机制：**三次握手** 与 `SYN/ACK` 序号确认。' } },
          tls: { type: 'Switch', props: { id: 'tlsEnabled', label: '启用 TLS 1.3', defaultValue: false } },
          kv: {
            type: 'KeyValue',
            props: {
              items: [
                { key: '握手耗时', value: '{{rttCount}} RTT' },
                { key: '状态', value: '已就绪', tone: 'success' },
              ],
            },
          },
          stepper: {
            type: 'Stepper',
            props: {
              id: 'step',
              steps: [
                { title: 'SYN', description: '客户端发送初始序列号' },
                { title: 'SYN-ACK', description: '服务端回复确认号' },
              ],
            },
            children: ['s1Note', 's2Note'],
          },
          s1Note: { type: 'Badge', props: { label: '阶段1详情' } },
          s2Note: { type: 'Badge', props: { label: '阶段2详情' } },
          acc: {
            type: 'Accordion',
            props: {
              items: [{ title: '为什么不是两次？', content: '防止**历史失效报文**重连。', defaultOpen: false }],
            },
          },
          flip: {
            type: 'FlipCard',
            props: { cards: [{ front: 'SYN 报文标志位？', back: 'Synchronize Sequence Numbers' }] },
          },
          diag: {
            type: 'Diagram',
            props: { title: '握手时序', code: '```mermaid\nsequenceDiagram\nA->>B: SYN\n```' },
          },
        },
      },
    }

    const renderedMermaid: string[] = []
    act(() => {
      root.render(
        createElement(GenUiCard, {
          result: res,
          threadId: 't-diverse',
          renderMermaid: (src: string) => {
            renderedMermaid.push(src)
            return createElement('div', { 'data-testid': 'mock-mermaid' }, src)
          },
        }),
      )
    })

    // Text 行内加粗与行内代码
    expect(container.querySelector('strong')?.textContent).toBe('三次握手')
    expect(container.querySelector('code')?.textContent).toBe('SYN/ACK')

    // Switch 0ms 切换联动 KeyValue
    expect(container.textContent).toContain('1 RTT')
    const sw = container.querySelector('[data-testid="gen-ui-switch"]') as HTMLButtonElement
    act(() => {
      sw.click()
    })
    expect(sw.getAttribute('aria-checked')).toBe('true')
    expect(container.textContent).toContain('2 RTT')

    // Stepper 下一步切换显示子内容
    expect(container.textContent).toContain('阶段1详情')
    const nextBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('下一步')) as HTMLButtonElement
    act(() => {
      nextBtn.click()
    })
    expect(container.textContent).toContain('阶段2详情')

    // Accordion 展开
    const accBtn = Array.from(container.querySelectorAll('[data-testid="gen-ui-accordion"] button'))[0] as HTMLButtonElement
    act(() => {
      accBtn.click()
    })
    expect(container.textContent).toContain('历史失效报文')

    // FlipCard 翻转
    const flipBtn = container.querySelector('[data-testid="gen-ui-flipcard"] button') as HTMLButtonElement
    expect(flipBtn.textContent).toContain('SYN 报文标志位？')
    act(() => {
      flipBtn.click()
    })
    expect(flipBtn.textContent).toContain('Synchronize Sequence Numbers')

    // Diagram 剥离围栏后走 renderMermaid 槽位
    expect(renderedMermaid.length).toBeGreaterThanOrEqual(1)
    expect([...new Set(renderedMermaid)]).toEqual(['sequenceDiagram\nA->>B: SYN'])
    expect(container.querySelector('[data-testid="mock-mermaid"]')?.textContent).toBe('sequenceDiagram\nA->>B: SYN')
  })

  it('renderHeaderActions receives live state & resolvedState across user interactions', () => {
    const snapshots: Array<{ checked: unknown; doubled: unknown }> = []
    act(() => {
      root.render(
        createElement(GenUiCard, {
          result: {
            schemaVersion: 1,
            kind: 'gen-ui',
            id: 'g-header',
            title: '实时状态槽测试',
            spec: {
              root: 'sw',
              state: { enabled: false },
              computed: { labelCount: 'enabled ? 2 : 0' },
              elements: {
                sw: { type: 'Switch', props: { id: 'enabled', label: '启用开关' } },
              },
            },
          },
          renderHeaderActions: ({ state, resolvedState }) => {
            snapshots.push({ checked: state.enabled, doubled: resolvedState.labelCount })
            return createElement('span', { 'data-testid': 'header-slot-count' }, String(resolvedState.labelCount))
          },
        }),
      )
    })

    expect(container.querySelector('[data-testid="header-slot-count"]')?.textContent).toBe('0')
    expect(snapshots[snapshots.length - 1]).toEqual({ checked: false, doubled: 0 })

    const switchBtn = container.querySelector('[role="switch"]') as HTMLButtonElement
    act(() => {
      switchBtn.click()
    })

    expect(container.querySelector('[data-testid="header-slot-count"]')?.textContent).toBe('2')
    expect(snapshots[snapshots.length - 1]).toEqual({ checked: true, doubled: 2 })
  })

  it('supports zoomable={false} and bare mode without zoom portal, and renders in SSR', () => {
    const simpleResult: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-bare',
      title: '轻量嵌入卡',
      summary: '无弹层',
      spec: {
        root: 'txt',
        elements: {
          txt: { type: 'Text', props: { content: '正文内容' } },
        },
      },
    }

    act(() => {
      root.render(createElement(GenUiCard, { result: simpleResult, zoomable: false }))
    })
    expect(container.querySelector('[data-testid="gen-ui-card"]')?.textContent).toContain('轻量嵌入卡')
    expect(container.querySelector('[data-testid="gen-ui-card"]')?.textContent).toContain('正文内容')
    expect(container.querySelector('button[title="放大查看"]')).toBeNull()

    act(() => {
      root.render(createElement(GenUiCard, { result: simpleResult, bare: true }))
    })
    const bareCard = container.querySelector('[data-testid="gen-ui-card"]')
    expect(bareCard?.getAttribute('data-present-id')).toBe('g-bare')
    expect(bareCard?.querySelector('h4')).toBeNull()
    expect(bareCard?.textContent).toContain('正文内容')
    expect(container.querySelector('button[title="放大查看"]')).toBeNull()

    const ssrBare = renderToStaticMarkup(createElement(GenUiCard, { result: simpleResult, bare: true }))
    expect(ssrBare).toContain('data-testid="gen-ui-card"')
    expect(ssrBare).toContain('正文内容')

    const ssrNoZoom = renderToStaticMarkup(createElement(GenUiCard, { result: simpleResult, zoomable: false }))
    expect(ssrNoZoom).toContain('轻量嵌入卡')
    expect(ssrNoZoom).toContain('正文内容')
  })

  it('hydrates from initialState and notifies onStateChange only after user mutations', () => {
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-persist',
      title: '状态持久化',
      spec: {
        root: 'root',
        state: { count: 1, enabled: false },
        computed: { doubled: 'count * 2' },
        elements: {
          root: { type: 'Stack', children: ['val', 'toggle', 'inc'] },
          val: { type: 'Text', props: { content: '当前={{count}} 双倍={{doubled}}' } },
          toggle: { type: 'Switch', props: { id: 'enabled', label: '开关' } },
          inc: { type: 'Button', props: { label: '设为9', action: 'setState', payload: { count: 9 } } },
        },
      },
    }
    const onStateChange = vi.fn()
    act(() => {
      root.render(
        createElement(GenUiCard, {
          result: res,
          initialState: { count: 4, enabled: true },
          onStateChange,
        }),
      )
    })

    expect(container.textContent).toContain('当前=4 双倍=8')
    expect(container.querySelector('[data-testid="gen-ui-switch"]')?.getAttribute('aria-checked')).toBe('true')
    expect(onStateChange).not.toHaveBeenCalled()

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-action="setState"]')?.click()
    })
    expect(container.textContent).toContain('当前=9 双倍=18')
    expect(onStateChange).toHaveBeenCalledTimes(1)
    expect(onStateChange).toHaveBeenLastCalledWith(
      { count: 9, enabled: true },
      { count: 9, enabled: true, doubled: 18 },
    )
  })

  it('executes structured callTool action, resolves toolArgs expressions, and writes statePatch/resultKey back', async () => {
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-tool',
      title: '端侧工具联动',
      spec: {
        root: 'root',
        state: { query: 'latency', limit: 5, rowsCount: 0 },
        computed: {
          hasRows: 'rowsCount > 0',
        },
        elements: {
          root: { type: 'Stack', children: ['run', 'rawBtn', 'doneBanner'] },
          run: {
            type: 'Button',
            props: {
              label: '查询指标',
              action: 'callTool',
              toolName: 'metrics.query',
              toolArgs: { q: '{{query}}', top: '{{limit * 2}}' },
              resultKey: 'lastSummary',
            },
          },
          rawBtn: {
            type: 'Button',
            props: {
              label: '拉取摘要',
              action: 'callTool',
              toolName: 'metrics.raw',
              resultKey: 'rawText',
            },
          },
          doneBanner: {
            type: 'Text',
            visibleWhen: 'hasRows',
            props: { content: '结果={{lastSummary}} | 摘要={{rawText}}' },
          },
        },
      },
    }
    const onStateChange = vi.fn()
    const onCallTool = vi.fn(async (req) => {
      if (req.toolName === 'metrics.query') {
        return {
          statePatch: { rowsCount: 3 },
          value: 'P95=120ms',
          message: '已刷新',
        }
      }
      return 'OK-RAW'
    })

    act(() => {
      root.render(
        createElement(GenUiCard, {
          result: res,
          threadId: 'th-tool',
          onCallTool,
          onStateChange,
        }),
      )
    })

    expect(container.textContent).not.toContain('P95=120ms')

    await act(async () => {
      container.querySelectorAll<HTMLButtonElement>('[data-action="callTool"]')[0]?.click()
      await Promise.resolve()
    })

    expect(onCallTool).toHaveBeenCalledWith(
      expect.objectContaining({
        toolName: 'metrics.query',
        args: { q: 'latency', top: 10 },
        resultKey: 'lastSummary',
        threadId: 'th-tool',
      }),
    )
    expect(container.textContent).toContain('结果=P95=120ms')
    expect(onStateChange).toHaveBeenCalled()

    await act(async () => {
      container.querySelectorAll<HTMLButtonElement>('[data-action="callTool"]')[1]?.click()
      await Promise.resolve()
    })
    expect(container.textContent).toContain('摘要=OK-RAW')
  })

  it('surfaces callTool errors without corrupting state and falls back when onCallTool is omitted', async () => {
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-tool-err',
      title: '工具错误处理',
      spec: {
        root: 'btn',
        state: { flag: 'init' },
        elements: {
          btn: {
            type: 'Button',
            props: {
              label: '执行',
              action: 'callTool',
              toolName: 'fail.tool',
              toolArgs: { flag: '{{flag}}' },
            },
          },
        },
      },
    }
    const onCallTool = vi.fn().mockResolvedValueOnce({ error: '权限不足' })
    act(() => {
      root.render(createElement(GenUiCard, { result: res, onCallTool }))
    })
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-action="callTool"]')?.click()
      await Promise.resolve()
    })
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('权限不足')

    const onSubmit = vi.fn()
    act(() => {
      root.render(createElement(GenUiCard, { result: res, threadId: 't-fb', onSubmit }))
    })
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-action="callTool"]')?.click()
      await Promise.resolve()
    })
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]?.[0]?.selections).toMatchObject({
      action: 'callTool',
      toolName: 'fail.tool',
      flag: 'init',
    })
  })

  it('supports streaming progressive rendering with inert guard and syncs late state without spurious onStateChange', () => {
    const onStateChange = vi.fn()
    const onAction = vi.fn()
    const emptyRes: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-stream-1',
      title: '流式卡片',
      spec: { root: 'r', elements: {} },
    }
    act(() => {
      root.render(createElement(GenUiCard, { result: emptyRes, streaming: true, onStateChange, onAction }))
    })
    expect(container.querySelector('[data-testid="gen-ui-streaming-skeleton"]')).not.toBeNull()
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(onStateChange).not.toHaveBeenCalled()

    const partialRes: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-stream-1',
      title: '流式卡片',
      spec: {
        root: 'r',
        state: { qps: 120 },
        computed: { total: 'qps * 2' },
        elements: {
          r: { type: 'Stack', children: ['m1', 'm_missing', 'btn'] },
          m1: { type: 'Metric', props: { label: '吞吐', value: '{{total}}' } },
          btn: { type: 'Button', props: { label: '触发', action: 'openChapter' } },
        },
      },
    }
    act(() => {
      root.render(createElement(GenUiCard, { result: partialRes, streaming: true, onStateChange, onAction }))
    })
    expect(container.textContent).toContain('240')
    expect(container.querySelector('[data-testid="gen-ui-streaming-footer"]')).not.toBeNull()
    const btnDuringStream = container.querySelector<HTMLButtonElement>('[data-testid="gen-ui-button"]')
    expect(btnDuringStream?.disabled).toBe(true)
    act(() => {
      btnDuringStream?.click()
    })
    expect(onAction).not.toHaveBeenCalled()
    expect(onStateChange).not.toHaveBeenCalled()

    // 流式结束解锁交互
    act(() => {
      root.render(createElement(GenUiCard, { result: partialRes, streaming: false, onStateChange, onAction }))
    })
    expect(container.querySelector('[data-testid="gen-ui-streaming-footer"]')).toBeNull()
    const btnReady = container.querySelector<HTMLButtonElement>('[data-testid="gen-ui-button"]')
    expect(btnReady?.disabled).toBe(false)
    act(() => {
      btnReady?.click()
    })
    expect(onAction).toHaveBeenCalledTimes(1)

    // 同 ID 增量 Patch 更新 state 时同步更新，不清空用户后续修改的其他字段
    const patchedRes: PresentGenUi = {
      ...partialRes,
      spec: {
        ...partialRes.spec,
        state: { qps: 200 },
      },
    }
    act(() => {
      root.render(createElement(GenUiCard, { result: patchedRes, streaming: false, onStateChange, onAction }))
    })
    expect(container.textContent).toContain('400')
  })

  it('consumes unified ChatUiProvider cardHostBridge for initial state, hostAction, callTool, and modelContext updates', async () => {
    const onHostAction = vi.fn()
    const onCallTool = vi.fn().mockResolvedValue({ statePatch: { qps: 300 }, message: '桥接已同步' })
    const onUpdateModelContext = vi.fn()
    const getInitialCardState = vi.fn((cardId: string) =>
      cardId === 'g-bridge-1' ? { qps: 120 } : undefined,
    )

    const bridgeRes: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-bridge-1',
      title: '统一桥接卡',
      spec: {
        root: 'r',
        state: { qps: 50 },
        computed: { doubled: 'qps * 2' },
        elements: {
          r: { type: 'Stack', children: ['m1', 'btnAct', 'btnTool'] },
          m1: { type: 'Metric', props: { label: '倍速', value: '{{doubled}}' } },
          btnAct: {
            type: 'Button',
            props: { label: '跳页', action: 'jumpPage', payload: { page: 5 } },
          },
          btnTool: {
            type: 'Button',
            props: { label: '调工具', action: 'callTool', toolName: 'host.sync', toolArgs: { qps: '{{qps}}' } },
          },
        },
      },
    }

    act(() => {
      root.render(
        createElement(ChatUiProvider, {
          value: {
            cardHostBridge: {
              getInitialCardState,
              onHostAction,
              onCallTool,
              onUpdateModelContext,
            },
          },
          children: createElement(GenUiCard, { result: bridgeRes, threadId: 'th-bridge' }),
        }),
      )
    })

    expect(getInitialCardState).toHaveBeenCalledWith('g-bridge-1')
    expect(container.textContent).toContain('240')
    expect(onUpdateModelContext).not.toHaveBeenCalled()

    act(() => {
      container.querySelectorAll<HTMLButtonElement>('[data-testid="gen-ui-button"]')[0]?.click()
    })
    expect(onHostAction).toHaveBeenCalledWith(
      'jumpPage',
      { page: 5 },
      { cardId: 'g-bridge-1', kind: 'gen-ui', title: '统一桥接卡', threadId: 'th-bridge' },
    )

    await act(async () => {
      container.querySelectorAll<HTMLButtonElement>('[data-testid="gen-ui-button"]')[1]?.click()
      await Promise.resolve()
    })
    expect(onCallTool).toHaveBeenCalledWith(
      expect.objectContaining({
        cardId: 'g-bridge-1',
        kind: 'gen-ui',
        toolName: 'host.sync',
        args: { qps: 120 },
        threadId: 'th-bridge',
      }),
    )
    expect(container.textContent).toContain('600')
    expect(onUpdateModelContext).toHaveBeenCalledWith(
      expect.objectContaining({
        cardId: 'g-bridge-1',
        kind: 'gen-ui',
        title: '统一桥接卡',
        state: { qps: 300 },
      }),
    )

    // 回归 #2：非流式期收到 patch_ui 变更 spec.state 时，应使用新 patch 值而不是被旧的 getInitialCardState(120) 覆写
    const getStaleExternal = vi.fn(() => ({ qps: 70 }))
    const initialCard: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-patch-override-1',
      title: '热更新测试',
      spec: {
        root: 'm1',
        state: { qps: 50 },
        elements: { m1: { type: 'Metric', props: { label: 'QPS', value: '{{qps}}' } } },
      },
    }
    act(() => {
      root.render(
        createElement(ChatUiProvider, {
          value: { cardHostBridge: { getInitialCardState: getStaleExternal } },
          children: createElement(GenUiCard, { result: initialCard }),
        }),
      )
    })
    expect(container.textContent).toContain('70')

    const patchedCard: PresentGenUi = {
      ...initialCard,
      spec: { ...initialCard.spec, state: { qps: 90 } },
    }
    act(() => {
      root.render(
        createElement(ChatUiProvider, {
          value: { cardHostBridge: { getInitialCardState: getStaleExternal } },
          children: createElement(GenUiCard, { result: patchedCard, streaming: false }),
        }),
      )
    })
    expect(container.textContent).toContain('90')
  })

  it('renders Markdown formatting, double-escaped newlines, lists, links, and preserves Windows paths / LaTeX in Callout & Text', () => {
    const calloutContent =
      '**结论：作为第一本入门书偏难且偏题，建议换“密码学主教材”。**\\n\\n' +
      '**推荐起步（三选一）：**\\n' +
      '1. ***The Joy of Cryptography*** (Mike Rosulek，免费开源)：最友好的入门书\\n' +
      '2. **Katz & Lindell《现代密码学》 ** (*Introduction to Modern Cryptography*)：标准教材\\n' +
      '3. **Dan Boneh《Cryptography I》** [课程主页](https://example.com/crypto)\\n\\n' +
      '等价到 `Ch.10` 和 ~~旧笔记~~，路径 C:\\notes 与公式 \\nabla f'

    const card: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-md-callout-1',
      title: 'Markdown 兼容测试',
      spec: {
        root: 'stack1',
        state: {},
        elements: {
          stack1: { type: 'Stack', props: { gap: 'sm' }, children: ['c1', 't1'] },
          c1: {
            type: 'Callout',
            props: {
              tone: 'info',
              title: '**系统入门建议**：`Ch.10`',
              content: calloutContent,
            },
          },
          t1: {
            type: 'Text',
            props: {
              content: '- 无序项 **加粗 *斜体***\\n- 第二项 `code`',
            },
          },
        },
      },
    }

    act(() => {
      root.render(createElement(GenUiCard, { result: card }))
    })

    // 字面 `\\n` 应被还原为换行与段落/列表，不应残留在可见文本里
    expect(container.textContent).not.toContain('**\\n')
    expect(container.textContent).not.toContain('入门书\\n')
    expect(container.textContent).not.toContain('**结论')
    expect(container.textContent).not.toContain('***The Joy')
    expect(container.textContent).not.toContain('~~旧笔记~~')

    // Windows 路径与 LaTeX `\nabla` 不得被误判为换行
    expect(container.textContent).toContain('C:\\notes')
    expect(container.textContent).toContain('\\nabla f')

    // 有序列表、无序列表、粗斜体、加粗、斜体、删除线、链接、行内代码均已渲染为对应语义标签
    const olItems = Array.from(container.querySelectorAll('ol > li'))
    expect(olItems).toHaveLength(3)
    const ulItems = Array.from(container.querySelectorAll('ul > li'))
    expect(ulItems).toHaveLength(2)

    expect(Array.from(container.querySelectorAll('strong')).some((el) => el.textContent?.includes('系统入门建议'))).toBe(true)
    expect(Array.from(container.querySelectorAll('strong em, em strong')).some((el) => el.textContent === 'The Joy of Cryptography')).toBe(true)
    expect(Array.from(container.querySelectorAll('em')).some((el) => el.textContent === 'Introduction to Modern Cryptography')).toBe(true)
    expect(Array.from(container.querySelectorAll('em')).some((el) => el.textContent === '斜体')).toBe(true)
    expect(Array.from(container.querySelectorAll('del')).some((el) => el.textContent === '旧笔记')).toBe(true)
    expect(Array.from(container.querySelectorAll('code')).some((el) => el.textContent === 'Ch.10')).toBe(true)
    const link = container.querySelector('a[href="https://example.com/crypto"]') as HTMLAnchorElement | null
    expect(link?.textContent).toBe('课程主页')
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('renders all 9 expanded mainstream SVG chart types cleanly', () => {
    const chartCases: Array<{ type: string; props: Record<string, unknown> }> = [
      { type: 'stackedBar', props: { chartType: 'stackedBar', title: '堆叠柱图', xKey: 'q', data: [{ q: 'Q1', a: 10, b: 20 }, { q: 'Q2', a: 15, b: 25 }], series: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] } },
      { type: 'horizontalBar', props: { chartType: 'horizontalBar', title: '条形排名', xKey: 'name', data: [{ name: '项目甲', score: 92 }, { name: '项目乙', score: 78 }], series: [{ key: 'score', label: '得分' }] } },
      { type: 'radar', props: { chartType: 'radar', title: '能力雷达', xKey: 'dim', max: 100, data: [{ dim: '速度', a: 80 }, { dim: '稳定', a: 90 }, { dim: '成本', a: 70 }], series: [{ key: 'a', label: '方案A' }] } },
      { type: 'scatter', props: { chartType: 'scatter', title: '散点分布', xKey: 'x', yKey: 'y', sizeKey: 's', data: [{ name: 'P1', x: 10, y: 20, s: 5 }, { name: 'P2', x: 30, y: 45, s: 12 }] } },
      { type: 'heatmap', props: { chartType: 'heatmap', title: '热力矩阵', xKey: 'day', data: [{ day: '周一', morning: 12, night: 42 }, { day: '周二', morning: 30, night: 18 }], series: [{ key: 'morning', label: '早' }, { key: 'night', label: '晚' }] } },
      { type: 'funnel', props: { chartType: 'funnel', title: '转化漏斗', xKey: 'stage', data: [{ stage: '访问', n: 1000 }, { stage: '试用', n: 320 }, { stage: '留存', n: 110 }], series: [{ key: 'n', label: '人数' }] } },
      { type: 'gauge', props: { chartType: 'gauge', title: '健康度', value: '{{health}}', min: 0, max: 100, unit: '%', threshold: 85, data: [] } },
      { type: 'waterfall', props: { chartType: 'waterfall', title: '耗时拆解', xKey: 'step', data: [{ step: '基线', ms: 100 }, { step: '缓存', ms: -35 }, { step: '总计', ms: 65, isTotal: true }], series: [{ key: 'ms', label: 'ms' }] } },
      { type: 'treemap', props: { chartType: 'treemap', title: '模块占比', xKey: 'mod', data: [{ mod: '核心', kb: 120 }, { mod: '渲染', kb: 80 }, { mod: '工具', kb: 40 }], series: [{ key: 'kb', label: 'KB' }] } },
    ]
    const elements: Record<string, { type: string; props?: Record<string, unknown>; children?: string[] }> = {
      root: { type: 'Stack', children: chartCases.map((_, idx) => `c${idx}`) },
    }
    chartCases.forEach((c, idx) => {
      elements[`c${idx}`] = { type: 'Chart', props: c.props }
    })
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-charts-all',
      title: '全量图表',
      spec: { root: 'root', state: { health: 91 }, elements },
    }
    act(() => {
      root.render(createElement(GenUiCard, { result: res }))
    })
    for (const c of chartCases) {
      expect(container.querySelector(`[data-chart-type="${c.type}"]`)).not.toBeNull()
    }
    expect(container.textContent).toContain('91%')
    expect(container.textContent).toContain('模块占比')
  })

  it('renders Math, Compare, Matrix, Tree, Segmented, and Quiz with 0ms client reactivity and grading', () => {
    const onStateChange = vi.fn()
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-rich-6',
      title: '学习互动套件',
      spec: {
        root: 'root',
        state: { n: 4, view: 'summary' },
        computed: { sq: 'n * n' },
        elements: {
          root: { type: 'Stack', children: ['seg', 'math', 'cmp', 'mat', 'tree', 'quiz'] },
          seg: {
            type: 'Segmented',
            props: { id: 'view', label: '视角', options: [{ value: 'summary', label: '速览' }, { value: 'deep', label: '深入' }] },
          },
          math: {
            type: 'Math',
            props: { content: 'f({{n}}) = {{sq}}', label: '实时公式', caption: '随参数重算' },
          },
          cmp: {
            type: 'Compare',
            props: {
              leftLabel: '旧方案',
              rightLabel: '新方案',
              items: [{ aspect: '延迟', left: '120ms', right: '18ms', highlight: 'right' }],
            },
          },
          mat: {
            type: 'Matrix',
            props: {
              xAxis: '紧急度',
              yAxis: '重要度',
              quadrants: [
                { title: '立即执行', items: ['修根因'] },
                { title: '计划推进', items: ['架构演进'] },
              ],
            },
          },
          tree: {
            type: 'Tree',
            props: {
              id: 'selectedNode',
              items: [
                {
                  id: 'root-node',
                  label: '核心概念',
                  children: [{ id: 'leaf-1', label: '子节点甲' }],
                },
              ],
            },
          },
          quiz: {
            type: 'Quiz',
            props: {
              id: 'quizResult',
              title: '随堂小测',
              questions: [
                {
                  id: 'q1',
                  prompt: '2 的平方是？',
                  options: [{ value: '3', label: '3' }, { value: '4', label: '4' }],
                  answer: '4',
                  explanation: '2 × 2 = 4',
                },
                {
                  id: 'q2',
                  type: 'cloze',
                  prompt: 'HTTP 成功状态码是？',
                  answer: '200',
                  explanation: '200 OK',
                },
              ],
            },
          },
        },
      },
    }

    act(() => {
      root.render(createElement(GenUiCard, { result: res, onStateChange }))
    })

    // Math rendered with KaTeX + interpolated value
    const mathEl = container.querySelector('[data-testid="gen-ui-math"]')
    expect(mathEl?.querySelector('.katex')).not.toBeNull()
    expect(mathEl?.textContent).toContain('16')
    // Compare & Matrix rendered
    expect(container.querySelector('[data-testid="gen-ui-compare"]')?.textContent).toContain('18ms')
    expect(container.querySelector('[data-testid="gen-ui-matrix"]')?.textContent).toContain('立即执行')

    // Segmented switches state
    const segButtons = container.querySelectorAll<HTMLButtonElement>('[data-testid="gen-ui-segmented"] [role="radio"]')
    expect(segButtons).toHaveLength(2)
    act(() => {
      segButtons[1]?.click()
    })
    expect(onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ view: 'deep' }),
      expect.anything(),
    )

    // Tree node click updates state
    const leafBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-testid="gen-ui-tree"] button')).find(
      (b) => b.textContent?.includes('子节点甲'),
    )
    expect(leafBtn).toBeDefined()
    act(() => {
      leafBtn?.click()
    })
    expect(onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ selectedNode: 'leaf-1' }),
      expect.anything(),
    )

    // Quiz instant grading (1 choice + 1 cloze)
    const quizEl = container.querySelector('[data-testid="gen-ui-quiz"]')!
    const opt4 = Array.from(quizEl.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent === '4')
    const clozeInput = quizEl.querySelector<HTMLInputElement>('input[type="text"]')!
    act(() => {
      opt4?.click()
    })
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
      setter?.call(clozeInput, '200')
      clozeInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const checkBtn = Array.from(quizEl.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes('检查答案'))
    act(() => {
      checkBtn?.click()
    })
    expect(container.querySelector('[data-testid="gen-ui-quiz-score"]')?.textContent).toContain('2 / 2')
    expect(quizEl.textContent).toContain('2 × 2 = 4')
  })

  it('merges host genUiCatalog from ChatUiProvider into GenUiCard automatically', () => {
    const HostBadge = ({ props }: { props: Record<string, unknown> }) =>
      createElement('div', { 'data-testid': 'host-custom-comp' }, `HOST:${String(props.excerpt ?? '')}`)
    const res: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-host-cat',
      title: '宿主扩展卡',
      spec: {
        root: 'r',
        elements: { r: { type: 'Evidence', props: { excerpt: '关键摘录' } } },
      },
    }
    act(() => {
      root.render(
        createElement(ChatUiProvider, {
          value: { genUiCatalog: { Evidence: HostBadge } },
          children: createElement(GenUiCard, { result: res }),
        }),
      )
    })
    expect(container.querySelector('[data-testid="host-custom-comp"]')?.textContent).toBe('HOST:关键摘录')
  })

  it('synchronizes state across sibling GenUiCards sharing the same sharedScope at 0ms', () => {
    const controllerCard: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-scope-ctrl',
      title: '视角切换',
      spec: {
        sharedScope: 'view-mode',
        root: 'r',
        state: { mode: 'overview' },
        elements: {
          r: {
            type: 'Segmented',
            props: {
              id: 'mode',
              options: [
                { value: 'overview', label: '概览' },
                { value: 'deep', label: '源码深潜' },
              ],
            },
          },
        },
      },
    }
    const followerCard: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-scope-view',
      title: '联动视图',
      spec: {
        sharedScope: 'view-mode',
        root: 'r',
        elements: {
          r: { type: 'Stack', children: ['t1', 't2'] },
          t1: { type: 'Text', props: { content: '当前视角：{{mode}}' } },
          t2: { type: 'Text', props: { content: '仅源码视角可见' }, visibleWhen: "mode == 'deep'" },
        },
      },
    }
    const isolatedCard: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'g-scope-other',
      title: '独立视图',
      spec: {
        sharedScope: 'other',
        root: 'r',
        state: { mode: 'isolated' },
        elements: {
          r: { type: 'Text', props: { content: '隔离视角：{{mode}}' } },
        },
      },
    }

    act(() => {
      root.render(
        createElement(
          MessageGenUiScopeProvider,
          null,
          createElement(GenUiCard, { result: controllerCard }),
          createElement(GenUiCard, { result: followerCard }),
          createElement(GenUiCard, { result: isolatedCard }),
        ),
      )
    })

    expect(container.textContent).toContain('当前视角：overview')
    expect(container.textContent).not.toContain('仅源码视角可见')
    expect(container.textContent).toContain('隔离视角：isolated')

    const deepBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('源码深潜'),
    )
    expect(deepBtn).toBeDefined()
    act(() => {
      deepBtn?.click()
    })

    expect(container.textContent).toContain('当前视角：deep')
    expect(container.textContent).toContain('仅源码视角可见')
    expect(container.textContent).toContain('隔离视角：isolated')
  })
})

describe('buildGenUiSubmitPayload', () => {
  it('formats empty state cleanly', () => {
    const out = buildGenUiSubmitPayload({ id: 'g1', title: '确认框' }, 't1', {})
    expect(out.displayText).toContain('已点击确认')
    expect(out.promptText).toContain('- action: confirm')
  })
})
