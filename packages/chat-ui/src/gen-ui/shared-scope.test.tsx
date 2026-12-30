// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { MessageGenUiScopeProvider } from '../chat/chat-gen-ui-scope.js'
import { InlineGenUiCard } from './gen-ui-inline-card.js'

function mountPair() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const tool = vi.fn()
  const header = vi.fn(() => null)
  const selection = '{"meta":{"sharedScope":"watch"}}\n{"state":{"episode":1}}\n'
  const first = selection + [
    '{"type":"Text","props":{"content":"控制端第{{episode}}集"}}',
    '{"type":"Button","props":{"action":"setState","label":"选第三集","payload":{"episode":3}}}',
  ].join('\n')
  const second = selection + [
    '{"type":"Text","props":{"content":"查询端第{{episode}}集"}}',
    '{"type":"Button","props":{"action":"callTool","label":"查询","toolName":"lookup","toolArgs":{"episode":"{{episode}}"}}}',
  ].join('\n')
  function render(episode?: number) {
    act(() => root.render(
      <MessageGenUiScopeProvider>
        <InlineGenUiCard cardId="a" raw={first} closed streaming={false} bare />
        <InlineGenUiCard cardId="b" raw={second} closed streaming={false} zoomable={false}
          renderHeaderActions={header} onCallTool={tool}
          patches={episode === undefined ? [] : [{
            schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'b', patch: { state: { episode } },
          }]} />
      </MessageGenUiScopeProvider>,
    ))
  }
  render()
  return { host, render, tool, header, root }
}

afterEach(() => { vi.unstubAllGlobals() })

it('sends the same shared selection to the tool, header and view', async () => {
  const { host, tool, header, root } = mountPair()
  try {
    const [choose, query] = host.querySelectorAll<HTMLButtonElement>('[data-testid="gen-ui-button"]')
    act(() => choose.click())
    expect(host.textContent).toContain('查询端第3集')
    await act(async () => query.click())
    expect(tool).toHaveBeenCalledWith(expect.objectContaining({ args: { episode: 3 }, state: { episode: 3 } }))
    expect(header).toHaveBeenLastCalledWith(expect.objectContaining({ state: { episode: 3 } }))
  } finally {
    act(() => root.unmount())
  }
})

it('propagates a server patch to siblings without replaying it on a re-render', () => {
  const { host, render, root } = mountPair()
  try {
    render(5)
    expect(host.textContent).toContain('控制端第5集')
    expect(host.textContent).toContain('查询端第5集')
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="gen-ui-button"]')!.click())
    render(5)
    expect(host.textContent).toContain('查询端第3集')
    render(7)
    expect(host.textContent).toContain('控制端第7集')
  } finally {
    act(() => root.unmount())
  }
})
