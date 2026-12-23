import { useCallback, useContext, useLayoutEffect, useRef, useState } from 'react'
import { ListMotion, reduceMotion } from '../chat/stream-motion.js'
import type { StreamFrames } from './stream-frames.js'
import { StreamPacer } from './stream-pacer.js'

export function usePacedText(text: string, frames: StreamFrames | null) {
  const motion = useContext(ListMotion)
  const [visible, setVisible] = useState(text)
  const pacer = useRef<StreamPacer | null>(null)
  const commitStart = useRef<number | null>(null)

  useLayoutEffect(() => {
    if (frames && commitStart.current !== null) {
      const now = performance.now()
      frames.budget.recordCommit(now - commitStart.current, now)
    }
    commitStart.current = null
  }, [visible, frames])

  const tick = useCallback((now: number) => {
    const current = pacer.current
    if (!current?.pending || !frames) return false
    if (now - current.lastTick < frames.budget.minimumInterval(now)) return true
    const before = current.length
    current.tick(now)
    if (before !== current.length) {
      if (motion) {
        motion.updatedAt = now
        motion.intensity = current.intensity
      }
      commitStart.current = now
      setVisible(current.visible)
    }
    return current.pending
  }, [frames, motion])

  useLayoutEffect(() => {
    if (!frames || !window.requestAnimationFrame) return
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const flush = () => {
      frames.remove(tick)
      const current = pacer.current
      if (current?.pending) {
        current.flush()
        setVisible(current.visible)
      }
    }
    document.addEventListener('visibilitychange', flush)
    preference?.addEventListener?.('change', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      preference?.removeEventListener?.('change', flush)
      frames.remove(tick)
      pacer.current = null
    }
  }, [frames, tick])

  useLayoutEffect(() => {
    if (!frames || !window.requestAnimationFrame) return
    if (!pacer.current || document.hidden || reduceMotion()) {
      frames.remove(tick)
      pacer.current = new StreamPacer(text)
      setVisible(text)
      return
    }
    const current = pacer.current
    current.append(text, performance.now())
    if (current.pending) frames.add(tick)
    else {
      frames.remove(tick)
      setVisible(current.visible)
    }
  }, [text, frames, tick])

  // 回合结束、停止、内容替换和快照恢复均不能短暂显示旧文本。
  const supported = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
  return frames && supported && text.startsWith(visible) ? visible : text
}
