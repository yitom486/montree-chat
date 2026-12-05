import { useRef, useState } from 'react'
import { useChatComposerController, type ChatSlashCommand } from '@yitom/chat-ui'

export interface ChatComposerProps {
  onSend(text: string): void
  onSteer?(text: string): void
  commands?: readonly ChatSlashCommand[]
  running?: boolean
  onStop?(): void
  disabled?: boolean
  placeholder?: string
  className?: string
}

/**
 * 最小输入条（S2）：textarea + 发送按钮，不写应用主题。
 * - Enter 发送（`preventDefault`，不插入换行），Shift+Enter 换行；
 * - IME 组合中（`isComposing` / keyCode 229 / composition 事件三重守卫）不发送；
 * - 空白文本不发送（按钮 disabled + submit 内二次守卫）；
 * - 可选支持 `/` 斜杠命令补全与运行中 `onSteer` 中途引导。
 */
export function ChatComposer({
  onSend,
  onSteer,
  commands,
  running = false,
  onStop,
  disabled = false,
  placeholder = '输入消息…',
  className,
}: ChatComposerProps) {
  const [draft, setDraft] = useState('')
  const composingRef = useRef(false)
  const { canSend, submit, textareaRef } = useChatComposerController({
    value: draft,
    onValueChange: setDraft,
    disabled,
    onSubmit: onSend,
    onStop: onStop ?? (() => {}),
  })

  const slashQuery = draft.startsWith('/') && !/[\s\n]/.test(draft) ? draft.slice(1).toLowerCase() : null
  const slashMatches =
    slashQuery !== null && commands?.length
      ? commands.filter(
          (c) =>
            !slashQuery ||
            c.name.toLowerCase().includes(slashQuery) ||
            (c.description?.toLowerCase().includes(slashQuery) ?? false),
        )
      : []

  const submitSteer = () => {
    if (!onSteer || disabled) return
    const trimmed = draft.trim()
    if (!trimmed) return
    onSteer(trimmed)
    setDraft('')
  }

  return (
    <div className={className} data-testid="chat-composer">
      {!disabled && slashMatches.length > 0 ? (
        <div role="listbox" aria-label="可用斜杠命令" className="mb-1 rounded-lg border border-border/70 bg-popover p-1 text-xs shadow-sm">
          {slashMatches.map((cmd) => (
            <button
              key={cmd.name}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(e) => {
                e.preventDefault()
                setDraft(`/${cmd.name} `)
              }}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-left hover:bg-muted"
            >
              <span className="font-mono font-medium">/{cmd.name}</span>
              {cmd.description ? <span className="truncate text-[11px] text-muted-foreground">{cmd.description}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      <textarea
        ref={textareaRef}
        data-testid="chat-composer-input"
        value={draft}
        placeholder={placeholder}
        disabled={disabled}
        rows={2}
        onChange={(e) => setDraft(e.target.value)}
        onCompositionStart={() => {
          composingRef.current = true
        }}
        onCompositionEnd={() => {
          composingRef.current = false
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey) return
          if (e.nativeEvent.isComposing || composingRef.current) return
          if ((e.nativeEvent as unknown as { keyCode?: number }).keyCode === 229) return
          e.preventDefault()
          if (running && onSteer && draft.trim()) {
            submitSteer()
            return
          }
          submit()
        }}
      />
      {running && onSteer && draft.trim() ? (
        <button
          type="button"
          data-testid="chat-composer-steer"
          disabled={disabled}
          onClick={submitSteer}
        >
          中途引导
        </button>
      ) : null}
      <button
        type="button"
        data-testid="chat-composer-send"
        disabled={!canSend}
        onClick={() => submit()}
      >
        发送
      </button>
    </div>
  )
}
