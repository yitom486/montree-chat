// @vitest-environment happy-dom
import { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BuiMessage } from '../primitives/BuiMessage.js'
import { useStreamFollow } from './use-stream-follow.js'

let root: ReturnType<typeof createRoot>
let container: HTMLDivElement
let resize: (height: number, width?: number) => void
let now = 0
let id = 0
const frames = new Map<number, FrameRequestCallback>()

beforeEach(() => {
  now = 0
  id = 0
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: (items: unknown[]) => void) {
      resize = (height, width = 320) => callback([{
        contentRect: { height, width },
        borderBoxSize: [{ blockSize: height + 18, inlineSize: width + 26 }],
      }])
    }
    observe() {}
    disconnect() {}
  })
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
    frames.set(++id, callback)
    return id
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(key => { frames.delete(key) })
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  frames.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function advance(count = 1) {
  for (let i = 0; i < count; i++) {
    now += 1000 / 120
    const jobs = [...frames.values()]
    frames.clear()
    for (const job of jobs) job(now)
  }
}

it('只变换背景，正文尺寸不动，换宽和结束时清理动画', () => {
  const render = (streaming: boolean) => act(() => {
    root.render(<BuiMessage from="assistant" streaming={streaming}>正文</BuiMessage>)
  })
  render(true)
  const layer = container.querySelector<HTMLElement>('[aria-hidden="true"]')!
  resize(60)
  resize(82)
  expect(layer.style.bottom).toBe('')
  expect(layer.style.transform).toBe('scaleY(0.91)')
  expect(layer.parentElement!.style.transform).toBe('')
  advance(2)
  expect(layer.style.transform).not.toBe('scaleY(0.91)')
  resize(92, 420)
  expect(layer.style.transform).toBe('')
  expect(frames.size).toBe(0)
  resize(72, 420)
  expect(layer.style.transform).toContain('scaleY(1.')
  render(false)
  expect(layer.style.transform).toBe('')
  expect(frames.size).toBe(0)
})

it('跟随时只在尺寸变化时读取高度，追上新的底部且上翻立即停止', () => {
  const pinned = { current: true }
  const paused = { current: false }
  const streaming = { current: true }
  function List() {
    const viewport = useRef<HTMLDivElement>(null)
    const content = useRef<HTMLDivElement>(null)
    useStreamFollow('demo', viewport, content, pinned, paused, streaming)
    return <div ref={viewport}><div ref={content} /></div>
  }
  act(() => root.render(<List />))
  const el = container.firstElementChild!
  const readHeight = vi.fn(() => 300)
  const setHeight = (height: number) => {
    readHeight.mockReturnValue(height)
    resize(height)
  }
  Object.defineProperties(el, {
    clientWidth: { value: 320 },
    clientHeight: { value: 300 },
    scrollHeight: { get: readHeight },
  })
  setHeight(300)
  setHeight(450)
  readHeight.mockClear()
  advance(4)
  expect(el.scrollTop).toBeGreaterThan(0)
  expect(el.scrollTop).toBeLessThan(150)
  expect(readHeight).not.toHaveBeenCalled()
  setHeight(540)
  advance(90)
  expect(el.scrollTop).toBe(240)
  expect(frames.size).toBe(0)
  setHeight(600)
  advance(3)
  el.scrollTop -= 12
  const position = el.scrollTop
  advance()
  expect(el.scrollTop).toBe(position)
  expect(frames.size).toBe(0)
  paused.current = true
  setHeight(650)
  expect(frames.size).toBe(0)
  expect(el.scrollTop).toBe(position)
  paused.current = false
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
  setHeight(720)
  expect(el.scrollTop).toBe(420)
  expect(frames.size).toBe(0)
})
