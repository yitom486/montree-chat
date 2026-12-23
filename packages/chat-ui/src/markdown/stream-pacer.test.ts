import { describe, expect, it } from 'vitest'
import { StreamPacer } from './stream-pacer.js'

describe('默认聊天 Markdown 吐字', () => {
  it('60Hz 连续突发时均匀推进，不在两批间连续停顿', () => {
    const pacer = new StreamPacer('初')
    const sizes = [4, 6, 5, 46, 3, 6, 4, 28]
    const gaps = [140, 170, 410, 230, 155, 190, 320, 210]
    let text = '初'
    let arrival = 0
    let batch = 0
    let previous = 0
    let peak = 0
    const intervals: number[] = []
    for (let frame = 0; frame < 450; frame++) {
      const time = frame * 1000 / 60
      if (time >= arrival && batch < 32) {
        text += '字'.repeat(sizes[batch % sizes.length]!)
        pacer.append(text, arrival)
        arrival += gaps[batch++ % gaps.length]!
      }
      const before = pacer.length
      pacer.tick(time)
      if (pacer.length > before) {
        intervals.push(time - previous)
        peak = Math.max(peak, pacer.length - before)
        previous = time
      }
    }
    intervals.sort((a, b) => a - b)
    expect(pacer.visible).toBe(text)
    expect(peak).toBeLessThanOrEqual(3)
    expect(intervals[Math.floor(intervals.length * .95)]).toBeLessThan(52)
  })

  it('到达节奏稳定时，单字无需等待长缓冲', () => {
    const pacer = new StreamPacer('首')
    pacer.append('首字', 0)
    pacer.tick(50)
    expect(pacer.visible).toBe('首字')
  })

  it('存量立即显示，突发追加分帧单调前进，断流不遗留尾字', () => {
    const pacer = new StreamPacer('原文')
    const full = '原文' + '突发'.repeat(75)
    expect(pacer.visible).toBe('原文')
    pacer.append(full, 0)
    const sizes = new Set<number>()
    // 150 字突发允许使用完整的 350ms 缓冲，不能在原 200ms 期限一次跳完。
    for (let time = 16; time <= 352; time += 16) {
      const previous = pacer.visible
      pacer.tick(time)
      expect(pacer.visible.startsWith(previous)).toBe(true)
      expect(full.startsWith(pacer.visible)).toBe(true)
      expect(pacer.length - previous.length).toBeLessThanOrEqual(8)
      sizes.add(pacer.visible.length)
    }
    expect(sizes.size).toBeGreaterThan(18)
    expect(pacer.pending).toBe(false)
    expect(pacer.visible).toBe(full)
  })

  it('连续小包不因重置时钟而饿死，中文、短单词和组合 emoji 安全切分', () => {
    const pacer = new StreamPacer('前缀')
    const phrase = '中文Chat👩🏽‍💻'
    let text = '前缀'
    for (let time = 0; time < 500; time += 10) {
      if (time % 50 === 0) text += phrase
      pacer.append(text, time)
      pacer.tick(time)
      expect(pacer.visible).toMatch(/^前缀(?:中文Chat👩🏽‍💻)*(?:中|中文|中文Chat)?$/u)
    }
    expect(pacer.visible.length).toBeGreaterThan(text.length / 2)
    pacer.tick(800)
    expect(pacer.visible).toBe(text)
  })

  it('表格和围栏按行显示，未闭合尾行超时释放', () => {
    for (const line of ['| 一 | 二 |', '\x60\x60\x60typescript', '### ']) {
      const pacer = new StreamPacer('正文\n')
      pacer.append('正文\n' + line, 0)
      pacer.tick(170)
      expect(pacer.visible).toBe('正文\n')
      pacer.tick(230)
      expect(pacer.visible).toBe('正文\n' + line)
    }
  })

  it('完整快照与非追加改写即时替换，不回播旧尾段', () => {
    const pacer = new StreamPacer('开头')
    pacer.append('开头不会出现的结尾', 0)
    pacer.append('完全不同', 10)
    expect(pacer.visible).toBe('完全不同')
    pacer.append('完全不同' + 'x'.repeat(800), 20)
    expect(pacer.pending).toBe(false)
    pacer.append('完', 25)
    expect(pacer.visible).toBe('完')
  })
})
