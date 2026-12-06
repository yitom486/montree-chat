// @vitest-environment happy-dom
// Markdown 外链拦截：桌面宿主必须能接管，否则 webview 会就地导航。
import { act, Children, createElement, isValidElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatMarkdown, ChatUiProvider } from '@yitom/chat-ui'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

describe('ChatMarkdown 外链', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function render(props: Record<string, unknown>) {
    await act(async () => {
      root.render(createElement(ChatMarkdown, { text: '[示例](https://example.com/a)', streaming: false, ...props }))
    })
  }

  function clickAnchor(): boolean {
    const anchor = container.querySelector('a')
    if (!anchor) throw new Error('没有渲染出链接')
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    return anchor.dispatchEvent(event)
  }

  it('宿主接管时阻止默认行为并收到 href', async () => {
    const onLinkClick = vi.fn(() => true)
    await render({ onLinkClick })
    const notPrevented = clickAnchor()
    expect(onLinkClick).toHaveBeenCalledWith('https://example.com/a')
    expect(notPrevented).toBe(false)
  })

  it('宿主返回 false 时保留默认行为', async () => {
    const onLinkClick = vi.fn(() => false)
    await render({ onLinkClick })
    const notPrevented = clickAnchor()
    expect(onLinkClick).toHaveBeenCalledTimes(1)
    expect(notPrevented).toBe(true)
  })

  it('未提供拦截时行为与旧版一致', async () => {
    await render({})
    const notPrevented = clickAnchor()
    expect(notPrevented).toBe(true)
  })

  it('未传 onLinkClick 时继承外层 ChatUiProvider（不被空值覆盖）', async () => {
    const onLinkClick = vi.fn(() => true)
    await act(async () => {
      root.render(createElement(ChatUiProvider, { value: { onLinkClick }, children: createElement(ChatMarkdown, { text: '[示例](https://example.com/a)', streaming: false }) }))
    })
    const notPrevented = clickAnchor()
    expect(onLinkClick).toHaveBeenCalledWith('https://example.com/a')
    expect(notPrevented).toBe(false)
  })

  it('transformChildren 仅转换正文节点且不碰 code/a，并透传到 details 嵌套正文', async () => {
    const transformChildren = (children: ReactNode): ReactNode =>
      Children.map(children, (child) => {
        if (typeof child === 'string') {
          return child.replace(/01:23/g, '[01:23-seek]')
        }
        if (isValidElement<{ children?: ReactNode }>(child)) {
          return child
        }
        return child
      })

    await act(async () => {
      root.render(
        createElement(
          ChatUiProvider,
          { value: { transformMarkdownChildren: transformChildren }, children: createElement(ChatMarkdown, {
            text: [
              '跳转 01:23 看这里',
              '',
              '- 列表 01:23',
              '',
              '| 列 |\n|---|\n| 表 01:23 |',
              '',
              '`01:23` 与 [01:23](https://example.com/t)',
              '',
              '<details><summary>详情</summary>\n\n折叠 01:23\n\n</details>',
            ].join('\n'),
            streaming: false,
          }) },
        ),
      )
    })

    expect(container.querySelector('p')?.textContent).toContain('[01:23-seek]')
    expect(container.querySelector('li')?.textContent).toContain('[01:23-seek]')
    expect(container.querySelector('td')?.textContent).toContain('[01:23-seek]')
    expect(container.querySelector('code')?.textContent).toBe('01:23')
    expect(container.querySelector('a')?.textContent).toBe('01:23')
    expect(container.querySelector('details p')?.textContent).toContain('[01:23-seek]')
  })

  it('urlTransform 可覆盖默认 URL 策略，空串时禁用链接与点击', async () => {
    await render({
      text: '[相对](./local/path) 和 [安全](https://example.com/ok)',
      urlTransform: (url: string) => (/^https?:/.test(url) ? url : ''),
    })
    const anchors = container.querySelectorAll('a')
    expect(anchors).toHaveLength(2)
    expect(anchors[0]?.hasAttribute('href')).toBe(false)
    expect(anchors[1]?.getAttribute('href')).toBe('https://example.com/ok')
    const notPrevented = anchors[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(notPrevented).toBe(false)
  })

  it('支持通过 components 与 controls 定制渲染', async () => {
    await render({
      text: '普通段落',
      components: {
        p: ({ children }: { children?: ReactNode }) => createElement('p', { 'data-custom-p': 'yes' }, children),
      },
      controls: { code: { copy: true, download: false }, table: false, mermaid: false, image: false },
    })
    expect(container.querySelector('p[data-custom-p="yes"]')?.textContent).toBe('普通段落')
  })
})
