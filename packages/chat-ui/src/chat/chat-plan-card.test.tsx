// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AcpPlanEntry, ChatMessage } from '@yitom/chat-core'
import { ChatMessageBubble } from './agent-message-bubble.js'
import { ChatPlanCard } from './chat-plan-card.js'
import { ChatUiProvider } from './chat-ui-context.js'

describe('ChatPlanCard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })

  it('returns null when entries is empty', () => {
    act(() => {
      root.render(createElement(ChatPlanCard, { entries: [] }))
    })
    expect(container.querySelector('[data-testid="chat-plan-card"]')).toBeNull()
  })

  it('renders progress, dependencies, linked tools/artifacts, and triggers step actions', () => {
    const entries: AcpPlanEntry[] = [
      {
        id: 'step-1',
        content: '拉取性能日志',
        status: 'completed',
        priority: 'high',
        toolCallIds: ['call-1'],
      },
      {
        id: 'step-2',
        content: '渲染诊断面板',
        status: 'failed',
        dependsOn: ['step-1', 'step-missing'],
        presentResultIds: ['art-1'],
        approvalRequestId: 'perm-7',
        detail: '缺少样本时间范围',
      },
      {
        id: 'step-3',
        content: '导出报告',
        status: 'pending',
      },
    ]
    const messages: ChatMessage[] = [
      {
        id: 'm-tool',
        role: 'tool',
        text: '',
        createdAt: 1000,
        toolCallId: 'call-1',
        toolTitle: 'fetch_logs',
        toolStatus: 'completed',
      },
      {
        id: 'm-art',
        role: 'tool',
        text: '',
        createdAt: 1001,
        toolCallId: 'call-2',
        toolTitle: 'montree_present',
        toolStatus: 'completed',
        presentResult: {
          schemaVersion: 1,
          kind: 'html-artifact',
          id: 'art-1',
          title: '延迟分布图',
          html: '<p>ok</p>',
        },
      },
    ]
    const onStepAction = vi.fn()
    const onSelectTool = vi.fn()
    const onSelectArtifact = vi.fn()

    act(() => {
      root.render(
        createElement(ChatPlanCard, {
          title: '排查执行计划',
          entries,
          messages,
          onStepAction,
          onSelectTool,
          onSelectArtifact,
        }),
      )
    })

    const card = container.querySelector('[data-testid="chat-plan-card"]')!
    expect(card.textContent).toContain('排查执行计划')
    expect(card.textContent).toContain('1/3 已完成')
    expect(card.textContent).toContain('存在异常')
    expect(card.textContent).toContain('待审批')
    expect(card.textContent).toContain('依赖 step-missing')
    expect(card.textContent).toContain('缺少样本时间范围')

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="chat-plan-tool-link"]')?.click()
    })
    expect(onSelectTool).toHaveBeenCalledWith(messages[0], entries[0])

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="chat-plan-artifact-link"]')?.click()
    })
    expect(onSelectArtifact).toHaveBeenCalledWith(messages[1], entries[1])

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="chat-plan-action-retry"]')?.click()
    })
    expect(onStepAction).toHaveBeenCalledWith('retry', entries[1], 1)

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="chat-plan-action-run"]')?.click()
    })
    expect(onStepAction).toHaveBeenCalledWith('run', entries[2], 2)

    // Collapse / expand toggle
    const toggleBtn = container.querySelector<HTMLButtonElement>('button[aria-expanded]')!
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true')
    act(() => {
      toggleBtn.click()
    })
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false')
    expect(container.querySelectorAll('[data-testid="chat-plan-step"]')).toHaveLength(0)
  })

  it('uses ChatPlanCard by default for role=plan in ChatMessageBubble and respects renderPlanCard override', () => {
    const planMsg: ChatMessage = {
      id: 'p1',
      role: 'plan',
      text: '默认任务计划',
      createdAt: 1000,
      planEntries: [{ id: 's1', content: '步骤 A', status: 'in_progress' }],
    }

    act(() => {
      root.render(
        createElement(ChatMessageBubble, {
          message: planMsg,
          pendingPermission: null,
        }),
      )
    })
    expect(container.querySelector('[data-testid="chat-plan-card"]')?.textContent).toContain('步骤 A')

    act(() => {
      root.render(
        createElement(ChatMessageBubble, {
          message: planMsg,
          pendingPermission: null,
          renderPlanCard: (msg) => createElement('div', { 'data-testid': 'custom-plan' }, msg.text),
        }),
      )
    })
    expect(container.querySelector('[data-testid="chat-plan-card"]')).toBeNull()
    expect(container.querySelector('[data-testid="custom-plan"]')?.textContent).toBe('默认任务计划')
  })

  it('renders ACP v1 PlanMarkdown with clickable filePath when entries are empty', () => {
    const onOpenLocation = vi.fn()
    act(() => {
      root.render(
        createElement(ChatUiProvider, {
          value: { onOpenLocation },
          children: createElement(ChatPlanCard, {
            entries: [],
            title: 'Markdown 计划',
            markdown: '## 阶段 1\n- 完成终端视图',
            filePath: '/workspace/PLAN.md',
          }),
        }),
      )
    })
    const card = container.querySelector('[data-testid="chat-plan-card"]')!
    expect(card).not.toBeNull()
    expect(card.textContent).toContain('Markdown 计划')
    expect(card.textContent).toContain('完成终端视图')
    const fileBtn = card.querySelector<HTMLButtonElement>('[data-testid="chat-plan-file-link"]')
    expect(fileBtn?.textContent).toContain('PLAN.md')
    expect(fileBtn?.getAttribute('title')).toBe('/workspace/PLAN.md')
    act(() => {
      fileBtn?.click()
    })
    expect(onOpenLocation).toHaveBeenCalledWith({ path: '/workspace/PLAN.md' })
  })
})
