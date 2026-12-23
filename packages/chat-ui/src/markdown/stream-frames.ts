import { normalizeFps } from './stream-animation.js'

/** 只采集连续请求的 rAF 时间戳。采样不创建定时器，也不把闲置时间当作掉帧。 */
export class FrameBudget {
  private previous: number | null = null
  private intervals: number[] = []
  private hz = 60
  private slowCommits = 0
  private recoverAt = 0
  private stride = 1

  get fps() { return this.hz }
  get frameMs() { return 1000 / this.hz }

  idle() {
    this.previous = null
  }

  sample(timestamp: number) {
    const previous = this.previous
    this.previous = timestamp
    if (previous === null) return
    const interval = timestamp - previous
    if (interval < 2 || interval > 50) return
    this.intervals.push(interval)
    if (this.intervals.length < 12) return
    // 去掉两端偶发卡顿和过短帧，避免单帧丢失导致频繁切档。
    const sorted = this.intervals.sort((a, b) => a - b)
    let sum = 0
    for (let i = 2; i < 10; i++) sum += sorted[i]!
    this.intervals.length = 0
    const fps = 8000 / sum
    if (Math.abs(fps - this.hz) < this.hz * 0.09) return
    const next = normalizeFps(fps)
    if (next === this.hz) return
    this.hz = next
    this.slowCommits = 0
    this.recoverAt = 0
  }

  recordCommit(duration: number, now: number) {
    if (duration <= this.frameMs) {
      this.slowCommits = 0
      return
    }
    // 一次轻微超时不降档。合并为整帧倍数，负载恢复后重新跟随实际刷新率。
    if (++this.slowCommits < 2 && duration < this.frameMs * 2) return
    this.stride = Math.min(Math.ceil(this.hz / 30), Math.ceil(duration / this.frameMs))
    this.recoverAt = now + 250
  }

  minimumInterval(now: number) {
    return now < this.recoverAt ? (this.stride - 0.25) * this.frameMs : 0
  }

  inkSteps(now: number) {
    if (now < this.recoverAt || this.hz < 45) return 2
    if (this.hz < 90) return 3
    return this.hz < 120 ? 4 : 6
  }
}

type FrameJob = (now: number) => boolean

/** 同一 Markdown 尾段的吐字与显影共用一个帧请求。返回 false 的任务自动退出。 */
export class StreamFrames {
  readonly budget = new FrameBudget()
  private jobs = new Set<FrameJob>()
  private frame: number | null = null

  add(job: FrameJob) {
    this.jobs.add(job)
    if (this.frame === null) this.frame = window.requestAnimationFrame(this.tick)
  }

  remove(job: FrameJob) {
    this.jobs.delete(job)
    if (!this.jobs.size && this.frame !== null) {
      window.cancelAnimationFrame(this.frame)
      this.frame = null
      this.budget.idle()
    }
  }

  private tick = (timestamp: number) => {
    this.budget.sample(timestamp)
    // 与 ingest 同一时钟。rAF 时间戳有时早于本帧内刚刚收到的增量。
    const now = performance.now()
    for (const job of this.jobs) {
      if (!job(now)) this.jobs.delete(job)
    }
    this.frame = this.jobs.size ? window.requestAnimationFrame(this.tick) : null
    if (this.frame === null) this.budget.idle()
  }
}
