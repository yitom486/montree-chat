import { describe, expect, it } from 'vitest'
import type { ChatMessage } from './chat-message.js'
import {
  linkPlanEntriesToMessages,
  parseAcpPlanEntries,
  summarizePlanDetails,
  summarizePlanProgress,
} from './plan.js'

describe('parseAcpPlanEntries', () => {
  it('parses v1 flat plan entries', () => {
    const entries = parseAcpPlanEntries({
      sessionUpdate: 'plan',
      entries: [
        { content: '分析代码', priority: 'high', status: 'in_progress' },
        { content: '写测试', priority: 'medium', status: 'pending' },
      ],
    })
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({ content: '分析代码', status: 'in_progress' })
  })

  it('parses v2 plan_update nested plan.entries', () => {
    const entries = parseAcpPlanEntries({
      sessionUpdate: 'plan_update',
      plan: {
        type: 'items',
        planId: 'main',
        entries: [{ content: 'Step A', status: 'completed' }],
      },
    })
    expect(entries).toEqual([{ content: 'Step A', priority: undefined, status: 'completed' }])
  })

  it('ignores invalid rows', () => {
    expect(parseAcpPlanEntries({ entries: [{ content: '' }, null, 1] })).toEqual([])
  })
})

describe('summarizePlanProgress', () => {
  it('counts statuses', () => {
    const summary = summarizePlanProgress([
      { content: 'a', status: 'completed' },
      { content: 'b', status: 'in_progress' },
      { content: 'c', status: 'pending' },
    ])
    expect(summary).toEqual({ total: 3, completed: 1, inProgress: 1, active: true })
  })
})

describe('extended task orchestration fields & linking', () => {
  it('parses camelCase and snake_case orchestration metadata', () => {
    const entries = parseAcpPlanEntries({
      entries: [
        {
          id: 'step-1',
          content: '拉取指标',
          status: 'completed',
          tool_call_ids: ['call-1'],
        },
        {
          stepId: 'step-2',
          content: '生成分析卡',
          status: 'blocked',
          depends_on: ['step-1', 'step-0'],
          presentResultIds: ['present-gen-ui-1'],
          approval_request_id: 'req-9',
          detail: '等待确认后写入',
        },
      ],
    })
    expect(entries).toEqual([
      {
        id: 'step-1',
        content: '拉取指标',
        priority: undefined,
        status: 'completed',
        toolCallIds: ['call-1'],
      },
      {
        id: 'step-2',
        content: '生成分析卡',
        priority: undefined,
        status: 'blocked',
        dependsOn: ['step-1', 'step-0'],
        presentResultIds: ['present-gen-ui-1'],
        approvalRequestId: 'req-9',
        detail: '等待确认后写入',
      },
    ])
    expect(summarizePlanDetails(entries)).toEqual({
      total: 2,
      completed: 1,
      inProgress: 0,
      pending: 0,
      failed: 0,
      blocked: 1,
      skipped: 0,
      active: false,
    })
  })

  it('links plan steps to tool calls, artifacts, and unresolved dependencies', () => {
    const messages: ChatMessage[] = [
      {
        id: 'm1',
        role: 'tool',
        text: '',
        createdAt: 1000,
        toolCallId: 'call-1',
        toolTitle: 'query_metrics',
        toolStatus: 'completed',
        presentResult: {
          schemaVersion: 1,
          kind: 'html-artifact',
          id: 'art-1',
          title: '指标图表',
          html: '<p>ok</p>',
        },
      },
    ]
    const linked = linkPlanEntriesToMessages(
      [
        { id: 's1', content: '收集数据', status: 'completed', toolCallIds: ['call-1'] },
        {
          id: 's2',
          content: '生成图表',
          status: 'pending',
          dependsOn: ['s1', 'missing-step'],
          presentResultIds: ['art-1'],
        },
      ],
      messages,
    )
    expect(linked[0]?.linkedTools.map((m) => m.id)).toEqual(['m1'])
    expect(linked[0]?.blockedBy).toEqual([])
    expect(linked[1]?.linkedArtifacts.map((m) => m.id)).toEqual(['m1'])
    expect(linked[1]?.blockedBy).toEqual(['missing-step'])
  })
})
