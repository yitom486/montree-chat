// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatQuotaBadge, resolveQuotaBadgeSummary, type ChatAgentQuota } from '@yitom/chat-ui'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

describe('ChatQuotaBadge', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('picks urgent bottleneck window and formats multi-group prefixes cleanly', () => {
    const quota: ChatAgentQuota = {
      status: 'warning',
      primaryWindow: { label: '5h', group: 'Gemini Models', usedPercent: 20, percentLeft: 80, windowDurationMins: 300 },
      secondaryWindow: { label: 'Weekly', group: 'Claude and GPT models', usedPercent: 92, percentLeft: 8, windowDurationMins: 10_080 },
    }
    const summary = resolveQuotaBadgeSummary(quota)
    expect(summary).toMatchObject({
      pillText: 'Claude/GPT 周 8%',
      isAlert: true,
      severity: 'warning',
    })
  })

  it('renders pill, opens popover on focus, and invokes onRefresh on click', () => {
    const onRefresh = vi.fn()
    const quota: ChatAgentQuota = {
      status: 'ok',
      account: { plan: 'Pro', email: 'user@example.com' },
      primaryWindow: { label: '5h', usedPercent: 18, percentLeft: 82, windowDurationMins: 300 },
    }
    act(() => {
      root.render(createElement(ChatQuotaBadge, { quota, onRefresh }))
    })
    const btn = container.querySelector('[data-testid="chat-quota-badge"]') as HTMLButtonElement
    expect(btn).not.toBeNull()
    expect(btn.textContent).toContain('5h 82%')

    act(() => {
      btn.click()
    })
    expect(onRefresh).toHaveBeenCalledTimes(1)

    act(() => {
      btn.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    })
    const popover = container.querySelector('[data-testid="chat-quota-popover"]')
    expect(popover).not.toBeNull()
    expect(popover?.textContent).toContain('5 小时额度')
    expect(popover?.textContent).toContain('Pro')
  })

  it('treats status=ok message-only usage neutrally while keeping unauthorized as warning alert', () => {
    const okUsage: ChatAgentQuota = {
      status: 'ok',
      message: '累计已用量: 120.5K Tokens · 估算费用: $1.20',
    }
    expect(resolveQuotaBadgeSummary(okUsage)).toEqual({
      pillText: '用量',
      isAlert: false,
      severity: 'normal',
      windows: [],
    })

    const unauthorized: ChatAgentQuota = {
      status: 'unauthorized',
      message: 'OpenCode 认证失效 (HTTP 401)，请重新登录',
    }
    expect(resolveQuotaBadgeSummary(unauthorized)).toEqual({
      pillText: '配额异常',
      isAlert: true,
      severity: 'warning',
      windows: [],
    })
  })
})
