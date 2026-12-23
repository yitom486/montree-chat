// 仅切分尚未排版的尾部。原始 Markdown 及 GenUI 的 offset 始终以完整消息为准。
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null
const wide = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}\uFF01-\uFF60]/u
const blockStart = /^\s*(?:#{1,6}|[-+*>]|\d+\.|\x60{1,3}|~{1,3})\s*$/
const groupedLine = /^\s*(?:\||\x60{3}|~{3}|\$\$)/

interface Boundary {
  end: number
  weight: number
}

function boundaries(text: string, start: number) {
  const pending = text.slice(start)
  const steps: Boundary[] = []
  let weight = 0
  let end = start
  let wordLength = 0
  const prefix = text.slice(Math.max(start - 280, 0), start)
  let line = prefix.slice(prefix.lastIndexOf('\n') + 1)
  const units = segmenter ? segmenter.segment(pending) : Array.from(pending, segment => ({ segment }))
  for (const { segment } of units) {
    end += segment.length
    weight += wide.test(segment) ? 2.5 : 1
    line = segment.endsWith('\n') ? '' : line + segment
    wordLength = /^[a-zA-Z]$/.test(segment) ? wordLength + 1 : 0
    if (wordLength > 0 && wordLength < 16 && /[a-zA-Z]/.test(text[end] ?? '')) continue
    if (line.length <= 280 && (blockStart.test(line) || groupedLine.test(line))) continue
    if (end === text.length && /[\uD800-\uDBFF]$/.test(segment)) continue
    steps.push({ end, weight })
  }
  return { steps, weight }
}

/** 一条活跃 Markdown 分段的显示进度。时间单位为 ms，速度为视觉权重/ms。 */
export class StreamPacer {
  private input: string
  private shown: number
  private steps: Boundary[] = []
  private index = 0
  private budget = 0
  private total = 0
  private lastFrame = 0
  private lastArrival = -Infinity
  private gap = 90
  private rate = 0
  private velocity = 0
  private deadline = 0

  constructor(initial: string) {
    this.input = initial
    this.shown = initial.length
  }

  get pending() { return this.shown < this.input.length }
  get length() { return this.shown }
  get lastTick() { return this.lastFrame }
  get visible() { return this.input.slice(0, this.shown) }
  get intensity() { return Math.min(1, Math.max(this.velocity / 0.45, (this.total - this.budget) / 160)) }

  append(text: string, now: number) {
    if (text === this.input) return
    if (!text.startsWith(this.input) || text.length - this.shown >= 800 || !this.input) {
      this.input = text
      this.shown = text.length
      this.steps = []
      this.total = this.budget = this.rate = this.velocity = 0
      this.lastArrival = -Infinity
      return
    }
    const elapsed = now - this.lastArrival
    const remaining = this.pending ? this.total - (this.steps[this.index - 1]?.weight ?? 0) : 0
    const carry = this.pending ? Math.max(0, this.budget - (this.total - remaining)) : 0
    if (!this.pending) this.lastFrame = now
    this.input = text
    const { steps, weight } = boundaries(text, this.shown)
    if (elapsed > 500) {
      this.gap = 90
      this.rate = Math.min(0.32, weight / this.gap)
      this.velocity = this.rate
    } else {
      const gap = Math.max(8, elapsed)
      this.gap += (gap - this.gap) * 0.3
      const instant = Math.max(0, weight - remaining) / gap
      this.rate += (instant - this.rate) * (1 - Math.exp(-gap / 180))
    }
    this.steps = steps
    this.index = 0
    this.total = weight
    this.budget = Math.min(carry, weight)
    this.lastArrival = now
    // 缓冲期限随到包间隔和未显示量伸缩，不让零星小包承担长段落的延迟。
    const backlog = weight - this.budget
    const windowMs = backlog <= 2.5 ? 40 : Math.min(350, 90 + this.gap * 0.85 + backlog * 1.8)
    this.deadline = now + windowMs
  }

  flush() {
    this.shown = this.input.length
    this.budget = this.total
  }

  tick(now: number) {
    if (!this.pending) return
    const dt = Math.max(0, now - this.lastFrame)
    this.lastFrame = now
    const cushion = Math.min(200, Math.max(60, this.gap * 1.1))
    const backlog = this.total - this.budget
    // 到达速率和实际吐字速度分开。加速较快，减速较慢，短期积压不造成瞬间跳速。
    const target = Math.max(0.04, this.rate + (backlog - this.rate * cushion) / 180)
    const tau = target > this.velocity ? 60 : 135
    this.velocity += (target - this.velocity) * (1 - Math.exp(-dt / tau))
    // 常规突发限制单帧推进，超大包或掉帧时按剩余时间追赶，避免无限积压。
    const minimum = backlog / Math.max(dt, this.deadline - now + dt, 1)
    // 缓冲即将耗尽时主动减速，给下一批数据留出衔接时间。
    const speed = Math.max(minimum, Math.min(this.velocity, 0.4, Math.max(0.045, backlog / 80)))
    this.budget = Math.min(this.total, this.budget + speed * dt)
    if (now >= Math.max(this.deadline, this.lastArrival + 200) || dt >= 250) {
      this.flush()
      return
    }
    if (now >= this.deadline) this.budget = this.total
    while (this.index < this.steps.length && this.steps[this.index]!.weight <= this.budget) {
      this.shown = this.steps[this.index++]!.end
    }
  }
}
