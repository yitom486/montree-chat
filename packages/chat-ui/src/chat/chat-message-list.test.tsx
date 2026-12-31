// @vitest-environment happy-dom
// `ChatMessageList` 行为测试（C6）：窗口边界、快照线程绑定、卸载清理、
// 根 DOM 透传、空态/孤立审批/回到底部。只从 barrel 取组件，消息用 `chat-core` 真结构。
import { act, createElement, createRef, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatMessageList, ChatUiProvider, InlineGenUiCard, type ChatMessageListHandle, type ChatScrollSnapshot } from '@yitom/chat-ui'
import type { ChatMessage } from '@yitom/chat-core'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@streamdown/mermaid', () => ({ createMermaidPlugin: () => ({
  name: 'mermaid', type: 'diagram', language: 'mermaid',
  getMermaid: () => ({ initialize() {}, render: async () => ({ svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>A to B</text></svg>' }) }),
}) }))

function makeMessages(count: number, prefix = 'm'): ChatMessage[] {
  return Array.from({ length: count }, (_, i) => {
    const n = String(i + 1).padStart(2, '0')
    return {
      id: `${prefix}${n}`,
      role: i % 2 === 0 ? 'user' : 'agent',
      text: `正文${prefix}${n}`,
      createdAt: 1000 + i,
    }
  }) as ChatMessage[]
}

