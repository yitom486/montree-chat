// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatUiProvider } from '../chat/chat-ui-context.js'
import { InlineGenUiCard } from './gen-ui-inline-card.js'
import type { GenUiComponentProps } from './gen-ui-types.js'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

function CustomBadgeComp({ props }: GenUiComponentProps) {
  return createElement('span', { 'data-testid': 'custom-inline-comp' }, `HOST:${String(props.text ?? '')}`)
}

describe('InlineGenUiCard', () => {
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

  it('progresses from skeleton to streaming partial elements to interactive card and forwards context handlers', async () => {
    const onGenUiStateChange = vi.fn()
    const onGenUiAction = vi.fn()
    const onGenUiCallTool = vi.fn().mockResolvedValue({ statePatch: { qps: 250 }, message: '同步完成' })

    const wrap = (raw: string, closed: boolean, streaming: boolean) =>
      createElement(ChatUiProvider, {
        value: {
          genUiCatalog: { CustomTag: CustomBadgeComp },
          getGenUiInitialState: () => ({ qps: 150 }),
          onGenUiStateChange,
          onGenUiAction,
          onGenUiCallTool,
        },
        children: createElement(InlineGenUiCard, {
          cardId: 'inline-card-1',
          raw,
          closed,
          streaming,
          threadId: 'th-inline',
        }),
      })

    // 1. 刚开围栏 -> 骨架占位
    act(() => {
      root.render(wrap('{"meta":{"title":"在线推演"}}\n{"state":{"qps":100', false, true))
    })
    expect(container.querySelector('[data-testid="gen-ui-inline-skeleton"]')).not.toBeNull()
    expect(container.textContent).toContain('在线推演')

    // 2. 流式行陆续到达 -> 就地长出已到达元素与宿主扩展组件，处于流式锁定态
    const partialRaw = [
      '{"meta":{"title":"在线推演"}}',
      '{"state":{"qps":100},"computed":{"cost":"qps * 10"}}',
      '{"id":"root","type":"Stack","children":["kpi","custom","btnTool","btnAct"]}',
      '{"id":"kpi","type":"Metric","props":{"label":"费用","value":"{{cost}}"}}',
      '{"id":"custom","type":"CustomTag","props":{"text":"ctx"}}',
      '',
    ].join('\n')
    act(() => {
      root.render(wrap(partialRaw, false, true))
    })
    expect(container.querySelector('[data-testid="gen-ui-card"]')).not.toBeNull()
    // 继承初始持久化态 150 -> cost = 1500
    expect(container.textContent).toContain('1500')
    expect(container.querySelector('[data-testid="custom-inline-comp"]')?.textContent).toBe('HOST:ctx')
    expect(container.querySelector('[data-testid="gen-ui-streaming-footer"]')).not.toBeNull()

    // 3. 围栏闭合 -> 解锁按钮并透传 callTool / action / stateChange
    const closedRaw =
      partialRaw +
      [
        '{"id":"btnTool","type":"Button","props":{"label":"调工具","action":"callTool","toolName":"sync.cost","toolArgs":{"qps":"{{qps}}"}}}',
        '{"id":"btnAct","type":"Button","props":{"label":"跳页","action":"jump","payload":{"page":3}}}',
      ].join('\n')

    act(() => {
      root.render(wrap(closedRaw, true, false))
    })
    expect(container.querySelector('[data-testid="gen-ui-streaming-footer"]')).toBeNull()

    await act(async () => {
      container.querySelectorAll<HTMLButtonElement>('[data-testid="gen-ui-button"]')[0]?.click()
      await Promise.resolve()
    })
    expect(onGenUiCallTool).toHaveBeenCalledWith(
      expect.objectContaining({
        toolName: 'sync.cost',
        args: { qps: 150 },
        threadId: 'th-inline',
      }),
    )
    expect(container.textContent).toContain('2500')
    expect(onGenUiStateChange).toHaveBeenCalledWith(
      'inline-card-1',
      expect.objectContaining({ qps: 250 }),
      expect.objectContaining({ cost: 2500 }),
    )

    act(() => {
      container.querySelectorAll<HTMLButtonElement>('[data-testid="gen-ui-button"]')[1]?.click()
    })
    expect(onGenUiAction).toHaveBeenCalledWith(
      'jump',
      { page: 3 },
      { cardId: 'inline-card-1', title: '在线推演' },
    )
  })

  it('renders graceful fallback error when closed payload has no valid spec', () => {
    act(() => {
      root.render(
        createElement(InlineGenUiCard, {
          cardId: 'bad-1',
          raw: 'invalid-payload',
          closed: true,
          streaming: false,
        }),
      )
    })
    expect(container.querySelector('[data-testid="gen-ui-inline-error"]')).not.toBeNull()
  })

  it('truncates mid-line unfinished stream chunks until newline and applies inline gen-ui patches', () => {
    const line1 = '{"id":"root","type":"Metric","props":{"label":"指标","value":"{{qps}}"}}\n'
    const baseStateLine = '{"state":{"qps":10}}\n'
    const unfinishedLine2 = '{"id":"extra","type":"Text","props":{"conte'
    act(() => {
      root.render(
        createElement(InlineGenUiCard, {
          cardId: 'inline-card-2',
          raw: baseStateLine + line1 + unfinishedLine2,
          closed: false,
          streaming: true,
        }),
      )
    })
    expect(container.textContent).toContain('10')
    expect(container.querySelector('[data-testid="gen-ui-card"]')).not.toBeNull()

    // 传入针对内联卡的增量 patch -> 热更新标题与数值
    act(() => {
      root.render(
        createElement(InlineGenUiCard, {
          cardId: 'inline-card-2',
          raw: baseStateLine + line1,
          closed: true,
          streaming: false,
          patches: [
            {
              schemaVersion: 1,
              kind: 'gen-ui-patch',
              targetId: 'inline-card-2',
              patch: { title: 'Patch 后内联卡', state: { qps: 88 } },
            },
          ],
        }),
      )
    })
    expect(container.textContent).toContain('Patch 后内联卡')
    expect(container.textContent).toContain('88')
  })

  it('hides renderHeaderActions while actively streaming and shows them once closed', () => {
    const raw = [
      '{"meta":{"title":"流式操作卡","root":"r"}}',
      '{"state":{"count":5}}',
      '{"id":"r","type":"Text","props":{"content":"内容"}}',
      '',
    ].join('\n')
    const renderHeaderActions = vi.fn(({ result, state }: { result: { title: string }; state: Record<string, unknown> }) =>
      createElement('button', { 'data-testid': 'inline-header-action', type: 'button' }, `${result.title}:${String(state.count)}`),
    )

    act(() => {
      root.render(
        createElement(InlineGenUiCard, {
          cardId: 'inline-card-3',
          raw,
          closed: false,
          streaming: true,
          renderHeaderActions: renderHeaderActions as never,
        }),
      )
    })
    expect(container.querySelector('[data-testid="inline-header-action"]')).toBeNull()
    expect(renderHeaderActions).not.toHaveBeenCalled()

    act(() => {
      root.render(
        createElement(InlineGenUiCard, {
          cardId: 'inline-card-3',
          raw,
          closed: true,
          streaming: false,
          renderHeaderActions: renderHeaderActions as never,
        }),
      )
    })
    const actionBtn = container.querySelector('[data-testid="inline-header-action"]')
    expect(actionBtn).not.toBeNull()
    expect(actionBtn?.textContent).toBe('流式操作卡:5')
    expect(renderHeaderActions).toHaveBeenCalledWith(
      expect.objectContaining({
        result: expect.objectContaining({ id: 'inline-card-3', title: '流式操作卡' }),
        state: { count: 5 },
        resolvedState: { count: 5 },
      }),
    )
  })

  it('defaults inline cards to minimal chrome and supports ActionChips in both state-switch and follow-up prompt modes', async () => {
    const onSubmit = vi.fn()
    const raw = [
      '{"meta":{"title":"快速视角"}}',
      '{"state":{"mode":"intuition"}}',
      '{"type":"ActionChips","props":{"label":"视角","stateKey":"mode","items":[{"label":"直觉","value":"intuition"},{"label":"公式","value":"math"}]}}',
      '{"type":"Text","props":{"content":"当前模式：{{mode}}"}}',
      '{"type":"ActionChips","props":{"items":[{"label":"举个生活中的例子"}]}}',
    ].join('\n')

    act(() => {
      root.render(
        createElement(InlineGenUiCard, {
          cardId: 'inline-chips-1',
          raw,
          closed: true,
          streaming: false,
          threadId: 'th-chips',
          onSubmit,
        }),
      )
    })

    const card = container.querySelector('[data-testid="gen-ui-card"]')
    expect(card?.getAttribute('data-gen-ui-chrome')).toBe('minimal')
    expect(container.textContent).toContain('当前模式：intuition')

    const chips = container.querySelectorAll<HTMLButtonElement>('[data-testid="gen-ui-action-chip"]')
    expect(chips).toHaveLength(3)

    // 1. stateKey 模式：0ms 切换本地状态，不触发 submit
    act(() => {
      chips[1]?.click()
    })
    expect(container.textContent).toContain('当前模式：math')
    expect(chips[1]?.getAttribute('aria-pressed')).toBe('true')
    expect(onSubmit).not.toHaveBeenCalled()

    // 2. 追问胶囊模式（无其他表单态时应以自然语句呈现）
    const barePromptRaw = '{"type":"ActionChips","props":{"items":[{"label":"举个生活中的例子"}]}}'
    act(() => {
      root.render(
        createElement(InlineGenUiCard, {
          cardId: 'inline-chips-2',
          raw: barePromptRaw,
          closed: true,
          streaming: false,
          threadId: 'th-chips',
          onSubmit,
        }),
      )
    })
    const followUpChip = container.querySelector<HTMLButtonElement>('[data-testid="gen-ui-action-chip"]')
    await act(async () => {
      followUpChip?.click()
      await Promise.resolve()
    })
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        displayText: '举个生活中的例子',
        promptText: '举个生活中的例子',
      }),
    )
  })
})
