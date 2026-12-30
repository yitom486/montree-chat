// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { PresentGenUi } from '@yitom/genui-core'
import { GenUiCard } from './gen-ui-card.js'
import { sanitizeInlineSvg } from './gen-ui-svg-sanitize.js'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

describe('sanitizeInlineSvg', () => {
  it('preserves safe vector elements, normalizes viewBox/width, scopes local #id refs, and injects CSS var fallbacks', () => {
    const raw = `
      <svg width='320' height='120'>
        <defs>
          <linearGradient id='g1' x1='0%' y1='0%' x2='100%' y2='0%'>
            <stop offset='0%' stop-color='var(--chart-1)'/>
            <stop offset='100%' stop-color='var(--primary)'/>
          </linearGradient>
          <marker id='arrow' markerWidth='8' markerHeight='8' refX='6' refY='4' orient='auto'>
            <path d='M0,0 L8,4 L0,8 Z' fill='var(--muted-fg)'/>
          </marker>
        </defs>
        <rect x='10' y='20' width='120' height='60' rx='8' fill='url(#g1)' stroke='var(--border)'/>
        <line x1='130' y1='50' x2='240' y2='50' stroke='var(--fg)' stroke-width='2' marker-end='url(#arrow)'/>
        <text x='70' y='55' text-anchor='middle' fill='var(--primary-fg)'>核心节点</text>
      </svg>
    `
    const res = sanitizeInlineSvg(raw, { idPrefix: 'card1' })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.svg).toContain('viewBox="0 0 320 120"')
    expect(res.svg).toContain('width="100%"')
    expect(res.svg).toContain('<linearGradient id="card1-g1"')
    expect(res.svg).toContain('fill="url(#card1-g1)"')
    expect(res.svg).toContain('marker-end="url(#card1-arrow)"')
    expect(res.svg).toContain('stop-color="var(--chart-1, #2563eb)"')
    expect(res.svg).toContain('stroke="var(--foreground, currentColor)"')
    expect(res.svg).toContain('fill="var(--muted-foreground, #71717a)"')
    expect(res.svg).toContain('>核心节点</text>')
  })

  it('strips script, foreignObject, image, use, style, animate, event handlers, and external/javascript URLs', () => {
    const hostile = `
      <svg viewBox="0 0 200 100" onload="alert(1)">
        <script>alert('xss')</script>
        <style>rect { fill: url(https://evil.example/a); }</style>
        <foreignObject width="100" height="50"><div>injected html</div></foreignObject>
        <image href="https://evil.example/track.png" width="20" height="20"/>
        <use href="https://evil.example/sprite.svg#x"/>
        <a href="javascript:alert(2)"><rect width="10" height="10"/></a>
        <rect x="4" y="4" width="80" height="40" onclick="alert(3)" fill="url(https://evil.example/g)" stroke="var(--evil-token)"/>
        <rect x="100" y="4" width="80" height="40" fill="var(--chart-2)">
          <animate attributeName="x" from="0" to="100" dur="1s"/>
        </rect>
      </svg>
    `
    const res = sanitizeInlineSvg(hostile)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.svg).not.toContain('<script')
    expect(res.svg).not.toContain('alert(')
    expect(res.svg).not.toContain('foreignObject')
    expect(res.svg).not.toContain('injected html')
    expect(res.svg).not.toContain('<image')
    expect(res.svg).not.toContain('<use')
    expect(res.svg).not.toContain('<style')
    expect(res.svg).not.toContain('<animate')
    expect(res.svg).not.toContain('onload')
    expect(res.svg).not.toContain('onclick')
    expect(res.svg).not.toContain('evil.example')
    expect(res.svg).not.toContain('javascript:')
    expect(res.svg).not.toContain('--evil-token')
    expect(res.svg).toContain('fill="var(--chart-2, #10b981)"')
  })

  it('rejects empty, non-svg, DOCTYPE/ENTITY, and malformed XML inputs cleanly', () => {
    expect(sanitizeInlineSvg('').ok).toBe(false)
    expect(sanitizeInlineSvg('<div>not svg</div>').ok).toBe(false)
    expect(sanitizeInlineSvg('<!DOCTYPE svg [<!ENTITY x "boom">]><svg/>').ok).toBe(false)
    expect(sanitizeInlineSvg('<svg><rect></svg>').ok).toBe(false)
  })
})

