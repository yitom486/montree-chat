// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ARTIFACT_MESSAGE_MAX_BYTES,
  ArtifactFrame,
  buildArtifactDocument,
} from './artifact-frame.js'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

function renderFrame(props: Record<string, unknown> = {}) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const onBridgeMessage = vi.fn()
  act(() => {
    root.render(
      createElement(ArtifactFrame, {
        title: '预览',
        html: '<p>hi</p>',
        mountId: 'mount-1',
        onBridgeMessage,
        ...props,
      } as never),
    )
  })
  return { container, root, onBridgeMessage }
}

describe('ArtifactFrame', () => {
  type Holder = { container: HTMLDivElement; root: Root; onBridgeMessage: ReturnType<typeof vi.fn> }
  let holders: Holder[] = []

  afterEach(() => {
    for (const h of holders) {
      act(() => {
        h.root.unmount()
      })
      h.container.remove()
    }
    holders = []
    vi.restoreAllMocks()
  })

  function track<H extends Holder>(h: H): H {
    holders.push(h)
    return h
  }

  it('挂载即隔离：仅 allow-scripts，宿主 CSP 在前', () => {
    const h = track(renderFrame())
    const frame = h.container.querySelector('iframe') as HTMLIFrameElement | null
    expect(frame?.getAttribute('sandbox')).toBe('allow-scripts')
    const srcDoc = frame?.getAttribute('srcdoc') ?? ''
    expect(srcDoc).toContain('Content-Security-Policy')
    expect(srcDoc).not.toContain('allow-same-origin')
  })

  it('伪造来源/挂载 ID/超限消息一律忽略', () => {
    const h = track(renderFrame())
    const frame = h.container.querySelector('iframe') as HTMLIFrameElement | null
    const before = frame?.style.height
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: window,
          data: { mountId: 'forged', type: 'artifact-height', value: 900 },
        }),
      )
    })
    expect(frame?.style.height).toBe(before ?? '')
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: window,
          data: { mountId: 'mount-1', type: 'artifact-height', value: 10 ** 9 },
        }),
      )
    })
    expect(frame?.style.height).toBe(before ?? '')
    expect(h.onBridgeMessage).not.toHaveBeenCalled()
  })

  it('合法高度钳制并忽略微差/非法值', () => {
    const h = track(renderFrame({ maxHeight: 640 }))
    const frame = h.container.querySelector('iframe') as HTMLIFrameElement | null
    const contentWindow = frame?.contentWindow ?? null
    if (!contentWindow) return
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: contentWindow as Window,
          data: { mountId: 'mount-1', type: 'artifact-height', value: 99999 },
        }),
      )
    })
    expect(frame?.style.height).toBe('640px')
    // 微差（<2px）忽略，不抖动
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: contentWindow as Window,
          data: { mountId: 'mount-1', type: 'artifact-height', value: 641 },
        }),
      )
    })
    expect(frame?.style.height).toBe('640px')
    // NaN/负数/超限体忽略
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: contentWindow as Window,
          data: { mountId: 'mount-1', type: 'artifact-height', value: Number.NaN },
        }),
      )
      window.dispatchEvent(
        new MessageEvent('message', {
          source: contentWindow as Window,
          data: { mountId: 'mount-1', type: 'x'.repeat(ARTIFACT_MESSAGE_MAX_BYTES + 1) },
        }),
      )
    })
    expect(frame?.style.height).toBe('640px')
  })

  it('react-ready 与 ready/error 按白名单分发', () => {
    const h = track(renderFrame())
    const frame = h.container.querySelector('iframe') as HTMLIFrameElement | null
    const contentWindow = frame?.contentWindow ?? null
    if (!contentWindow) return
    act(() => window.dispatchEvent(new MessageEvent('message', {
      source: contentWindow as Window,
      data: { mountId: 'mount-1', type: 'artifact-error', value: '中'.repeat(800) },
    })))
    expect(h.onBridgeMessage).not.toHaveBeenCalled()
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: contentWindow as Window,
          data: { mountId: 'mount-1', type: 'artifact-react-ready', value: 1 },
        }),
      )
    })
    expect(h.onBridgeMessage).toHaveBeenCalledWith({ kind: 'react-ready' })
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: contentWindow as Window,
          data: { mountId: 'mount-1', type: 'artifact-error', value: 'boom' },
        }),
      )
    })
    expect(h.onBridgeMessage).toHaveBeenCalledWith({ kind: 'error', message: 'boom' })
  })

  it('srcDoc 按 html+mountId 记忆，props 同值不重建文档', () => {
    const first = buildArtifactDocument('<p>a</p>', 'm1')
    expect(buildArtifactDocument('<p>a</p>', 'm1')).toBe(first)
    expect(buildArtifactDocument('<p>a</p>', 'm2')).not.toBe(first)
  })

  it('卸载后移除监听，不再响应旧帧消息', () => {
    const h = track(renderFrame())
    const frame = h.container.querySelector('iframe') as HTMLIFrameElement | null
    const contentWindow = frame?.contentWindow ?? null
    act(() => {
      h.root.unmount()
    })
    holders.pop()?.container.remove()
    if (!contentWindow) return
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: contentWindow as Window,
          data: { mountId: 'mount-1', type: 'artifact-ready', value: 1 },
        }),
      )
    })
    expect(h.onBridgeMessage).not.toHaveBeenCalled()
  })

  it('仅启用请求桥时接收有效文本，拒绝对象和越界请求', () => {
    const h = track(renderFrame({ allowRequests: true }))
    const frame = h.container.querySelector('iframe')!
    const send = (value: unknown) => window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow!, data: { mountId: 'mount-1', type: 'artifact-request-analysis', value } }))
    act(() => { send({ method: 'delete' }); send('x'.repeat(1537)); send('  继续分析  ') })
    expect(h.onBridgeMessage).toHaveBeenCalledTimes(1)
    expect(h.onBridgeMessage).toHaveBeenCalledWith({ kind: 'analysis-request', text: '继续分析' })
    expect(buildArtifactDocument('<p>hi</p>', 'm')).not.toContain('requestAnalysis')
    expect(buildArtifactDocument('<p>hi</p>', 'm', true)).toContain('requestAnalysis')
    const earlyBridge = buildArtifactDocument('<script>/* model-app-start */</script>', 'm', true)
    expect(earlyBridge.indexOf('requestAnalysis')).toBeLessThan(earlyBridge.indexOf('model-app-start'))
  })

  it('forwards hostAction, modelContext, openLink (http/https only), and callTool roundtrips', async () => {
    const onToolCall = vi.fn(async (req: { callId: string; toolName: string; args: Record<string, unknown> }) => ({
      matched: req.args.q,
    }))
    const h = track(renderFrame({ allowRequests: true, onToolCall }))
    const frame = h.container.querySelector('iframe')!
    const postSpy = vi.spyOn(frame.contentWindow!, 'postMessage')
    const send = (type: string, value: unknown) =>
      window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow!, data: { mountId: 'mount-1', type, value } }))

    await act(async () => {
      send('artifact-host-action', { action: 'jumpPage', payload: { page: 7 } })
      send('artifact-model-context', { state: { zoom: 1.5 }, summary: '缩放 1.5x' })
      send('artifact-open-link', 'javascript:alert(1)')
      send('artifact-open-link', 'https://example.com/guide')
      send('artifact-call-tool', { callId: 'c1', toolName: 'notes.search', args: { q: 'hello' } })
      await Promise.resolve()
    })

    expect(h.onBridgeMessage).toHaveBeenCalledWith({
      kind: 'host-action',
      action: 'jumpPage',
      payload: { page: 7 },
    })
    expect(h.onBridgeMessage).toHaveBeenCalledWith({
      kind: 'model-context',
      state: { zoom: 1.5 },
      summary: '缩放 1.5x',
    })
    expect(h.onBridgeMessage).not.toHaveBeenCalledWith({ kind: 'open-link', url: 'javascript:alert(1)' })
    expect(h.onBridgeMessage).toHaveBeenCalledWith({ kind: 'open-link', url: 'https://example.com/guide' })
    expect(h.onBridgeMessage).toHaveBeenCalledWith({
      kind: 'call-tool',
      callId: 'c1',
      toolName: 'notes.search',
      args: { q: 'hello' },
    })
    expect(onToolCall).toHaveBeenCalledWith({
      callId: 'c1',
      toolName: 'notes.search',
      args: { q: 'hello' },
    })
    expect(postSpy).toHaveBeenCalledWith(
      {
        type: 'artifact-tool-result',
        mountId: 'mount-1',
        callId: 'c1',
        ok: true,
        result: { matched: 'hello' },
      },
      '*',
    )

    const docWithBridge = buildArtifactDocument('<p>hi</p>', 'm', true)
    expect(docWithBridge).toContain('window.montreeHost=api')
    expect(docWithBridge).toContain('unhandledrejection')
  })

  it('throttles rapid model-context updates and caps concurrent callTool requests', async () => {
    const pendingResolvers: Array<(val: unknown) => void> = []
    const onToolCall = vi.fn(
      () =>
        new Promise((resolve) => {
          pendingResolvers.push(resolve)
        }),
    )
    const h = track(renderFrame({ allowRequests: true, onToolCall }))
    const frame = h.container.querySelector('iframe')!
    const postSpy = vi.spyOn(frame.contentWindow!, 'postMessage')
    const send = (type: string, value: unknown) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          source: frame.contentWindow!,
          data: { mountId: 'mount-1', type, value },
        }),
      )

    act(() => {
      send('artifact-model-context', { summary: '第1次' })
      send('artifact-model-context', { summary: '第2次应被节流忽略' })
    })
    const contextMsgs = h.onBridgeMessage.mock.calls.filter((c) => c[0]?.kind === 'model-context')
    expect(contextMsgs).toHaveLength(1)
    expect(contextMsgs[0]?.[0]).toMatchObject({ summary: '第1次' })

    act(() => {
      for (let i = 1; i <= 5; i += 1) {
        send('artifact-call-tool', { callId: `c${i}`, toolName: 'slow.tool', args: {} })
      }
    })
    expect(onToolCall).toHaveBeenCalledTimes(4)
    expect(postSpy).toHaveBeenCalledWith(
      {
        type: 'artifact-tool-result',
        mountId: 'mount-1',
        callId: 'c5',
        ok: false,
        error: '并发工具调用过多，请稍后重试',
      },
      '*',
    )

    // 完成后释放并发槽
    await act(async () => {
      for (const res of pendingResolvers) res({ ok: true })
      await Promise.resolve()
    })
  })

  it('supports compact 64px minimum height and injects data-chrome onto html on first frame', () => {
    const bareDoc = buildArtifactDocument('<p>hi</p>', 'm-bare', true, 'bare')
    expect(bareDoc).toContain('<html data-chrome="bare">')
    expect(buildArtifactDocument('<p>hi</p>', 'm-default', true)).toContain('<html>')

    const h = track(renderFrame({ chrome: 'bare', initialHeight: 96 }))
    const frame = h.container.querySelector('iframe') as HTMLIFrameElement | null
    expect(frame?.getAttribute('srcdoc')).toContain('<html data-chrome="bare">')
    const contentWindow = frame?.contentWindow ?? null
    if (!contentWindow) return
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: contentWindow as Window,
          data: { mountId: 'mount-1', type: 'artifact-height', value: 72 },
        }),
      )
    })
    expect(frame?.style.height).toBe('72px')
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: contentWindow as Window,
          data: { mountId: 'mount-1', type: 'artifact-height', value: 20 },
        }),
      )
    })
    // 节流间隔内不立刻更新，但单独新建帧测试 64px 下限钳制
    const h2 = track(renderFrame({ mountId: 'mount-2', chrome: 'bare', initialHeight: 100 }))
    const frame2 = h2.container.querySelector('iframe') as HTMLIFrameElement | null
    if (!frame2?.contentWindow) return
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: frame2.contentWindow as Window,
          data: { mountId: 'mount-2', type: 'artifact-height', value: 20 },
        }),
      )
    })
    expect(frame2.style.height).toBe('64px')
  })
})
