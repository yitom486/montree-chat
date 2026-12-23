import { createContext } from 'react'

// 只在默认气泡内启用。独立 ChatMarkdown 和宿主插槽仍自行决定动画。
export const PaceMarkdown = createContext(false)
export interface StreamMotion {
  intensity: number
  updatedAt: number
}
export const ListMotion = createContext<StreamMotion | null>(null)

export function motionIntensity(signal: StreamMotion | null, now: number) {
  return signal && now - signal.updatedAt < 250 ? signal.intensity : 0
}

// 临界阻尼的解析解。目标变更时沿用同向速度，限制初速避免过冲。
export function springStep(distance: number, velocity: number, elapsedMs: number, omega: number) {
  const dt = Math.max(0, elapsedMs) / 1000
  const speed = Math.max(0, Math.min(velocity * Math.sign(distance), omega * Math.abs(distance)))
  const decay = Math.exp(-omega * dt)
  const k = omega * Math.abs(distance) - speed
  const remaining = (Math.abs(distance) + k * dt) * decay
  if (remaining < 0.5) return { delta: distance, velocity: 0 }
  return {
    delta: distance - Math.sign(distance) * remaining,
    velocity: Math.sign(distance) * (speed + omega * k * dt) * decay,
  }
}

/** 视口距离用 CSS 像素，速度用像素/秒。大于一屏的跳变逐步提高上限。 */
export function followStep(distance: number, velocity: number, elapsedMs: number, height: number, intensity: number) {
  const pressure = Math.max(intensity, Math.min(1, distance / Math.max(1, height)))
  const step = springStep(distance, velocity, elapsedMs, 20 + 16 * pressure)
  const cap = Math.max(720, height * 1.35) + 520 * pressure + 3 * Math.max(0, distance - height)
  return {
    delta: Math.min(step.delta, cap * Math.max(0, elapsedMs) / 1000),
    velocity: Math.min(step.velocity, cap),
  }
}

export function reduceMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}
