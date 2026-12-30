// @vitest-environment happy-dom
import { action, createLibrary, defineAction, defineComponent, useTriggerAction } from '@openuidev/react-lang'
import type { ChatMessage } from '@yitom/chat-core'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod/v4'
import { ChatOpenUICard, createOpenUIAssistantBody } from './open-ui.js'
import { ChatMessageList } from './chat/chat-message-list.js'

const Evidence = defineComponent({
  name: 'Evidence',
  description: 'One excerpt from the current media',
  props: z.object({ text: z.string() }),
  component: ({ props }) => <p>{props.text}</p>,
})

const Control = defineComponent({
  name: 'Control',
  description: 'An action the viewer can request',
  props: z.object({ label: z.string(), step: action() }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    return <button type="button" onClick={() => trigger(props.label, undefined, props.step)}>{props.label}</button>
  },
})

const Panel = defineComponent({
  name: 'Panel',
  description: 'Evidence and controls presented together',
  props: z.object({
    title: z.string(),
    items: z.array(z.union([Evidence.ref, Control.ref])),
  }),
  component: ({ props, renderNode }) => (
    <section>
      <h3>{props.title}</h3>
      {renderNode(props.items)}
    </section>
  ),
})

const JumpTo = defineAction({
  name: 'JumpTo',
  description: 'Request a playback position from the host',
  params: z.object({ positionMs: z.number().int().nonnegative() }),
})

const library = createLibrary({
  root: 'Panel',
  components: [Panel, Evidence, Control],
  actions: [JumpTo],
})

const program = [
  'root = Panel("台词证据", [reveal, detail, jump, ask])',
  '$expanded = false',
  'reveal = Control("展开上下文", @Set($expanded, true))',
  'detail = $expanded ? Evidence("前一句台词") : null',
  'jump = Control("跳回原片", @JumpTo(12000))',
  'ask = Control("继续追问", @ToAssistant("解释这句台词"))',
].join('\n')

const reply = (text: string): ChatMessage => ({ id: 'reply', role: 'agent', text, createdAt: 1 })
const fence = (content: string) => ['```openui-lang', content, '```'].join('\n')

describe('OpenUI in Montree Chat', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  async function render(child: ReactNode) {
    await act(async () => root.render(child))
  }

  async function click(label: string) {
    const button = [...container.querySelectorAll('button')].find((node) => node.textContent === label)
    if (!button) throw new Error(`Missing button: ${label}`)
    await act(async () => button.click())
  }

  it('only connects authorized tools to completed programs, including the assistant body adapter', async () => {
    const lookup = vi.fn(async () => ({ text: '来自宿主' }))
    const source = [
      'root = Panel("证据", [line])',
      'line = Evidence(data.text)',
      'data = Query("lookup", {episode: 3}, {text: "等待查询"})',
    ].join('\n')
    await render(<ChatOpenUICard library={library} program={source} />)
    expect(container.textContent).toContain('等待查询')
    const body = createOpenUIAssistantBody({ library, toolProvider: { lookup } })
    const message = reply(fence(source))
    const ctx = { theme: 'light' as const, defaultBody: null }
    await render(body(message, { ...ctx, streaming: true }))
    expect(lookup).not.toHaveBeenCalled()
    await render(body(message, { ...ctx, streaming: false }))
    expect(lookup).toHaveBeenCalledExactlyOnceWith({ episode: 3 })
    expect(container.textContent).toContain('来自宿主')
  })

  it('renders a streamed panel with disabled actions and enables them on completion', async () => {
    const onAction = vi.fn()
    await render(<ChatOpenUICard library={library} program={'root = Panel("台词证据", [jump])\n'} streaming onAction={onAction} />)
    expect(container.querySelector('h3')?.textContent).toBe('台词证据')
    expect(container.querySelector('[data-chat-open-ui]')?.hasAttribute('inert')).toBe(true)

    await render(<ChatOpenUICard library={library} program={program} streaming onAction={onAction} />)
    await click('跳回原片')
    expect(onAction).not.toHaveBeenCalled()

    await render(<ChatOpenUICard library={library} program={program} onAction={onAction} />)
    await click('跳回原片')
    expect(onAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      type: 'JumpTo',
      params: { positionMs: 12000 },
    }))
  })

  it('updates local state in the chat list and sends host actions with their message', async () => {
    const onAction = vi.fn()
    const message = reply(fence(program))
    await render(
      <ChatMessageList
        threadId="open-ui-test"
        messages={[message]}
        renderAssistantBody={createOpenUIAssistantBody({ library, onAction })}
      />,
    )

    expect(container.textContent).not.toContain('前一句台词')
    await click('展开上下文')
    expect(container.textContent).toContain('前一句台词')
    expect(onAction).not.toHaveBeenCalled()

    await click('继续追问')
    expect(onAction).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'continue_conversation', humanFriendlyMessage: '解释这句台词' }),
      expect.objectContaining({ id: message.id }),
    )
  })

  it('preserves Markdown for mixed or ordinary replies and previews a streamed fence', () => {
    const renderBody = createOpenUIAssistantBody({ library })
    const context = { streaming: false, theme: 'light' as const, defaultBody: null }
    expect(renderBody(reply('普通聊天'), context)).toBeNull()
    expect(renderBody(reply(`说明\n${fence(program)}`), context)).toBeNull()
    expect(renderBody(reply(`${fence(program)}\n补充说明`), context)).toBeNull()
    const partial = reply('```openui\nroot = Panel("台词证据", [])')
    expect(renderBody(partial, context)).toBeNull()
    expect(renderBody(partial, { ...context, streaming: true })).not.toBeNull()
  })

  it('shows a fallback for invalid output or a transport envelope and recovers on a valid program', async () => {
    await render(<ChatOpenUICard library={library} program="root = Unknown()" />)
    expect(container.querySelector('[role="status"]')?.textContent).toContain('暂时无法显示交互卡片')
    await render(<ChatOpenUICard library={library} program={`]]>openui:content\n${program}`} />)
    expect(container.querySelector('[data-chat-open-ui]')).toBeNull()
    await render(<ChatOpenUICard library={library} program={program} />)
    expect(container.querySelector('h3')?.textContent).toBe('台词证据')
  })
})
