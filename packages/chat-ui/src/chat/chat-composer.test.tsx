// @vitest-environment happy-dom
// `ChatComposer` 形态与键盘语义：Enter 发送、Shift+Enter 换行、IME 不误发、停止按钮。
import { act, createElement, createRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatComposer, type ChatComposerHandle } from '@yitom/chat-ui'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

function Harness({ onSubmit, running = false, onStop }: {
  onSubmit: (value: string) => void | boolean
  running?: boolean
  onStop?: () => void
}) {
  const [value, setValue] = useState('')
  return createElement(ChatComposer, {
    value,
    onValueChange: setValue,
    onSubmit,
    running,
    ...(onStop ? { onStop } : {}),
  })
}

describe('ChatComposer 输入区', () => {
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

  function textarea(): HTMLTextAreaElement {
    const el = container.querySelector('textarea')
    if (!(el instanceof HTMLTextAreaElement)) throw new Error('textarea 缺失')
    return el
  }

  async function type(value: string) {
    await act(async () => {
      const el = textarea()
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set
      setter?.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  function press(key: string, init: KeyboardEventInit = {}) {
    textarea().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  }

  it('Enter 发送并清空草稿', async () => {
    const onSubmit = vi.fn()
    await act(async () => {
      root.render(createElement(Harness, { onSubmit }))
    })
    await type('你好')
    await act(async () => {
      press('Enter')
    })
    expect(onSubmit).toHaveBeenCalledWith('你好')
    expect(textarea().value).toBe('')
  })

  it('Shift+Enter 换行不发送', async () => {
    const onSubmit = vi.fn()
    await act(async () => {
      root.render(createElement(Harness, { onSubmit }))
    })
    await type('第一行')
    await act(async () => {
      press('Enter', { shiftKey: true })
    })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('输入法组合中 Enter 不发送', async () => {
    const onSubmit = vi.fn()
    await act(async () => {
      root.render(createElement(Harness, { onSubmit }))
    })
    await type('にほんご')
    await act(async () => {
      press('Enter', { isComposing: true })
    })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('空白草稿不可发送', async () => {
    const onSubmit = vi.fn()
    await act(async () => {
      root.render(createElement(Harness, { onSubmit }))
    })
    const send = container.querySelector('button[aria-label="发送"]') as HTMLButtonElement
    expect(send.disabled).toBe(true)
  })

  it('运行中显示停止并回调 onStop', async () => {
    const onStop = vi.fn()
    await act(async () => {
      root.render(createElement(Harness, { onSubmit: () => {}, running: true, onStop }))
    })
    const stop = container.querySelector('button[aria-label="停止生成"]') as HTMLButtonElement
    expect(stop).not.toBeNull()
    await act(async () => {
      stop.click()
    })
    expect(onStop).toHaveBeenCalledTimes(1)
  })

  it('运行中仍可追加引导（Enter 发送）', async () => {
    const onSubmit = vi.fn()
    await act(async () => {
      root.render(createElement(Harness, { onSubmit, running: true, onStop: () => {} }))
    })
    await type('补充一句')
    await act(async () => {
      press('Enter')
    })
    expect(onSubmit).toHaveBeenCalledWith('补充一句')
  })

  it('支持 / 斜杠命令筛选与回车填充，以及运行中 onSteer 中途引导', async () => {
    const onSubmit = vi.fn()
    const onSteer = vi.fn()
    const commands = [
      { name: 'review', description: '代码审查' },
      { name: 'plan', description: '生成计划' },
    ]
    function RichHarness() {
      const [value, setValue] = useState('')
      return createElement(ChatComposer, {
        value,
        onValueChange: setValue,
        onSubmit,
        onSteer,
        commands,
        running: true,
        onStop: () => {},
      })
    }
    await act(async () => {
      root.render(createElement(RichHarness))
    })
    await type('/rev')
    const listbox = container.querySelector('[role="listbox"]')
    expect(listbox?.textContent).toContain('/review')
    expect(listbox?.textContent).not.toContain('/plan')

    await act(async () => {
      press('Enter')
    })
    expect(textarea().value).toBe('/review ')
    expect(onSubmit).not.toHaveBeenCalled()
    expect(onSteer).not.toHaveBeenCalled()

    await type('请重点看安全边界')
    await act(async () => {
      press('Enter')
    })
    expect(onSteer).toHaveBeenCalledWith('请重点看安全边界')
    expect(textarea().value).toBe('')
  })

  it('ref.focus 聚焦输入框并暴露 textarea，支持 headerSlot/attachmentsSlot 与仅附件发送', async () => {
    const ref = createRef<ChatComposerHandle>()
    const onSubmit = vi.fn()
    await act(async () => {
      root.render(
        createElement(ChatComposer, {
          ref,
          value: '',
          onValueChange: () => {},
          onSubmit,
          hasAttachments: true,
          headerSlot: createElement('div', { 'data-testid': 'queue-slot' }, '排队 1 条'),
          attachmentsSlot: createElement('div', { 'data-testid': 'att-slot' }, '图片.png'),
          submitLabel: '入队发送',
        }),
      )
    })
    expect(container.querySelector('[data-testid="queue-slot"]')?.textContent).toBe('排队 1 条')
    expect(container.querySelector('[data-testid="att-slot"]')?.textContent).toBe('图片.png')
    const send = container.querySelector('button[aria-label="入队发送"]') as HTMLButtonElement
    expect(send.disabled).toBe(false)

    act(() => ref.current!.focus())
    expect(ref.current!.textarea).toBe(textarea())
    expect(document.activeElement).toBe(textarea())

    await act(async () => {
      press('Enter')
    })
    expect(onSubmit).toHaveBeenCalledWith('')
  })

  it('onPasteFiles 在返回 true 时阻止默认粘贴并透传 File[]', async () => {
    const file = new File(['abc'], 'shot.png', { type: 'image/png' })
    const onPasteFiles = vi.fn(() => true)
    await act(async () => {
      root.render(
        createElement(ChatComposer, {
          value: '',
          onValueChange: () => {},
          onSubmit: () => {},
          onPasteFiles,
        }),
      )
    })
    const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
    Object.defineProperty(event, 'clipboardData', { value: { files: [file] } })
    let notPrevented = true
    await act(async () => {
      notPrevented = textarea().dispatchEvent(event)
    })
    expect(onPasteFiles).toHaveBeenCalledWith([file], expect.anything())
    expect(notPrevented).toBe(false)
  })

  it('支持 Ctrl+Enter onModifierEnter、enterBehaviorWhileRunning="submit" 与 hideDefaultSend', async () => {
    const onSubmit = vi.fn()
    const onSteer = vi.fn()
    const onModifierEnter = vi.fn()
    function CustomHarness() {
      const [value, setValue] = useState('')
      return createElement(ChatComposer, {
        value,
        onValueChange: setValue,
        onSubmit,
        onSteer,
        onModifierEnter,
        enterBehaviorWhileRunning: 'submit',
        running: true,
        hideDefaultSend: true,
      })
    }
    await act(async () => {
      root.render(createElement(CustomHarness))
    })
    expect(container.querySelector('button[aria-label="发送"]')).toBeNull()

    await type('队列任务')
    await act(async () => {
      press('Enter')
    })
    expect(onSubmit).toHaveBeenCalledWith('队列任务')
    expect(onSteer).not.toHaveBeenCalled()

    await type('插队任务')
    await act(async () => {
      press('Enter', { ctrlKey: true })
    })
    expect(onModifierEnter).toHaveBeenCalledWith('插队任务')
    expect(textarea().value).toBe('')
  })

  it('onKeyDown 拦截 preventDefault 时阻止内置提交', async () => {
    const onSubmit = vi.fn()
    await act(async () => {
      root.render(
        createElement(ChatComposer, {
          value: 'hello',
          onValueChange: () => {},
          onSubmit,
          onKeyDown: (e) => e.preventDefault(),
        }),
      )
    })
    await act(async () => {
      press('Enter')
    })
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
