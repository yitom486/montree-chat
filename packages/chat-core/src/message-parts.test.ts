import { describe, expect, it } from 'vitest'
import type { MontreePresentResult } from '@yitom/contracts'
import type { ChatMessage } from './chat-message.js'
import type { AcpPlanEntry } from './plan.js'
import { splitMessage } from './message-parts.js'

let seq = 0
function msg(overrides: Partial<ChatMessage>): ChatMessage {
  seq += 1
  return {
    id: `msg-${seq}`,
    role: 'agent',
    text: '',
    createdAt: 1000 + seq,
    ...overrides,
  }
}

const PRESENT: MontreePresentResult = {
  schemaVersion: 1,
  kind: 'html-artifact',
  id: 'present-html-artifact-abcdef12',
  title: '小应用',
  html: '<p>ok</p>',
}

const PLAN_ENTRIES: AcpPlanEntry[] = [
  { content: '读第一章', status: 'completed' },
  { content: '读第二章', status: 'pending' },
]

describe('splitMessage 主块', () => {
  it('user 正文产 text part', () => {
    expect(splitMessage(msg({ role: 'user', text: '你好' }))).toEqual([{ kind: 'text', text: '你好' }])
  })

  it('agent 正文产 text part', () => {
    expect(splitMessage(msg({ role: 'agent', text: '结论' }))).toEqual([{ kind: 'text', text: '结论' }])
  })

  it('thought 产 thought part 并透传 streaming', () => {
    expect(splitMessage(msg({ role: 'thought', text: '想', streaming: true }))).toEqual([
      { kind: 'thought', text: '想', streaming: true },
    ])
    expect(splitMessage(msg({ role: 'thought', text: '想定', streaming: false }))).toEqual([
      { kind: 'thought', text: '想定', streaming: false },
    ])
  })

  it('空流式 thought 仍产 thought part（无文本门限）', () => {
    expect(splitMessage(msg({ role: 'thought', text: '', streaming: true }))).toEqual([
      { kind: 'thought', text: '', streaming: true },
    ])
  })

  it('空白正文不产 text part', () => {
    expect(splitMessage(msg({ role: 'agent', text: '   ' }))).toEqual([])
  })

  it('tool 产 tool part（整体透传）', () => {
    const m = msg({ role: 'tool', toolCallId: 'tc-1', toolTitle: 'read_text_file', toolStatus: 'completed' })
    expect(splitMessage(m)).toEqual([{ kind: 'tool', message: m }])
  })

  it('tool 正文不单独产 text part', () => {
    const parts = splitMessage(
      msg({ role: 'tool', toolCallId: 'tc-1', toolTitle: 'read', text: 'raw detail' }),
    )
    expect(parts.map((p) => p.kind)).toEqual(['tool'])
  })

  it('plan role 只产 plan part，不渲染正文', () => {
    const parts = splitMessage(
      msg({ role: 'plan', text: '忽略的正文', planEntries: PLAN_ENTRIES }),
    )
    expect(parts).toEqual([{ kind: 'plan', entries: PLAN_ENTRIES }])
  })

  it('plan role 空 planEntries 不产 part', () => {
    expect(splitMessage(msg({ role: 'plan', text: '', planEntries: [] }))).toEqual([])
  })
})

describe('splitMessage 审批与业务 parts', () => {
  it('needsApproval 为 true 时前置 approval part', () => {
    const parts = splitMessage(
      msg({ role: 'tool', toolCallId: 'tc-del', toolTitle: 'Delete', toolStatus: 'pending' }),
      { needsApproval: true },
    )
    expect(parts.map((p) => p.kind)).toEqual(['approval', 'tool'])
    expect(parts[0]).toEqual({ kind: 'approval', toolCallId: 'tc-del' })
  })

  it('toolCallId 缺失或非 tool 不产 approval part', () => {
    expect(splitMessage(msg({ role: 'tool', toolTitle: 'Delete' }), { needsApproval: true }).map((p) => p.kind)).toEqual(['tool'])
    expect(splitMessage(msg({ role: 'agent', text: 'x' }), { needsApproval: true }).map((p) => p.kind)).toEqual(['text'])
  })

  it('presentResult 与 planEntries 按序产出', () => {
    const parts = splitMessage(
      msg({ role: 'agent', text: '正文', presentResult: PRESENT, planEntries: PLAN_ENTRIES }),
    )
    expect(parts.map((p) => p.kind)).toEqual(['text', 'present', 'plan'])
  })

  it('tool 全量顺序 = approval → tool → present → plan', () => {
    const parts = splitMessage(
      msg({
        role: 'tool',
        toolCallId: 'tc-all',
        toolTitle: 'montree_present',
        toolStatus: 'pending',
        presentResult: PRESENT,
        planEntries: PLAN_ENTRIES,
      }),
      { needsApproval: true },
    )
    expect(parts.map((p) => p.kind)).toEqual(['approval', 'tool', 'present', 'plan'])
  })

  it('空数组不产 part 且不修改输入', () => {
    const input = msg({ role: 'agent', text: 'x', planEntries: [] })
    const frozen = JSON.parse(JSON.stringify(input))
    expect(splitMessage(input).map((p) => p.kind)).toEqual(['text'])
    expect(input).toEqual(frozen)
  })
})
