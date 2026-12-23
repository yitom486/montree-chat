import { describe, expect, it } from 'vitest'
import { FrameBudget } from './stream-frames.js'

function sample(budget: FrameBudget, hz: number, from = 0) {
  for (let frame = 1; frame <= 24; frame++) {
    budget.sample(from + frame * 1000 / hz)
  }
  return from + 24 * 1000 / hz
}

describe('流式正文自适应帧预算', () => {
  it.each([[30, 2], [60, 3], [75, 3], [90, 4], [120, 6], [144, 6], [165, 6], [240, 6]])(
    '%i Hz 下平滑选择显影档位',
    (hz, steps) => {
      const budget = new FrameBudget()
      budget.sample(0)
      const time = sample(budget, hz)
      expect(budget.fps).toBe(hz)
      expect(budget.inkSteps(time)).toBe(steps)
      expect(budget.minimumInterval(time)).toBe(0)
    },
  )

  it('跨屏重新估计，忽略空闲、短时抖动和单次丢帧', () => {
    const budget = new FrameBudget()
    budget.sample(0)
    let time = sample(budget, 165)
    for (let i = 0; i < 12; i++) {
      time += (i === 4 ? 3 : 1) * 1000 / 165 + (i % 2 ? 0.2 : -0.2)
      budget.sample(time)
    }
    expect(budget.fps).toBe(165)
    budget.idle()
    budget.sample(time += 10000)
    expect(budget.fps).toBe(165)
    time = sample(budget, 60, time)
    expect(budget.fps).toBe(60)
    sample(budget, 120, time)
    expect(budget.fps).toBe(120)
  })

  it('同一 10ms 提交在 60Hz 保持原速，在 120Hz 持续超时后才合并，恢复后自动退出', () => {
    for (const hz of [60, 120]) {
      const budget = new FrameBudget()
      const time = sample(budget, hz)
      budget.recordCommit(10, time)
      expect(budget.minimumInterval(time)).toBe(0)
      budget.recordCommit(10, time + 12)
      if (hz === 120) {
        expect(budget.minimumInterval(time + 12)).toBeGreaterThan(1000 / hz)
        expect(budget.minimumInterval(time + 12)).toBeLessThan(2000 / hz)
        expect(budget.inkSteps(time + 12)).toBe(2)
      } else {
        expect(budget.minimumInterval(time + 12)).toBe(0)
      }
      expect(budget.minimumInterval(time + 300)).toBe(0)
      expect(budget.inkSteps(time + 300)).toBe(hz === 120 ? 6 : 3)
    }
  })
})
