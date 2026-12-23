// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatMessageBubble } from './agent-message-bubble.js'
import type { ChatMessage as AcpChatMessage } from '@yitom/chat-core'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

describe('ChatMessageBubble', () => {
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

  // 懒块（streamdown/katex/mermaid）在满载并行转译下可能超默认 5s：只放宽本用例时钟，不断言内容。
  it('renders agent markdown text bubble correctly', { timeout: 20000 }, async () => {
    const msg: AcpChatMessage = {
      id: 'msg-1',
      role: 'agent',
      text: '这是一个包含**加粗**与`代码`的测试消息。',
      createdAt: Date.now(),
    }

    // 正文走懒加载分块：先预热模块，再等待落定后断言（生产首屏不受影响）
    await import('@yitom/chat-ui/lazy')
    await act(async () => {
      root.render(createElement(ChatMessageBubble, { message: msg, pendingPermission: null }))
    })
    // 内层 streamdown 分块体积大：动态 import 落定需若干事件循环，轮询等待（只补等待，内容断言不变）
    await vi.waitFor(
      () => {
        expect(container.querySelector('strong')?.textContent).toBe('加粗')
      },
      { timeout: 20000 },
    )
    await act(async () => {})

    expect(container.textContent).toContain('这是一个包含')
    expect(container.textContent).toContain('加粗')
    expect(container.textContent).toContain('代码')
    expect(container.querySelector('strong')?.textContent).toBe('加粗')
  })

  it('追加大段中文时只推进可见前缀，停止后立即完整显示', { timeout: 20000 }, async () => {
    const draw = async (text: string, streaming = true) => {
      const message: AcpChatMessage = { id: 'paced', role: 'agent', text, streaming, createdAt: 1 }
      await act(async () => root.render(createElement(ChatMessageBubble, { message, pendingPermission: null })))
    }
    await draw('起点')
    const body = () => container.querySelector('p')?.textContent
    await vi.waitFor(() => expect(body()).toBe('起点'), { timeout: 15000 })
    const burst = '起点' + '这是一段突然到达的中文。'.repeat(8)
    await draw(burst)
    expect(body()).not.toBe(burst)
    expect(container.querySelector('[data-sd-animate]')).toBeNull()
    await draw(burst, false)
    expect(body()).toBe(burst)
  })

  it('减少动态效果时直接显示追加内容，切换消息不回播', { timeout: 20000 }, async () => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    Object.defineProperty(media, 'matches', { value: true })
    const match = vi.spyOn(window, 'matchMedia').mockReturnValue(media)
    try {
      const draw = async (id: string, text: string) => {
        const message: AcpChatMessage = { id, role: 'agent', text, streaming: true, createdAt: 1 }
        await act(async () => root.render(createElement(ChatMessageBubble, { message, pendingPermission: null })))
      }
      await draw('first', '开头')
      const body = () => container.querySelector('p')?.textContent
      await vi.waitFor(() => expect(body()).toBe('开头'), { timeout: 15000 })
      const next = '开头' + '长句'.repeat(40)
      await draw('first', next)
      expect(body()).toBe(next)
      match.mockRestore()
      await draw('second', next + '新消息')
      expect(body()).toBe(next + '新消息')
    } finally {
      match.mockRestore()
    }
  })

  it('流式助手气泡挂光环、落定即卸（无布局占位的 ::after，不测像素）', () => {
    const streaming: AcpChatMessage = {
      id: 'beam-1',
      role: 'agent',
      text: '正在输出正文',
      createdAt: Date.now(),
      streaming: true,
    }
    act(() => {
      root.render(createElement(ChatMessageBubble, { message: streaming, pendingPermission: null }))
    })
    expect(container.querySelector('.agent-beam-ring-emerald')).not.toBeNull()
    const done: AcpChatMessage = { ...streaming, id: 'beam-2', streaming: false }
    act(() => {
      root.render(createElement(ChatMessageBubble, { message: done, pendingPermission: null }))
    })
    expect(container.querySelector('.agent-beam-ring-emerald')).toBeNull()
    // 旧扫光条已删除，不再有脱节横线
    expect(container.querySelector('.agent-stream-sweep')).toBeNull()
  })

  it('renders user attachments with names and image preview', () => {    const msg: AcpChatMessage = {
      id: 'user-att-1',
      role: 'user',
      text: '看这两份材料',
      createdAt: Date.now(),
      attachments: [
        { id: 'a1', kind: 'image', name: 'shot.png', mimeType: 'image/png', previewUrl: 'blob:mock-shot', size: 12 },
        { id: 'a2', kind: 'file', name: 'notes.md', mimeType: 'text/markdown', absolutePath: 'D:/w/notes.md', size: 34 },
      ],
    }

    act(() => {
      root.render(createElement(ChatMessageBubble, { message: msg, pendingPermission: null }))
    })

    expect(container.textContent).toContain('看这两份材料')
    expect(container.textContent).toContain('shot.png')
    expect(container.textContent).toContain('notes.md')
    expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:mock-shot')
  })

  it('renders thought accordion when role is thought', () => {    const msg: AcpChatMessage = {
      id: 'thought-1',
      role: 'thought',
      text: '分析当前协议版本握手条件',
      createdAt: Date.now(),
    }

    act(() => {
      root.render(createElement(ChatMessageBubble, { message: msg, pendingPermission: null }))
    })

    expect(container.textContent).toContain('思考')
    expect(container.textContent).toContain('分析当前协议版本握手条件')
  })

  it('renders custom message extras via renderMessageExtras slot', () => {
    const msg: AcpChatMessage = {
      id: 'msg-extras-1',
      role: 'agent',
      text: 'ACP 协议生命周期流转解析：',
      createdAt: Date.now(),
    }

    act(() => {
      root.render(
        createElement(ChatMessageBubble, {
          message: msg,
          pendingPermission: null,
          renderMessageExtras: (m) => createElement('div', { 'data-testid': 'custom-extra' }, `extra:${m.id}`),
        }),
      )
    })

    expect(container.querySelector('[data-testid="custom-extra"]')?.textContent).toBe('extra:msg-extras-1')
  })

  it('用户消息可复制正文、无回调时不渲染编辑', async () => {
    const msg: AcpChatMessage = {
      id: 'user-act-1',
      role: 'user',
      text: '复制我这段话',
      createdAt: Date.now(),
    }
    const written: string[] = []
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (text: string) => { written.push(text); return Promise.resolve() } },
    })
    act(() => {
      root.render(createElement(ChatMessageBubble, { message: msg, pendingPermission: null }))
    })
    const copy = container.querySelector('button[aria-label="复制正文"]') as HTMLElement
    expect(copy).not.toBeNull()
    await act(async () => {
      copy.click()
    })
    expect(written).toEqual(['复制我这段话'])
    expect(container.querySelector('button[aria-label="编辑后继续"]')).toBeNull()
  })

  it('用户消息编辑回填原文（发送后为新回合，不改写历史）', () => {
    const onEditMessage = vi.fn()
    const msg: AcpChatMessage = {
      id: 'user-act-2',
      role: 'user',
      text: '续改这句',
      createdAt: Date.now(),
    }
    act(() => {
      root.render(createElement(ChatMessageBubble, { message: msg, pendingPermission: null, onEditMessage }))
    })
    const edit = container.querySelector('button[aria-label="编辑后继续"]') as HTMLElement
    expect(edit).not.toBeNull()
    expect(edit.getAttribute('title')).toContain('新回合')
    act(() => {
      edit.click()
    })
    expect(onEditMessage).toHaveBeenCalledWith('续改这句')
  })

  it('助手回答可复制 Markdown 原文', async () => {
    const msg: AcpChatMessage = {
      id: 'agent-act-1',
      role: 'agent',
      text: '普通文本回答',
      createdAt: Date.now(),
    }
    const written: string[] = []
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (text: string) => { written.push(text); return Promise.resolve() } },
    })
    act(() => {
      root.render(createElement(ChatMessageBubble, { message: msg, pendingPermission: null }))
    })
    const copy = container.querySelector('button[aria-label="复制回答原文"]') as HTMLElement
    expect(copy).not.toBeNull()
    await act(async () => {
      copy.click()
    })
    expect(written).toEqual(['普通文本回答'])
  })

  it('renders live unclosed inline gen-ui fences interleaved with markdown and strips raw JSONL when copying', { timeout: 20000 }, async () => {
    const inlineMsg: AcpChatMessage = {
      id: 'agent-inline-1',
      role: 'agent',
      streaming: true,
      text: [
        '先看下方核心指标：',
        '',
        '```gen-ui',
        '{"meta":{"title":"内联流式指标"}}',
        '{"id":"root","type":"Metric","props":{"label":"实时 QPS","value":"180"}}',
        '',
      ].join('\n'),
      createdAt: Date.now(),
    }

    const written: string[] = []
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (text: string) => { written.push(text); return Promise.resolve() } },
    })

    await import('@yitom/chat-ui/lazy')
    await import('../gen-ui/gen-ui-inline-card.js')
    await act(async () => {
      root.render(createElement(ChatMessageBubble, { message: inlineMsg, pendingPermission: null }))
    })

    await vi.waitFor(
      () => {
        expect(container.querySelector('[data-testid="inline-gen-ui"]')).not.toBeNull()
        expect(container.querySelector('[data-testid="gen-ui-card"]')).not.toBeNull()
      },
      { timeout: 20000 },
    )

    expect(container.textContent).toContain('先看下方核心指标：')
    expect(container.textContent).toContain('内联流式指标')
    expect(container.textContent).toContain('180')
    expect(container.querySelector('[data-testid="gen-ui-streaming-footer"]')).not.toBeNull()

    // 流式完成后解锁卡片并展示复制按钮（复制内容已剥离原始 JSONL）
    const doneMsg: AcpChatMessage = {
      ...inlineMsg,
      streaming: false,
      text: `${inlineMsg.text}\`\`\``,
    }
    await act(async () => {
      root.render(createElement(ChatMessageBubble, { message: doneMsg, pendingPermission: null }))
    })
    expect(container.querySelector('[data-testid="gen-ui-streaming-footer"]')).toBeNull()

    const copy = container.querySelector('button[aria-label="复制回答原文"]') as HTMLElement
    expect(copy).not.toBeNull()
    await act(async () => {
      copy.click()
    })
    expect(written[0]).toBe('先看下方核心指标：\n\n[交互卡片：内联流式指标]')
  })

  it('用户消息支持分叉会话与回退至此回调，助手消息渲染 richBlocks', () => {
    const onForkMessage = vi.fn()
    const onRewindMessage = vi.fn()
    const userMsg: AcpChatMessage = {
      id: 'user-fork-1',
      role: 'user',
      text: '从此分叉',
      createdAt: Date.now(),
    }
    act(() => {
      root.render(
        createElement(ChatMessageBubble, {
          message: userMsg,
          pendingPermission: null,
          onForkMessage,
          onRewindMessage,
        }),
      )
    })
    const forkBtn = container.querySelector<HTMLButtonElement>('button[aria-label="从此处分支对话"]')
    const rewindBtn = container.querySelector<HTMLButtonElement>('button[aria-label="回退到此轮之前"]')
    expect(forkBtn).not.toBeNull()
    expect(rewindBtn).not.toBeNull()
    act(() => {
      forkBtn?.click()
      rewindBtn?.click()
    })
    expect(onForkMessage).toHaveBeenCalledWith(userMsg)
    expect(onRewindMessage).toHaveBeenCalledWith(userMsg)

    const richAgent: AcpChatMessage = {
      id: 'agent-rich-1',
      role: 'agent',
      text: '',
      createdAt: Date.now(),
      richBlocks: [
        { kind: 'audio', data: 'UklGRg==', mimeType: 'audio/wav' },
        { kind: 'resource_link', uri: 'file:///workspace/demo.md', name: 'demo.md' },
      ],
    }
    act(() => {
      root.render(createElement(ChatMessageBubble, { message: richAgent, pendingPermission: null }))
    })
    expect(container.querySelector('[data-testid="chat-rich-blocks"]')).not.toBeNull()
    expect(container.querySelector('audio')).not.toBeNull()
    expect(container.textContent).toContain('demo.md')
  })
})
