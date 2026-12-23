import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import { reduceMotion } from '../chat/stream-motion.js'
import type { StreamFrames } from './stream-frames.js'

const shades = ['chat-ink-new', 'chat-ink-soft', 'chat-ink-mid', 'chat-ink-light', 'chat-ink-end', 'chat-ink-last']

// 只标记尾部确定与原文相同的文字，不拆 DOM，不覆盖链接、代码、高亮或公式。
function tailRange(root: HTMLElement, delta: string) {
  let node: Node = root
  while (node.lastChild) node = node.lastChild
  if (!(node instanceof Text) || !node.data.endsWith(delta)) return
  const parent = node.parentElement
  if (!parent?.matches('p, li, strong, em') || parent.closest('pre, code, a, .katex, [data-streamdown="code-block"]')) return
  return new StaticRange({
    startContainer: node, startOffset: node.length - delta.length,
    endContainer: node, endOffset: node.length,
  })
}

// 多个列表可同时写入同一命名高亮。每个实例只释放自己创建的范围。
function paint(range: StaticRange, shade: number) {
  const name = shades[shade]!
  const registry = CSS.highlights
  const group = registry.get(name) ?? new Highlight()
  if (!registry.has(name)) registry.set(name, group)
  group.add(range)
  return () => {
    group.delete(range)
    if (!group.size && registry.get(name) === group) registry.delete(name)
  }
}

interface Ink {
  start: number
  steps: number
  delta: string
  range?: StaticRange
  shade?: number
  clear?: () => void
}

export function useStreamInk(
  root: RefObject<HTMLElement | null>, text: string, frames: StreamFrames | null,
) {
  const previous = useRef<string | null>(null)
  const pending = useRef(new Set<Ink>())

  const tick = useCallback((now: number) => {
    const element = root.current
    for (const ink of pending.current) {
      const age = now - ink.start
      if (element && !document.hidden && age < 90) {
        ink.range ??= tailRange(element, ink.delta)
        if (ink.range) {
          const phase = Math.floor(Math.max(0, age) * ink.steps / 90)
          const shade = Math.floor(phase * shades.length / ink.steps)
          if (shade !== ink.shade) {
            ink.clear?.()
            ink.clear = paint(ink.range, shade)
            ink.shade = shade
          }
          continue
        }
        if (age < 30) continue
      }
      ink.clear?.()
      pending.current.delete(ink)
    }
    return pending.current.size > 0
  }, [root])

  const cancel = useCallback(() => {
    frames?.remove(tick)
    for (const ink of pending.current) ink.clear?.()
    pending.current.clear()
  }, [frames, tick])

  useLayoutEffect(() => cancel, [cancel])
  useLayoutEffect(() => {
    if (!frames) return
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    preference?.addEventListener?.('change', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      preference?.removeEventListener?.('change', cancel)
      document.removeEventListener('visibilitychange', cancel)
    }
  }, [cancel, frames])

  useLayoutEffect(() => {
    const before = previous.current
    previous.current = frames ? text : null
    if (!frames || before === null || !root.current || before === text) return
    if (!text.startsWith(before) || text.length - before.length > 128 || document.hidden || reduceMotion()) {
      cancel()
      return
    }
    if (typeof Highlight === 'undefined' || typeof StaticRange === 'undefined' ||
        typeof CSS === 'undefined' || !CSS.highlights || !window.requestAnimationFrame) return
    const start = performance.now()
    // 每批沿用开始时的显影档位，切屏时已变亮的字不会突然变暗。
    const delta = text.slice(before.length)
    const range = tailRange(root.current, delta)
    const ink: Ink = { start, steps: frames.budget.inkSteps(start), delta, range }
    if (range) {
      ink.shade = 0
      ink.clear = paint(range, 0)
    }
    pending.current.add(ink)
    frames.add(tick)
  }, [text, frames, root, tick, cancel])
}