describe('SvgVisual, Checklist progress, Card editorial & Stepper self-framed rendering', () => {
  const mounted: Array<{ container: HTMLDivElement; root: Root }> = []

  afterEach(() => {
    for (const h of mounted.splice(0)) {
      act(() => {
        h.root.unmount()
      })
      h.container.remove()
    }
  })

  function mountCard(result: PresentGenUi) {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    mounted.push({ container, root })
    act(() => {
      root.render(createElement(GenUiCard, { result }))
    })
    return { container, root }
  }

  it('renders SvgVisual with 0ms Slider {{expr}} interpolation, XML escaping, and XSS blocking', () => {
    const result: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'svg-live-1',
      title: '矢量联动',
      chrome: 'minimal',
      spec: {
        root: 'root',
        state: { pct: 40, label: 'A & <script>B' },
        computed: { barW: 'pct * 2' },
        elements: {
          root: { type: 'Stack', children: ['sl', 'vis'] },
          sl: { type: 'Slider', props: { id: 'pct', label: '比例', min: 10, max: 100 } },
          vis: {
            type: 'SvgVisual',
            props: {
              title: '实时宽度 {{barW}}',
              caption: '说明文字',
              maxHeight: 200,
              svg: "<svg viewBox='0 0 240 60' onload='alert(1)'><script>alert(2)</script><rect x='10' y='10' width='{{barW}}' height='30' fill='var(--chart-1)'/><text x='16' y='30'>{{label}}</text></svg>",
            },
          },
        },
      },
    }

    const { container } = mountCard(result)
    const canvas = container.querySelector('[data-testid="gen-ui-svg-canvas"]')
    expect(canvas?.innerHTML).toContain('width="80"')
    expect(canvas?.innerHTML).not.toContain('<script')
    expect(canvas?.innerHTML).not.toContain('onload')
    // 动态文本里的 <script> 已被转义为文本节点，而非真实 DOM <script>
    expect(canvas?.querySelector('script')).toBeNull()
    expect(canvas?.querySelector('text')?.textContent).toBe('A & <script>B')

    // 拖动滑块 0ms 更新 SVG 属性
    const input = container.querySelector('input[type="range"]') as HTMLInputElement
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, '75')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(container.querySelector('[data-testid="gen-ui-svg-canvas"]')?.innerHTML).toContain('width="150"')
  })

  it('shows built-in Checklist progress bar for 3+ items, Card editorial metadata, and avoids double borders on Stepper/Accordion/SvgVisual', () => {
    const checklistCard: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'chk-1',
      title: '清单',
      chrome: 'minimal',
      spec: {
        root: 'root',
        state: { todo: ['a'] },
        elements: {
          root: { type: 'Stack', children: ['c', 'ed'] },
          c: {
            type: 'Checklist',
            props: {
              id: 'todo',
              items: [
                { id: 'a', label: '步骤一' },
                { id: 'b', label: '步骤二' },
                { id: 'c', label: '步骤三' },
              ],
            },
          },
          ed: {
            type: 'Card',
            props: {
              eyebrow: '01 · 核心概念',
              title: '编辑风卡片',
              description: '轻量摘要',
              tags: ['零依赖', '高密度'],
              detail: '点击后展开的补充原理说明',
              tone: 'primary',
            },
          },
        },
      },
    }
    const { container } = mountCard(checklistCard)
    const bar = container.querySelector('[data-testid="gen-ui-checklist-progress"]')
    expect(bar).not.toBeNull()
    expect(bar?.getAttribute('aria-valuenow')).toBe('1')
    expect(bar?.getAttribute('aria-valuemax')).toBe('3')
    expect(container.textContent).toContain('1 / 3')
    expect(container.textContent).toContain('01 · 核心概念')
    expect(container.textContent).toContain('零依赖')
    // Card detail 默认折叠，点击后零样板展开
    expect(container.querySelector('[data-testid="gen-ui-card-detail"]')).toBeNull()
    const detailBtn = container.querySelector('[data-testid="gen-ui-card-detail-toggle"]') as HTMLButtonElement
    act(() => {
      detailBtn.click()
    })
    expect(container.querySelector('[data-testid="gen-ui-card-detail"]')?.textContent).toContain('补充原理说明')

    const selfFramedStepper: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'step-self',
      title: '步骤卡',
      chrome: 'minimal',
      spec: {
        root: 's',
        elements: {
          s: {
            type: 'Stepper',
            props: {
              steps: [
                { id: '1', title: '一', description: '内容一' },
                { id: '2', title: '二', description: '内容二' },
              ],
            },
          },
        },
      },
    }
    const { container: stepContainer } = mountCard(selfFramedStepper)
    const rootCard = stepContainer.querySelector('[data-testid="gen-ui-card"]')
    // SELF_FRAMED_GEN_UI_TYPES 命中时外层不套圆角边框底色
    expect(rootCard?.className).not.toContain('rounded-xl border')
  })

  it('omits outer minimal border for Grid when all direct children are self-framed, and keeps it for unframed children or card chrome', () => {
    const framedGrid: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'grid-framed',
      title: '概念宫格',
      chrome: 'minimal',
      spec: {
        root: 'g',
        elements: {
          g: { type: 'Grid', props: { columns: 2 }, children: ['c1', 'm1'] },
          c1: { type: 'Card', props: { eyebrow: '01', title: '概念卡', description: '说明' } },
          m1: { type: 'Metric', props: { label: '吞吐', value: '99.9%' } },
        },
      },
    }
    const { container: framedContainer } = mountCard(framedGrid)
    const framedRoot = framedContainer.querySelector('[data-testid="gen-ui-card"]')
    expect(framedRoot?.getAttribute('data-gen-ui-chrome')).toBe('minimal')
    expect(framedRoot?.className).not.toContain('rounded-xl border')
    expect(framedContainer.querySelector('[data-testid="gen-ui-card-block"]')).not.toBeNull()
    expect(framedContainer.querySelector('[data-testid="gen-ui-metric"]')).not.toBeNull()

    const mixedGrid: PresentGenUi = {
      schemaVersion: 1,
      kind: 'gen-ui',
      id: 'grid-mixed',
      title: '混合宫格',
      chrome: 'minimal',
      spec: {
        root: 'g',
        elements: {
          g: { type: 'Grid', props: { columns: 2 }, children: ['c1', 't1'] },
          c1: { type: 'Card', props: { title: '概念卡' } },
          t1: { type: 'Text', props: { content: '无外框纯文本' } },
        },
      },
    }
    const { container: mixedContainer } = mountCard(mixedGrid)
    const mixedRoot = mixedContainer.querySelector('[data-testid="gen-ui-card"]')
    expect(mixedRoot?.className).toContain('rounded-xl border')

    const explicitCardGrid: PresentGenUi = {
      ...framedGrid,
      id: 'grid-explicit-card',
      chrome: 'card',
    }
    const { container: cardContainer } = mountCard(explicitCardGrid)
    const explicitRoot = cardContainer.querySelector('[data-testid="gen-ui-card"]')
    expect(explicitRoot?.getAttribute('data-gen-ui-chrome')).toBe('card')
    expect(explicitRoot?.className).toContain('rounded-xl border')
  })
})
