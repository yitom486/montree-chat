import { expect, it } from 'vitest'
import { followStep, motionIntensity, springStep } from './stream-motion.js'

it('弹簧跨刷新率收敛，换向不越界，连续换行保留速度', () => {
  const simulate = (hz: number) => {
    let distance = 120
    let velocity = 0
    for (let i = 0; i < hz / 10; i++) {
      const result = springStep(distance, velocity, 1000 / hz, 24)
      expect(result.delta).toBeGreaterThan(0)
      expect(result.delta).toBeLessThanOrEqual(distance)
      distance -= result.delta
      velocity = result.velocity
    }
    expect(springStep(distance + 24, velocity, 16, 24).delta).toBeGreaterThan(springStep(distance + 24, 0, 16, 24).delta)
    expect(springStep(-5, velocity, 16, 24).delta).toBeLessThan(0)
    return distance
  }
  expect(simulate(60)).toBeCloseTo(simulate(120), 5)
  expect(springStep(10, 1000, 500, 30)).toEqual({ delta: 10, velocity: 0 })
})

it('每个列表独立读取速度，过期后自动回落', () => {
  const signal = { intensity: 0.8, updatedAt: 0 }
  expect(motionIntensity(signal, 50)).toBe(0.8)
  expect(motionIntensity(null, 50)).toBe(0)
  expect(motionIntensity(signal, 300)).toBe(0)
})

it('高卡片展开限制第一帧位移，持续增长时能追上且不越过底部', () => {
  const step = followStep(480, 0, 16, 600, 0.5)
  expect(step.delta).toBeLessThan(24)
  let top = 0
  let velocity = 0
  for (let i = 0; i < 90; i++) {
    const target = 480 + Math.min(10, Math.floor(i / 3)) * 24
    const next = followStep(target - top, velocity, 1000 / 60, 600, 0.5)
    top += next.delta
    velocity = next.velocity
    expect(top).toBeLessThanOrEqual(target)
  }
  expect(top).toBe(720)
})