describe('ChatMessageList 通用列表', () => {
  let container: HTMLDivElement
  let root: Root
  let skipUnmount = false

  beforeEach(() => {
    skipUnmount = false
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    if (!skipUnmount) {
      act(() => {
        root.unmount()
      })
    }
    container.remove()
  })

  async function renderList(props: {
    messages?: ChatMessage[]
    threadId?: string
    prompting?: boolean
    initialScroll?: ChatScrollSnapshot | null
    onScrollSnapshot?: (threadId: string, snapshot: ChatScrollSnapshot) => void
    emptyState?: React.ReactNode
    pendingPermission?: { requestId: number; toolCallId?: string; summary: string; options: [] } | null
    listRef?: React.RefObject<ChatMessageListHandle | null>
    renderMessageFooter?: (message: ChatMessage) => React.ReactNode
    renderAssistantBody?: React.ComponentProps<typeof ChatMessageList>['renderAssistantBody']
    getCopyText?: React.ComponentProps<typeof ChatMessageList>['getCopyText']
    renderMarkdown?: React.ComponentProps<typeof ChatMessageList>['renderMarkdown']
    transformMarkdownChildren?: React.ComponentProps<typeof ChatMessageList>['transformMarkdownChildren']
    renderBusinessResult?: React.ComponentProps<typeof ChatMessageList>['renderBusinessResult']
  } = {}) {
    await act(async () => {
      root.render(
        createElement(ChatMessageList, {
          messages: props.messages ?? makeMessages(12),
          threadId: props.threadId ?? 't1',
          prompting: props.prompting,
          initialScroll: props.initialScroll,
          onScrollSnapshot: props.onScrollSnapshot,
          emptyState: props.emptyState,
          pendingPermission: props.pendingPermission ?? null,
          ref: props.listRef,
          renderMessageFooter: props.renderMessageFooter,
          renderAssistantBody: props.renderAssistantBody,
          getCopyText: props.getCopyText,
          renderMarkdown: props.renderMarkdown,
          transformMarkdownChildren: props.transformMarkdownChildren,
          renderBusinessResult: props.renderBusinessResult,
        }),
      )
    })
  }

  function viewport(): HTMLElement {
    const el = container.querySelector('[data-testid="chat-viewport"]')
    if (!(el instanceof HTMLElement)) throw new Error('viewport 缺失')
    return el
  }

  function loadMoreButton(): HTMLElement | null {
    return container.querySelector('[data-testid="chat-load-more"]')
  }

  it('12 条初次只看末 5 条，按钮显示剩余 7 条', async () => {
    await renderList()
    const text = container.textContent ?? ''
    expect(text).toContain('正文m12')
    expect(text).toContain('正文m08')
    expect(text).not.toContain('正文m07')
    expect(loadMoreButton()?.textContent).toContain('还剩 7 条')
  })

  it('点加载更早补 5 条，再点全量后按钮消失', async () => {
    await renderList()
    const click = async () => {
      await act(async () => {
        loadMoreButton()!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
    }
    await click()
    let text = container.textContent ?? ''
    expect(text).toContain('正文m03')
    expect(text).not.toContain('正文m02')
    expect(loadMoreButton()?.textContent).toContain('还剩 2 条')
    await click()
    text = container.textContent ?? ''
    expect(text).toContain('正文m01')
    expect(loadMoreButton()).toBeNull()
  })

  it('接近顶部时仅向上滚动补页，同一帧的连续上翻只加载一次', async () => {
    await renderList()
    const el = viewport()
    Object.defineProperties(el, {
      scrollHeight: { value: 2000, configurable: true },
      clientHeight: { value: 500, configurable: true },
    })
    const move = (...positions: number[]) => act(async () => {
      for (const top of positions) {
        el.scrollTop = top
        el.dispatchEvent(new Event('scroll'))
      }
      await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()))
    })
    await move(120, 180)
    expect(loadMoreButton()?.textContent).toContain('还剩 7 条')
    await move(160, 140, 100)
    expect(loadMoreButton()?.textContent).toContain('还剩 2 条')
    await move(130)
    expect(loadMoreButton()?.textContent).toContain('还剩 2 条')
    await move(80)
    expect(loadMoreButton()).toBeNull()
  })

  it('离底快照恢复冻结窗口：滚动事件后起点固定', async () => {
    await renderList({
      initialScroll: { scrollTop: 123, pinned: false, windowStart: 2, windowCount: 10 },
    })
    // happy-dom 无排版：手动给几何量并派发滚动，让 checkNearBottom 判定离底
    const el = viewport()
    Object.defineProperty(el, 'scrollHeight', { value: 3000, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 500, configurable: true })
    el.scrollTop = 123
    await act(async () => {
      el.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    const text = container.textContent ?? ''
    expect(text).toContain('正文m03')
    expect(text).toContain('正文m12')
    expect(text).not.toContain('正文m02')
    expect(loadMoreButton()?.textContent).toContain('还剩 2 条')
  })

  it('滚动快照携带绑定线程 id，卸载后不再通知', async () => {
    const seen: Array<[string, ChatScrollSnapshot]> = []
    await renderList({ onScrollSnapshot: (id, snap) => { seen.push([id, snap]) } })
    const el = viewport()
    Object.defineProperty(el, 'scrollHeight', { value: 3000, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 500, configurable: true })
    await act(async () => {
      el.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every(([id]) => id === 't1')).toBe(true)
    const count = seen.length
    await act(async () => {
      root.unmount()
    })
    skipUnmount = true
    // 监听已清理： detached 节点与 window 再派发滚动不再通知
    el.dispatchEvent(new Event('scroll', { bubbles: true }))
    window.dispatchEvent(new Event('scroll'))
    expect(seen).toHaveLength(count)
  })

  it('StrictMode 挂载卸载干净：无残留滚动通知', async () => {
    const seen: Array<[string, ChatScrollSnapshot]> = []
    await act(async () => {
      root.render(
        createElement(StrictMode, null,
          createElement(ChatMessageList, {
            messages: makeMessages(3),
            threadId: 'strict',
            onScrollSnapshot: (id, snap) => { seen.push([id, snap]) },
          }),
        ),
      )
    })
    await act(async () => {
      root.unmount()
    })
    skipUnmount = true
    container.dispatchEvent(new Event('scroll', { bubbles: true }))
    window.dispatchEvent(new Event('scroll'))
    expect(seen).toHaveLength(0)
  })

  it('根 DOM 透传：asChild 外壳注入的 onContextMenu 落在根 div', async () => {
    const onContextMenu = vi.fn()
    await act(async () => {
      root.render(
        createElement(ChatMessageList, {
          messages: makeMessages(2),
          threadId: 't1',
          onContextMenu,
        }),
      )
    })
    const rootDiv = container.querySelector('[data-acp-probe="message-list"]')?.parentElement
    expect(rootDiv?.className).toContain('flex-1')
    await act(async () => {
      rootDiv!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    })
    expect(onContextMenu).toHaveBeenCalledTimes(1)
  })

  it('空态渲染宿主传入的 emptyState', async () => {
    await renderList({ messages: [], emptyState: createElement('p', null, '开始与 Tester 对话') })
    expect(container.textContent).toContain('开始与 Tester 对话')
    expect(loadMoreButton()).toBeNull()
  })

  it('孤立审批只出现一次，不重复', async () => {
    await renderList({
      messages: makeMessages(2),
      pendingPermission: { requestId: 7, toolCallId: 'ghost-tool', summary: '需要批准', options: [] },
    })
    expect(container.querySelectorAll('[data-testid="agent-permission-card"]')).toHaveLength(1)
  })

  it('流式追加不抢冻结窗口，回到底部句柄恢复跟随', async () => {
    const listRef = createRef<ChatMessageListHandle>()
    const frozen: ChatScrollSnapshot = { scrollTop: 123, pinned: false, windowStart: 2, windowCount: 10 }
    const renderGrown = async (msgs: ChatMessage[]) => {
      await act(async () => {
        root.render(
          createElement(ChatMessageList, {
            messages: msgs,
            threadId: 't1',
            initialScroll: frozen,
            ref: listRef,
          }),
        )
      })
    }
    await renderGrown(makeMessages(12))
    // happy-dom 无排版：手动给几何量并派发滚动，进入离底冻结 [m03..m12]
    const el = viewport()
    Object.defineProperty(el, 'scrollHeight', { value: 3000, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 500, configurable: true })
    el.scrollTop = 123
    await act(async () => {
      el.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    // 明确上滑意图后新提问到达：冻结窗口不移位，新消息被截住
    await act(async () => {
      viewport().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100 }))
    })
    await renderGrown([...makeMessages(12), { id: 'm13', role: 'agent', text: '流式回答m13', streaming: true, createdAt: 2000 } as ChatMessage])
    expect(container.textContent).not.toContain('流式回答m13')
    // 经句柄回到底部：窗口恢复底锚，新消息可见
    await act(async () => {
      listRef.current?.scrollToBottom()
    })
    expect(container.textContent).toContain('流式回答m13')
    const btn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('回到底部'))
    expect(btn).toBeDefined()
  })
  it('首次恢复直接显示保存窗口，不等待 scroll 事件', async () => {
    await renderList({ initialScroll: { scrollTop: 500, pinned: false, windowStart: 2, windowCount: 5 } })
    expect(container.textContent).toContain('正文m03')
    expect(container.textContent).toContain('正文m07')
    expect(container.textContent).not.toContain('正文m12')
  })

  it('上翻后主动发送新提问恢复最新窗口', async () => {
    const initialScroll = { scrollTop: 500, pinned: false, windowStart: 2, windowCount: 5 }
    await renderList({ initialScroll })
    const el = viewport()
    Object.defineProperty(el, 'scrollHeight', { value: 3000, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 500, configurable: true })
    el.scrollTop = 500
    await act(async () => {
      el.dispatchEvent(new Event('scroll', { bubbles: true }))
      el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -100 }))
    })
    await renderList({ initialScroll, messages: [...makeMessages(12), {
      id: 'm13', role: 'user', text: '主动新提问', createdAt: 2000,
    }] })
    expect(container.textContent).toContain('主动新提问')
  })

  it('卸载取消已排队的历史分页帧', async () => {
    await renderList()
    const el = viewport()
    Object.defineProperties(el, {
      scrollHeight: { value: 900, configurable: true },
      clientHeight: { value: 300, configurable: true },
    })
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(98765)
    const cancel = vi.spyOn(window, 'cancelAnimationFrame')
    try {
      el.scrollTop = 600
      el.dispatchEvent(new Event('scroll'))
      expect(raf).not.toHaveBeenCalled()
      act(() => {
        el.scrollTop = 160
        el.dispatchEvent(new Event('scroll'))
      })
      expect(raf).toHaveBeenCalled()
      await act(async () => { root.unmount() })
      skipUnmount = true
      expect(cancel).toHaveBeenCalledWith(98765)
    } finally {
      raf.mockRestore()
      cancel.mockRestore()
    }
  })

  it('列表逐项覆盖内联卡片策略，保留 Provider 的诊断回调', async () => {
    const report = vi.fn()
    const messages = makeMessages(2)
    const raw = JSON.stringify({ type: 'Text', props: { content: 'x'.repeat(8001) } })
    const render = (reject: boolean) => act(async () => {
      root.render(
        <ChatUiProvider value={{ genUiOptions: { onParseResult: report, onTruncation: 'reject' } }}>
          <ChatMessageList threadId="t1" messages={messages} pendingPermission={null}
            genUiOptions={{ onTruncation: reject ? 'reject' : 'warn' }}
            renderMessageFooter={m => m.role === 'agent'
              ? <InlineGenUiCard threadId="t1" cardId={m.id} closed streaming={false} raw={raw} />
              : null}
          />
        </ChatUiProvider>,
      )
    })
    await render(false)
    expect(container.textContent).toContain('数据不完整')
    expect(container.textContent).not.toContain('已停止展示')
    expect(report).toHaveBeenCalledWith(expect.anything(), { cardId: 'm02', threadId: 't1', closed: true })
    await render(true)
    expect(container.textContent).toContain('已停止展示')
  })

  it('宿主尾部插槽按消息渲染，id 与原始消息对应且空值不占位', async () => {
    await renderList({
      messages: makeMessages(3),
      renderMessageFooter: (message) =>
        message.role === 'agent'
          ? createElement('span', null, `朗读${message.id}`)
          : null,
    })
    const footers = container.querySelectorAll('[data-slot="chat-message-footer"]')
    expect(footers.length).toBe(1)
    expect(container.textContent).toContain('朗读m02')
    expect(container.textContent).not.toContain('朗读m01')
    expect(container.textContent).not.toContain('朗读m03')
  })

  it('未提供尾部插槽时不新增包裹层', async () => {
    await renderList({ messages: makeMessages(3) })
    expect(container.querySelectorAll('[data-slot="chat-message-footer"]').length).toBe(0)
  })

  it('环境缺少 Element.scrollTo 时不抛错（jsdom / 老 WebView）', async () => {
    const proto = window.HTMLElement.prototype as unknown as { scrollTo?: unknown }
    const original = proto.scrollTo
    proto.scrollTo = undefined
    try {
      await expect(renderList({ messages: makeMessages(3) })).resolves.toBeUndefined()
      // 追加用户消息会走「新提问滚到底」路径
      await expect(
        renderList({ messages: [...makeMessages(3), { id: 'm99', role: 'user', text: '新提问', createdAt: 9000 }] }),
      ).resolves.toBeUndefined()
    } finally {
      proto.scrollTo = original
    }
  })


  it('流式时只上翻一行也暂停跟随，真正到底后再恢复', async () => {
    const snapshots: boolean[] = []
    await renderList({ prompting: true, onScrollSnapshot: (_, snapshot) => snapshots.push(snapshot.pinned) })
    const el = viewport()
    Object.defineProperty(el, 'scrollHeight', { value: 1500, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 500, configurable: true })
    const move = (top: number) => act(() => {
      el.scrollTop = top
      el.dispatchEvent(new Event('scroll'))
    })
    await move(1000)
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: -24, bubbles: true }))
    await move(976)
    expect(snapshots.at(-1)).toBe(false)
    await move(1000)
    expect(snapshots.at(-1)).toBe(true)
  })

  it('卡片收缩不冻结跟随，键盘上翻则保留阅读位置', async () => {
    const pinned: boolean[] = []
    await renderList({ onScrollSnapshot: (_, snapshot) => pinned.push(snapshot.pinned) })
    const el = viewport()
    Object.defineProperty(el, 'scrollHeight', { value: 3000, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 500, configurable: true })
    const move = (top: number) => act(() => {
      el.scrollTop = top
      el.dispatchEvent(new Event('scroll'))
    })
    move(2500)
    move(2100)
    expect(pinned.at(-1)).toBe(true)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }))
    move(1800)
    expect(pinned.at(-1)).toBe(false)
    move(2500)
    expect(pinned.at(-1)).toBe(true)
  })

  it('用户上滑看历史后再发送：不抢回底部；点回到底部后恢复跟随', async () => {
    const base = makeMessages(6)
    await renderList({ messages: base })
    const el = viewport()
    Object.defineProperty(el, 'scrollHeight', { value: 3000, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 500, configurable: true })
    const scrollCalls: number[] = []
    el.scrollTo = ((opts: ScrollToOptions) => { scrollCalls.push(Number(opts.top)) }) as typeof el.scrollTo
    await act(async () => {
      el.scrollTop = 2500
      el.dispatchEvent(new Event('scroll'))
    })
    await act(async () => {
      el.dispatchEvent(new WheelEvent('wheel', { deltaY: -600, bubbles: true }))
      el.scrollTop = 800
      el.dispatchEvent(new Event('scroll'))
    })
    const withNewTurn = [...base, { id: 'u-new', role: 'user', text: '新问题', createdAt: 5000 } as ChatMessage]
    await renderList({ messages: withNewTurn })
    expect(scrollCalls).toEqual([])
    expect(el.scrollTop).toBe(800)

    await renderList({ messages: [...withNewTurn, { id: 'late', role: 'agent', text: '延迟到达的回复', createdAt: 5100 }] })
    expect(container.textContent).toContain('延迟到达的回复')
    expect(el.scrollTop).toBe(800)
    expect(scrollCalls).toEqual([])

    // 回到底部复位意图，下一回合重新贴底跟随
    const listRef = createRef<ChatMessageListHandle>()
    await renderList({ messages: withNewTurn, listRef })
    await act(async () => { listRef.current!.scrollToBottom() })
    scrollCalls.length = 0
    await renderList({ messages: [...withNewTurn, { id: 'u-next', role: 'user', text: '再问', createdAt: 6000 } as ChatMessage], listRef })
    expect(scrollCalls).toEqual([3000])
  })

  it('renderAssistantBody 可按消息定制助手正文或返回 null 回退，getCopyText 控制复制内容与显隐', async () => {
    const msgs: ChatMessage[] = [
      { id: 'a1', role: 'agent', text: '{"custom":1}', createdAt: 10 },
      { id: 'a2', role: 'agent', text: '普通回复', createdAt: 20 },
    ]
    await renderList({
      messages: msgs,
      renderAssistantBody: (m) =>
        m.id === 'a1' ? createElement('div', { 'data-testid': 'custom-body' }, '结构化视图') : null,
      getCopyText: (m) => (m.id === 'a1' ? null : `自定义:${m.text}`),
      renderMarkdown: ({ text }) => createElement('div', { 'data-testid': 'custom-md' }, text),
    })

    expect(container.querySelector('[data-testid="custom-body"]')?.textContent).toBe('结构化视图')
    expect(container.querySelector('[data-testid="custom-md"]')?.textContent).toBe('普通回复')

    const copyButtons = container.querySelectorAll('button[aria-label="复制回答原文"]')
    expect(copyButtons).toHaveLength(1)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await act(async () => {
      copyButtons[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(writeText).toHaveBeenCalledWith('自定义:普通回复')
  })

  it('未写 montree-present 围栏的展示结果自动归入主回答，原工具调用折叠进工作记录', async () => {
    const presentJson = JSON.stringify({
      schemaVersion: 1,
      kind: 'html-artifact',
      id: 'present-auto-1',
      title: '自动归位流程图',
      html: '<p>diagram</p>',
    })
    const msgs: ChatMessage[] = [
      { id: 'u-auto', role: 'user', text: '画一个流程图', createdAt: 10 },
      {
        id: 't-auto',
        role: 'tool',
        toolCallId: 'tc-auto-1',
        toolTitle: 'montree_present',
        toolStatus: 'completed',
        toolContentText: presentJson,
        text: presentJson,
        createdAt: 20,
      },
      { id: 'a-auto', role: 'agent', text: '这是你要的流程说明。', createdAt: 30 },
    ]
    await renderList({
      messages: msgs,
      renderMarkdown: ({ text }) => createElement('div', null, text),
      renderBusinessResult: (m) => createElement('div', { 'data-testid': 'rendered-present' }, m.presentResult?.title ?? m.id),
    })

    const autoSlots = container.querySelectorAll('[data-testid="inline-present-auto"] [data-testid="rendered-present"]')
    expect(autoSlots).toHaveLength(1)
    expect(autoSlots[0]?.textContent).toBe('自动归位流程图')
    // 原工具位置不再留独立结果卡，直接折叠进工作记录
    expect(container.querySelectorAll('[data-acp-probe="result"]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-acp-probe="activity"]')).toHaveLength(1)
  })

  it('回合中平滑滚底或高卡片撑高触发离底滚动时不冻结分页窗，新到达的助手回复仍可见', async () => {
    const base = makeMessages(10)
    await renderList({ messages: base, prompting: false })
    const el = viewport()
    let scrollHeight = 1500
    Object.defineProperty(el, 'scrollHeight', { get: () => scrollHeight, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 500, configurable: true })
    await act(async () => {
      el.scrollTop = 1000
      el.dispatchEvent(new Event('scroll', { bubbles: true }))
    })

    // 1) 发送新提问并进入 prompting，模拟高工具卡把 scrollHeight 撑高 600px 且 scroll 触发时 distance > 96
    const withUserAndTool: ChatMessage[] = [
      ...base,
      { id: 'u-tall', role: 'user', text: 'diagram:timeline', createdAt: 2000 },
      { id: 't-tall', role: 'tool', toolCallId: 'tc-tall', toolTitle: 'montree_present', toolStatus: 'completed', text: '卡', createdAt: 2001 },
    ]
    await renderList({ messages: withUserAndTool, prompting: true })
    scrollHeight = 2100
    await act(async () => {
      // scrollTop 未向下追平（distance = 600 > 96），但用户并未上滑
      el.scrollTop = 1000
      el.dispatchEvent(new Event('scroll', { bubbles: true }))
    })

    // 紧接着本轮助手最终文本到达：窗口未被误冻结，回复必须可见
    const withReply: ChatMessage[] = [
      ...withUserAndTool,
      { id: 'a-tall', role: 'agent', text: 'SVG:mock|timeline', createdAt: 2002 },
    ]
    await renderList({ messages: withReply, prompting: false })
    expect(container.textContent).toContain('SVG:mock|timeline')

    // 2) 若回合进行中用户真的向上滚轮，则应立即冻结窗口、不抢位置
    const nextTurn: ChatMessage[] = [
      ...withReply,
      { id: 'u-scroll', role: 'user', text: '下一轮', createdAt: 2100 },
    ]
    await renderList({ messages: nextTurn, prompting: true })
    await act(async () => {
      el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -200 }))
      el.scrollTop = 400
      el.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    await renderList({
      messages: [...nextTurn, { id: 'a-scroll', role: 'agent', text: '被冻结不显示的回复', streaming: true, createdAt: 2101 }],
      prompting: true,
    })
    expect(container.textContent).not.toContain('被冻结不显示的回复')
  })

  it('回合刚结束（prompting=false）高卡片被动撑高 scrollHeight 时不冻结分页窗，晚冲刷的助手回复仍可见', async () => {
    const base = makeMessages(12)
    await renderList({ messages: base, prompting: false })
    const el = viewport()
    let scrollHeight = 1850
    Object.defineProperty(el, 'scrollHeight', { get: () => scrollHeight, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 550, configurable: true })
    await act(async () => {
      el.scrollTop = 1300
      el.dispatchEvent(new Event('scroll', { bubbles: true }))
    })

    // 工具卡落定且 prompting 已翻回 false，高卡片把 scrollHeight 撑高 225px，scrollTop 未上移
    const withTool: ChatMessage[] = [
      ...base,
      { id: 'u-post', role: 'user', text: 'diagram:swimlane', createdAt: 3000 },
      { id: 't-post', role: 'tool', toolCallId: 'tc-post', toolTitle: 'montree_present', toolStatus: 'completed', text: '卡', createdAt: 3001 },
    ]
    await renderList({ messages: withTool, prompting: false })
    scrollHeight = 2075
    await act(async () => {
      el.scrollTop = 1300
      el.dispatchEvent(new Event('scroll', { bubbles: true }))
    })

    // 紧接着尾包助手回复到达：窗口未被误冻结，回复必须可见
    await renderList({
      messages: [...withTool, { id: 'a-post', role: 'agent', text: 'SVG:mock|swimlane', createdAt: 3002 }],
      prompting: false,
    })
    expect(container.textContent).toContain('SVG:mock|swimlane')
  })
})
