import { useLayoutEffect, useMemo, type RefObject } from 'react'
import { followStep, motionIntensity, reduceMotion } from './stream-motion.js'

export function useStreamFollow(
  threadId: string,
  viewport: RefObject<HTMLDivElement | null>,
  content: RefObject<HTMLDivElement | null>,
  pinned: RefObject<boolean>,
  paused: RefObject<boolean>,
  streaming: RefObject<boolean>,
) {
  const motion = useMemo(() => ({ intensity: 0, updatedAt: -Infinity }), [threadId])
  const supported = typeof ResizeObserver !== 'undefined' && typeof window !== 'undefined' && !!window.requestAnimationFrame
  useLayoutEffect(() => {
    const el = viewport.current
    const body = content.current
    if (!supported || !el || !body) return
    let frame: number | null = null
    let velocity = 0
    let lastTime = 0
    let lastTop = 0
    let width = 0
    let height = 0
    let target = 0
    const cancel = () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      frame = null
      velocity = 0
    }
    const canFollow = () => pinned.current && !paused.current &&
      !(document.activeElement?.tagName === 'IFRAME' && el.contains(document.activeElement))
    const tick = (now: number) => {
      frame = null
      if (!canFollow()) return cancel()
      const top = el.scrollTop
      if (top < lastTop - 1.5) return cancel()
      const distance = target - top
      if (distance <= 2 || reduceMotion() || document.hidden) {
        if (distance > 0) el.scrollTop = target
        return cancel()
      }
      // 累积不足一个设备像素的余量，避免高刷屏靠近目标时停住。
      if (Math.abs(top - lastTop) > 1.5) lastTop = top
      const step = followStep(target - lastTop, velocity, now - lastTime, height, motionIntensity(motion, now))
      lastTime = now
      velocity = step.velocity
      lastTop += step.delta
      el.scrollTop = lastTop
      frame = window.requestAnimationFrame(tick)
    }
    const observer = new ResizeObserver(() => {
      const nextWidth = el.clientWidth
      const nextHeight = el.clientHeight
      const resized = width !== nextWidth || height !== nextHeight
      width = nextWidth
      height = nextHeight
      if (!canFollow() || !height) return cancel()
      // 视口或正文尺寸变化时刷新目标，动画期间只读取滚动位置以识别用户上翻。
      target = el.scrollHeight - height
      const top = el.scrollTop
      const distance = target - top
      if (distance <= 0) return cancel()
      if (resized || (!streaming.current && frame === null) || distance <= 4 || reduceMotion() || document.hidden) {
        cancel()
        el.scrollTop = target
        return
      }
      if (frame !== null) return
      lastTime = performance.now()
      lastTop = top
      frame = window.requestAnimationFrame(tick)
    })
    observer.observe(body)
    observer.observe(el)
    return () => {
      cancel()
      observer.disconnect()
    }
  }, [viewport, content, pinned, paused, streaming, motion, supported])
  return { motion, supported }
}
