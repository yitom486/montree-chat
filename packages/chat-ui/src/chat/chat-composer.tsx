import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { ArrowUp, CornerDownLeft, Square } from 'lucide-react'
import { useChatComposerController } from '../headless/use-chat-composer-controller.js'
import { cn } from '../primitives/cn.js'

/** 输入框最大高度（约 8 行），超过转内部滚动，避免顶掉消息区。 */
const TEXTAREA_MAX_PX = 168

export interface ChatComposerHandle {
  /** 聚焦输入框并将光标移至末尾 */
  focus: () => void
  /** 访问底层 textarea 元素 */
  readonly textarea: HTMLTextAreaElement | null
}

export interface ChatSlashCommand {
  name: string
  description?: string
  hint?: string
}

export interface ChatComposerProps {
  ref?: Ref<ChatComposerHandle>
  /** 受控草稿 */
  value: string
  onValueChange: (value: string) => void
  /** 返回 false 表示拒绝发送（保留草稿） */
  onSubmit: (value: string) => void | boolean
  /** 运行中「停止」按钮；不传则不渲染停止按钮 */
  onStop?: () => void
  /** 可选：运行中按 Enter 或点中途引导按钮的回调（返回 false 时保留草稿） */
  onSteer?: (value: string) => void | boolean
  /** 可选：`/` 斜杠命令候选清单 */
  commands?: readonly ChatSlashCommand[]
  /** 是否有待发送附件：允许空文本仅发附件。默认 false */
  hasAttachments?: boolean
  /** 输入框外框上方区域（如排队条） */
  headerSlot?: ReactNode
  /** 输入框内部 textarea 上方区域（如图片附件条） */
  attachmentsSlot?: ReactNode
  /** 原生粘贴回调（在 onPasteFiles 之前调用） */
  onPaste?: (event: ReactClipboardEvent<HTMLTextAreaElement>) => void
  /** 粘贴文件拦截：返回 `true` 时阻止默认粘贴行为 */
  onPasteFiles?: (files: File[], event: ReactClipboardEvent<HTMLTextAreaElement>) => boolean | void
  /** 键盘前置拦截：在三重 IME 守卫之后触发，`defaultPrevented` 时跳过内置 Enter 处理 */
  onKeyDown?: (event: ReactKeyboardEvent<HTMLTextAreaElement>) => void
  /** `Ctrl+Enter` / `Cmd+Enter` 快捷发送回调（返回 `false` 保留草稿） */
  onModifierEnter?: (value: string) => void | boolean
  /** 运行中按 `Enter` 的主行为：默认 `'steer'`（有 `onSteer` 时触发引导）；`'submit'` 则统一走 `onSubmit`（如入队） */
  enterBehaviorWhileRunning?: 'steer' | 'submit'
  /** 发送按钮无障碍与提示文案（默认 `'发送'`） */
  submitLabel?: string
  /** 替换默认发送按钮图标 */
  submitIcon?: ReactNode
  /** 隐藏默认发送按钮（仅由 `renderActions` 自绘发送/入队按钮时使用） */
  hideDefaultSend?: boolean
  /** 回合进行中：显示停止按钮并切换占位提示。默认 false */
  running?: boolean
  /** 完全禁用输入 */
  disabled?: boolean
  placeholder?: string
  runningPlaceholder?: string
  /** 底栏提示（如运行时能力说明） */
  hint?: ReactNode
  /** 左侧工具区：会话参数、附件、模型选择等 */
  toolbarStart?: ReactNode
  /** 右侧附加动作（发送/停止之前）：如「加入下一轮队列」 */
  renderActions?: () => ReactNode
  className?: string
  'aria-label'?: string
}

function matchSlashQuery(value: string): string | null {
  if (!value.startsWith('/')) return null
  if (/[\s\n]/.test(value)) return null
  return value.slice(1).toLowerCase()
}

/**
 * 开箱即用的输入区：自增高 textarea、IME 防误触、`/` 斜杠命令补全、
 * Enter 发送、运行中中途引导（`onSteer`）、发送/停止按钮。
 */
