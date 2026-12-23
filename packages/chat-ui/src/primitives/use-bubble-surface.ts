import { useContext, useLayoutEffect, useRef } from 'react'
import { ListMotion, motionIntensity, reduceMotion, springStep } from '../chat/stream-motion.js'

/** 仅移动背景下沿，正文、选区与滚动高度始终使用自然排版。 */
export function useBubbleSurface(active: boolean) {
  const surface = useRef<HTMLDivElement>(null)
  const motion = useContext(ListMotion)
  useLayoutEffect(() => {
    const layer = surface.current
    const box = layer?.parentElement
    if (!active || !box || !layer || typeof ResizeObserver === 'undefined' || !window.requestAnimationFrame) return
    let height = 0
    let width = 0
    let offset = 0
    let growth = 0
    let velocity = 0
    let time = 0
    let frame: number | null = null
    // 仅缩放独立背景层，避免每帧改 bottom 触发布局。
    const paint = () => {
      layer.style.transform = `scaleY(${1 - offset / height})`
    }
    const reset = () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      frame = null
      velocity = offset = 0
      layer.style.removeProperty('transform')
    }
    const tick = (now: number) => {
      frame = null
      if (document.hidden || reduceMotion()) return reset()
      const pressure = Math.max(growth, motionIntensity(motion, now))
      const step = springStep(offset, velocity, now - time, 34 + pressure * 22)
      time = now
      offset -= step.delta
      velocity = step.velocity
      if (offset === 0) return reset()
      paint()
      frame = window.requestAnimationFrame(tick)
    }
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const size = entry.borderBoxSize?.[0]
      const nextHeight = size?.blockSize ?? entry.contentRect.height
      const nextWidth = size?.inlineSize ?? entry.contentRect.width
      const change = nextHeight - height
      const instant = !height || nextHeight <= 9 || nextWidth !== width || document.hidden || reduceMotion()
      height = nextHeight
      width = nextWidth
      if (instant) return reset()
      if (Math.abs(change) < 1) return
      // 大卡片突增时限制边框滞后量，避免下沿扫过正文。
      growth = Math.min(1, Math.abs(change) / 120)
      offset = Math.min(9, Math.max(-5, offset + change))
      paint()
      if (frame === null) {
        time = performance.now()
        frame = window.requestAnimationFrame(tick)
      }
    })
    observer.observe(box)
    return () => {
      observer.disconnect()
      reset()
    }
  }, [active, motion])
  return surface
}
