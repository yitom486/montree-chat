import { describe, expect, it } from 'vitest'
import { planInlinePresent, splitInlinePresent } from './inline-present.js'
import type { ChatMessage } from './chat-message.js'

const fence = (id = 'chart-1') => ['```montree-present', id, '```'].join('\n')
const msg = (id: string, role: ChatMessage['role'], text = ''): ChatMessage => ({ id, role, text, createdAt: 1 })
const tool: ChatMessage = { ...msg('tool-1', 'tool'), toolCallId: 'call-1', toolStatus: 'completed',
  toolContentText: JSON.stringify({ schemaVersion: 1, kind: 'html-artifact', id: 'chart-1', title: '图', html: '<button>点我</button>' }) }
const user = msg('u', 'user')
const answer = msg('a', 'agent', '解释前文\n\n' + fence() + '\n解释后文')
const plan = (messages: ChatMessage[], visible = messages.map(m => m.id)) => planInlinePresent(messages, new Set(visible))

describe('inline present placement', () => {
  it('splits paragraph/component/paragraph with stable source offsets', () => {
    const parts = splitInlinePresent(answer.text)
    expect(parts.map(p => p.kind)).toEqual(['markdown', 'present', 'markdown'])
    expect(parts[0]).toMatchObject({ text: '解释前文\n\n', offset: 0 })
    expect(parts[1]).toMatchObject({ reference: 'chart-1' })
    expect(parts[2]).toMatchObject({ text: '解释后文' })
  })
  it('ignores quoted examples, ordinary fences and incomplete references', () => {
    for (const text of ['````md\n' + fence() + '\n````', '> ' + fence().replaceAll('\n', '\n> '), '```montree-present\nchart-1', fence('bad id')]) {
      expect(splitInlinePresent(text).every(p => p.kind === 'markdown')).toBe(true)
    }
    expect(splitInlinePresent(fence().replaceAll('```', '~~~'))[0]?.kind).toBe('present')
  })
  it('places validated prior result once and preserves original data', () => {
    const result = plan([user, tool, answer])
    expect([...result.slotsByMessage.get('a')!.values()][0]?.message?.presentResult?.id).toBe('chart-1')
    expect([...result.claimedToolIds]).toEqual(['tool-1'])
    expect(tool.presentResult).toBeUndefined()
  })
  it('places closed fence immediately during streaming once tool completed, but guards unclosed fence, running tool and pagination', () => {
    const streamingReady = plan([user, tool, { ...answer, streaming: true }])
    expect([...streamingReady.claimedToolIds]).toEqual(['tool-1'])
    const readySlot = [...streamingReady.slotsByMessage.get('a')!.values()][0]
    expect(readySlot?.state).toBe('ready')
    expect(readySlot?.message?.presentResult?.id).toBe('chart-1')

    const unclosedAnswer: ChatMessage = { ...answer, streaming: true, text: '前文\n```montree-present\nchart-1' }
    expect(plan([user, tool, unclosedAnswer]).claimedToolIds.size).toBe(0)

    const runningTool: ChatMessage = { ...tool, toolStatus: 'in_progress', streaming: true }
    expect(plan([user, runningTool, { ...answer, streaming: true }]).claimedToolIds.size).toBe(0)

    expect(plan([user, tool, answer], ['tool-1']).claimedToolIds.size).toBe(0)
  })
  it('rejects cross-turn, future, failed and malformed result references', () => {
    for (const messages of [[tool, user, answer], [user, answer, tool], [user, { ...tool, toolStatus: 'failed' }, answer], [user, { ...tool, toolContentText: '{}' }, answer]]) {
      const result = plan(messages)
      expect(result.claimedToolIds.size).toBe(0)
      expect([...result.slotsByMessage.get('a')!.values()][0]?.state).toBe('unavailable')
    }
  })
  it('deduplicates repeated references and tool-call aliases', () => {
    const result = plan([user, tool, { ...answer, text: fence() + '\n' + fence('call-1') }, msg('a2', 'agent', fence())])
    expect([...result.slotsByMessage.get('a')!.values()].map(s => s.state)).toEqual(['ready', 'duplicate'])
    expect([...result.slotsByMessage.get('a2')!.values()][0]?.state).toBe('duplicate')
  })
  it('auto-attaches unclaimed MontreePresentResult to the turn main assistant reply', () => {
    const plainAnswer = msg('a-plain', 'agent', '这是本回合的主回答正文。')
    const result = plan([user, tool, plainAnswer])
    expect(result.attachedByMessage.get('a-plain')?.map(m => m.id)).toEqual(['tool-1'])
    expect(result.attachedByMessage.get('a-plain')?.[0]?.presentResult?.id).toBe('chart-1')
    expect([...result.claimedToolIds]).toEqual(['tool-1'])
    // 流式输出中或无完成主回答时不提前抢占
    const streamingPlan = plan([user, tool, { ...plainAnswer, streaming: true }])
    expect(streamingPlan.attachedByMessage.size).toBe(0)
    expect(streamingPlan.claimedToolIds.size).toBe(0)
  })
  it('embeds montree_generate_diagram via diagramId fence and strips wrapper headers', () => {
    const diagTool: ChatMessage = {
      ...msg('tool-diag', 'tool'),
      toolCallId: 'call-diag',
      toolTitle: 'montree_generate_diagram',
      toolStatus: 'completed',
      toolContentText: JSON.stringify({ diagramId: 'diag-1', diagramType: 'flowchart', title: '流程', mermaidCode: 'graph TD; A-->B' }),
    }
    const diagAnswer = msg('a-diag', 'agent', '看流程图：\n\n' + fence('diag-1'))
    const diagPlan = plan([user, diagTool, diagAnswer])
    expect([...diagPlan.slotsByMessage.get('a-diag')!.values()][0]).toMatchObject({ state: 'ready', message: diagTool })
    expect([...diagPlan.claimedToolIds]).toEqual(['tool-diag'])

    const wrappedTool: ChatMessage = {
      ...msg('tool-wrapped', 'tool'),
      toolCallId: 'call-wrapped',
      toolStatus: 'completed',
      toolContentText: `Created At: 2026-12-05\nCompleted At: 2026-12-05\n${JSON.stringify({ schemaVersion: 1, kind: 'gen-ui', id: 'gen-1', title: '卡', spec: { root: 'r', elements: { r: { type: 'Text', props: { content: 'hi' } } } } })}`,
    }
    const wrappedAnswer = msg('a-wrapped', 'agent', '汇总如下：')
    const wrappedPlan = plan([user, wrappedTool, wrappedAnswer])
    expect(wrappedPlan.attachedByMessage.get('a-wrapped')?.[0]?.presentResult?.id).toBe('gen-1')
  })
})