export function ChatComposer({
  ref,
  value,
  onValueChange,
  onSubmit,
  onStop,
  onSteer,
  commands,
  hasAttachments = false,
  headerSlot,
  attachmentsSlot,
  onPaste,
  onPasteFiles,
  onKeyDown,
  onModifierEnter,
  enterBehaviorWhileRunning = 'steer',
  submitLabel = '发送',
  submitIcon,
  hideDefaultSend = false,
  running = false,
  disabled = false,
  placeholder = '输入消息，Enter 发送 · Shift+Enter 换行',
  runningPlaceholder = '生成中：Enter 追加引导 · Shift+Enter 换行',
  hint,
  toolbarStart,
  renderActions,
  className,
  'aria-label': ariaLabel = '输入消息',
}: ChatComposerProps) {
  const composingRef = useRef(false)
  const [slashIndex, setSlashIndex] = useState(0)
  const [slashDismissedFor, setSlashDismissedFor] = useState<string | null>(null)

  // running 不交给控制器：控制器的 running 会封掉 canSend，这里要保留「生成中追加引导」
  const { canSend, submit, textareaRef, focusEnd } = useChatComposerController({
    value,
    onValueChange,
    disabled,
    running: false,
    hasAttachments,
    onSubmit,
    onStop: onStop ?? (() => {}),
  })

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        const el = textareaRef.current
        if (!el || el.disabled) return
        el.focus({ preventScroll: true })
        try {
          const len = el.value.length
          el.setSelectionRange(len, len)
        } catch {
          /* 部分环境空 textarea 禁止设选区 */
        }
        if (document.activeElement !== el) {
          focusEnd()
        }
      },
      get textarea() {
        return textareaRef.current
      },
    }),
    [focusEnd, textareaRef],
  )

  const slashQuery = useMemo(() => matchSlashQuery(value), [value])
  const slashMatches = useMemo(() => {
    if (slashQuery === null || !commands || commands.length === 0) return []
    if (!slashQuery) return commands
    return commands.filter(
      (c) =>
        c.name.toLowerCase().includes(slashQuery) ||
        (c.description?.toLowerCase().includes(slashQuery) ?? false),
    )
  }, [commands, slashQuery])

  const slashMenuOpen =
    !disabled &&
    slashQuery !== null &&
    slashDismissedFor !== value &&
    slashMatches.length > 0

  useEffect(() => {
    setSlashIndex(0)
    if (slashQuery === null && slashDismissedFor !== null) {
      setSlashDismissedFor(null)
    }
  }, [slashQuery, slashDismissedFor])

  const selectSlashCommand = useCallback(
    (cmd: ChatSlashCommand) => {
      onValueChange(`/${cmd.name} `)
      setSlashDismissedFor(null)
      requestAnimationFrame(() => {
        const el = textareaRef.current
        if (!el) return
        el.focus()
        const len = el.value.length
        el.setSelectionRange(len, len)
      })
    },
    [onValueChange, textareaRef],
  )

  const hasSteerableDraft = running && Boolean(onSteer) && !disabled && value.trim().length > 0

  const submitSteer = useCallback(() => {
    if (!onSteer || disabled) return
    const trimmed = value.trim()
    if (!trimmed) return
    if (onSteer(trimmed) !== false) {
      onValueChange('')
    }
  }, [disabled, onSteer, onValueChange, value])

  // 自增高：先把高度归零再量 scrollHeight，超过上限转内部滚动
  const autoGrow = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, TEXTAREA_MAX_PX)}px`
  }, [textareaRef])

  useEffect(() => {
    autoGrow()
  }, [value, autoGrow])

  const actions = renderActions?.()

  return (
    <div className={cn('relative shrink-0', className)}>
      {headerSlot}
      <div className="relative">
      {slashMenuOpen ? (
        <div
          role="listbox"
          aria-label="可用斜杠命令"
          className="absolute right-0 bottom-full left-0 z-30 mb-1.5 max-h-52 overflow-y-auto rounded-xl border border-border/70 bg-popover p-1 shadow-lg"
        >
          {slashMatches.map((cmd, idx) => {
            const active = idx === Math.min(slashIndex, slashMatches.length - 1)
            return (
              <button
                key={cmd.name}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setSlashIndex(idx)}
                onMouseDown={(event) => {
                  event.preventDefault()
                  selectSlashCommand(cmd)
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors',
                  active ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-muted/70',
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="font-mono font-medium">/{cmd.name}</span>
                  {cmd.hint ? (
                    <span className="truncate rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
                      {cmd.hint}
                    </span>
                  ) : null}
                </span>
                {cmd.description ? (
                  <span className="max-w-[55%] truncate text-[11px] text-muted-foreground">
                    {cmd.description}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="rounded-2xl border border-border/70 bg-card transition-colors focus-within:border-primary/40">
        {attachmentsSlot}
        <textarea
          ref={textareaRef}
          value={value}
          disabled={disabled}
          rows={1}
          aria-label={ariaLabel}
          placeholder={running ? runningPlaceholder : placeholder}
          onChange={(event) => onValueChange(event.target.value)}
          onPaste={(event) => {
            onPaste?.(event)
            if (event.defaultPrevented || !onPasteFiles) return
            const files = Array.from(event.clipboardData?.files ?? [])
            if (files.length > 0 && onPasteFiles(files, event) === true) {
              event.preventDefault()
            }
          }}
          onCompositionStart={() => {
            composingRef.current = true
          }}
          onCompositionEnd={() => {
            composingRef.current = false
          }}
          onKeyDown={(event) => {
            // 三重守卫：组合事件 + isComposing + 229（部分输入法只给 keyCode）
            if (event.nativeEvent.isComposing || composingRef.current) return
            if ((event.nativeEvent as unknown as { keyCode?: number }).keyCode === 229) return

            onKeyDown?.(event)
            if (event.defaultPrevented) return

            if (slashMenuOpen) {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setSlashIndex((prev) => (prev + 1) % slashMatches.length)
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setSlashIndex((prev) => (prev - 1 + slashMatches.length) % slashMatches.length)
                return
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                setSlashDismissedFor(value)
                return
              }
              if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
                const picked = slashMatches[Math.min(slashIndex, slashMatches.length - 1)]
                if (picked) {
                  event.preventDefault()
                  selectSlashCommand(picked)
                  return
                }
              }
            }

            if (event.key !== 'Enter' || event.shiftKey) return
            if ((event.ctrlKey || event.metaKey) && onModifierEnter) {
              event.preventDefault()
              if (!disabled && (value.trim().length > 0 || hasAttachments)) {
                if (onModifierEnter(value) !== false) {
                  onValueChange('')
                }
              }
              return
            }
            event.preventDefault()
            if (hasSteerableDraft && enterBehaviorWhileRunning === 'steer') {
              submitSteer()
              return
            }
            submit()
          }}
          className="block max-h-[168px] min-h-[44px] w-full resize-none overflow-y-auto bg-transparent px-3 py-2.5 text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-60"
        />

        <div className="flex flex-wrap items-center gap-1 border-t border-border/60 px-1.5 py-1">
          {toolbarStart}

          <div className="ml-auto flex shrink-0 items-center gap-1">
            {actions}
            {hasSteerableDraft ? (
              <button
                type="button"
                aria-label="中途引导"
                title={enterBehaviorWhileRunning === 'steer' ? '向当前回合注入补充引导 (Enter)' : '向当前回合注入补充引导'}
                onClick={submitSteer}
                className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/70 text-foreground outline-none transition-all active:scale-95 motion-reduce:active:scale-100 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CornerDownLeft className="size-3.5" />
              </button>
            ) : null}
            {running && onStop ? (
              <button
                type="button"
                aria-label="停止生成"
                title="停止生成"
                onClick={onStop}
                className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/70 text-muted-foreground outline-none transition-all active:scale-95 motion-reduce:active:scale-100 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Square className="size-3.5" />
              </button>
            ) : null}
            {!hideDefaultSend ? (
              <button
                type="button"
                aria-label={submitLabel}
                title={submitLabel}
                disabled={!canSend}
                onClick={() => submit()}
                className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-all active:scale-95 motion-reduce:active:scale-100 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100"
              >
                {submitIcon ?? <ArrowUp className="size-4" />}
              </button>
            ) : null}
          </div>
        </div>
      </div>
      </div>

      {hint ? <p className="mt-1.5 px-1 text-[11px] leading-4 text-muted-foreground">{hint}</p> : null}
    </div>
  )
}
