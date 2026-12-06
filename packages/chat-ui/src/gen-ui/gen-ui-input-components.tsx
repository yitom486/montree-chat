import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Loader2, RotateCcw, Send, Wrench } from 'lucide-react'
import { Button } from '../primitives/button.js'
import { cn } from '../primitives/cn.js'
import { num, str } from './gen-ui-helpers.js'
import type { GenUiComponentProps } from './gen-ui-types.js'

export function SwitchComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label, fieldId)
  const description = str(props.description)
  const checked = typeof runtime.state[fieldId] === 'boolean'
    ? (runtime.state[fieldId] as boolean)
    : props.defaultValue === true
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card/60 px-2.5 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-foreground/90">{label}</p>
        {description ? <p className="mt-0.5 text-[10px] text-muted-foreground">{description}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid="gen-ui-switch"
        onClick={() => runtime.setField(fieldId, !checked)}
        className={cn(
          'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          checked ? 'border-primary bg-primary' : 'border-border bg-muted',
        )}
      >
        <span
          className={cn(
            'pointer-events-none block size-3.5 rounded-full bg-background shadow-xs transition-transform',
            checked ? 'translate-x-4' : 'translate-x-0.5',
          )}
        />
      </button>
    </div>
  )
}

export function SelectComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label)
  const multi = props.multi === true
  const rawOptions = Array.isArray(props.options) ? props.options : []
  const options = rawOptions.map((o) => {
    if (typeof o === 'string') return { value: o, label: o, description: undefined }
    const row = (o ?? {}) as Record<string, unknown>
    return { value: str(row.value), label: str(row.label ?? row.value), description: str(row.description) || undefined }
  })
  const cur = runtime.state[fieldId]
  const isActive = (v: string) => (multi ? (Array.isArray(cur) ? cur.includes(v) : false) : cur === v)

  const toggle = (v: string) => {
    if (multi) {
      const list = Array.isArray(cur) ? (cur as string[]) : []
      runtime.setField(fieldId, list.includes(v) ? list.filter((item) => item !== v) : [...list, v])
    } else {
      runtime.setField(fieldId, v)
    }
  }

  return (
    <div className="min-w-0 space-y-1.5" role={multi ? 'group' : 'radiogroup'} aria-label={label || fieldId}>
      {label ? <p className="text-[11px] font-medium text-foreground/90">{label}</p> : null}
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = isActive(opt.value)
          return (
            <button
              key={opt.value}
              type="button"
              role={multi ? undefined : 'radio'}
              aria-checked={multi ? undefined : active}
              aria-pressed={multi ? active : undefined}
              title={opt.description ?? opt.label}
              onClick={() => toggle(opt.value)}
              className={cn(
                'inline-flex min-h-7 max-w-full cursor-pointer items-center truncate rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-all active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                active
                  ? 'border-primary/60 bg-primary/12 text-primary'
                  : 'border-border/60 bg-background/80 text-muted-foreground hover:border-border hover:text-foreground',
              )}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function SliderComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label)
  const min = num(props.min, 0)
  const max = num(props.max, 100)
  const step = num(props.step, 1)
  const unit = str(props.unit)
  const val = num(runtime.state[fieldId], num(props.defaultValue, min))
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-medium text-foreground/90">{label || fieldId}</span>
        <span className="font-mono text-primary">{val}{unit}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={val}
        onChange={(e) => runtime.setField(fieldId, Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-primary"
      />
    </div>
  )
}

export function InputComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label)
  const placeholder = str(props.placeholder)
  const multiline = props.multiline === true
  const val = str(runtime.state[fieldId], str(props.defaultValue))
  const baseCls =
    'w-full rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary'
  return (
    <div className="min-w-0 space-y-1">
      {label ? <label className="block text-[11px] font-medium text-foreground/90">{label}</label> : null}
      {multiline ? (
        <textarea
          rows={3}
          value={val}
          placeholder={placeholder}
          onChange={(e) => runtime.setField(fieldId, e.target.value)}
          className={baseCls}
        />
      ) : (
        <input
          type="text"
          value={val}
          placeholder={placeholder}
          onChange={(e) => runtime.setField(fieldId, e.target.value)}
          className={baseCls}
        />
      )}
    </div>
  )
}

export function ChecklistComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label)
  const rawItems = Array.isArray(props.items) ? props.items : []
  const items = rawItems.map((it, idx) => {
    if (typeof it === 'string') return { id: String(idx), label: it, note: '' }
    const row = (it ?? {}) as Record<string, unknown>
    return { id: str(row.id ?? row.label, String(idx)), label: str(row.label), note: str(row.note) }
  })
  const checked = Array.isArray(runtime.state[fieldId]) ? (runtime.state[fieldId] as string[]) : []
  const toggle = (itemId: string) => {
    const next = checked.includes(itemId) ? checked.filter((x) => x !== itemId) : [...checked, itemId]
    runtime.setField(fieldId, next)
  }
  const useStrike = props.strikethrough === true
  return (
    <div className="min-w-0 space-y-1.5" data-testid="gen-ui-checklist">
      {label ? (
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-foreground/90">{label}</span>
          <span className="font-mono text-[10px] text-muted-foreground">{checked.length}/{items.length}</span>
        </div>
      ) : null}
      <div className="space-y-1">
        {items.map((item) => {
          const isChecked = checked.includes(item.id)
          return (
            <label
              key={item.id}
              className={cn(
                'flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-xs transition-colors',
                isChecked && !useStrike ? 'bg-primary/8 ring-1 ring-primary/25' : 'hover:bg-muted/40',
              )}
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => toggle(item.id)}
                className="mt-0.5 size-3.5 shrink-0 accent-primary"
              />
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    'block transition-colors',
                    isChecked
                      ? useStrike
                        ? 'line-through text-muted-foreground'
                        : 'font-medium text-foreground'
                      : 'text-foreground/90',
                  )}
                >
                  {item.label}
                </span>
                {item.note ? <span className="block text-[10px] text-muted-foreground">{item.note}</span> : null}
              </span>
            </label>
          )
        })}
      </div>
    </div>
  )
}

export function ButtonComp({ id, props, runtime }: GenUiComponentProps) {
  const label = str(props.label, '确认')
  const action = str(props.action, 'submit').trim() || 'submit'
  const isLocalAction =
    action === 'copy' ||
    action === 'reset' ||
    action === 'setState' ||
    action === 'set-state' ||
    action === 'preset'
  const isToolAction = action === 'callTool' || action === 'call-tool'
  const isSubmitAction = action === 'submit' || (!isLocalAction && !isToolAction && !runtime.triggerAction)
  const variantRaw = str(props.variant, isSubmitAction ? 'primary' : 'outline')
  const variant =
    variantRaw === 'primary'
      ? 'default'
      : variantRaw === 'secondary'
        ? 'secondary'
        : variantRaw === 'ghost'
          ? 'ghost'
          : 'outline'
  const payload = typeof props.payload === 'object' && props.payload !== null ? (props.payload as Record<string, unknown>) : undefined
  const toolName = str(props.toolName ?? payload?.toolName).trim()
  const rawToolArgs = props.toolArgs ?? props.args ?? payload?.args
  const toolArgs =
    typeof rawToolArgs === 'object' && rawToolArgs !== null && !Array.isArray(rawToolArgs)
      ? (rawToolArgs as Record<string, unknown>)
      : undefined
  const resultKey = str(props.resultKey ?? payload?.resultKey).trim() || undefined
  const [feedback, setFeedback] = useState<string | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current)
      }
    }
  }, [])

  const flashFeedback = (text: string, ms = 1200) => {
    setFeedback(text)
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null
      setFeedback(null)
    }, ms)
  }

  const handleClick = () => {
    if (runtime.streaming) return
    if (isToolAction) {
      if (!toolName) return
      void runtime.callTool({ toolName, args: toolArgs, resultKey, buttonId: id, buttonLabel: label }).then((res) => {
        if (res.ok && res.message) flashFeedback(res.message)
      })
      return
    }
    if (action === 'copy') {
      const text = str(props.text ?? payload?.text ?? JSON.stringify(runtime.state, null, 2))
      void navigator.clipboard?.writeText(text).then(() => {
        flashFeedback('已复制', 1500)
      }).catch(() => {})
      return
    }
    if (action === 'reset') {
      runtime.resetState()
      flashFeedback('已重置')
      return
    }
    if (action === 'setState' || action === 'set-state' || action === 'preset') {
      if (payload) {
        runtime.patchState(payload)
        flashFeedback('已应用')
      }
      return
    }
    if (action === 'submit') {
      runtime.submit(payload, label, id)
      return
    }
    if (runtime.triggerAction) {
      runtime.triggerAction(action, payload)
      flashFeedback('已触发')
      return
    }
    // 未显式注入 triggerAction 时，回退为结构化提交，避免模型生成的自定义 action 按钮出现无响应死按钮。
    runtime.submit({ action, ...(payload ?? {}) }, label, id)
  }

  const isThisSubmitting = isSubmitAction && runtime.submitting && runtime.submittingButtonId === id
  const isThisSubmitted = isSubmitAction && !runtime.submitting && runtime.submittedButtonId === id
  const isThisCallingTool = isToolAction && runtime.callingToolButtonId === id
  const isBusy = isThisSubmitting || isThisCallingTool
  const isDisabled =
    Boolean(runtime.streaming) ||
    (isToolAction
      ? !toolName ||
        runtime.prompting ||
        runtime.callingToolButtonId !== null ||
        (!runtime.hasToolCaller && !runtime.triggerAction && runtime.disabled)
      : isSubmitAction && runtime.disabled)
  const titleText =
    (isSubmitAction || isToolAction) && runtime.prompting
      ? '助手回复中，请稍候'
      : isDisabled && !isBusy
        ? '当前视图仅展示'
        : label

  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      disabled={isDisabled}
      aria-busy={isBusy || undefined}
      data-testid="gen-ui-button"
      data-action={action}
      title={titleText}
      onClick={handleClick}
      className="h-7 gap-1 px-2.5 text-[11px]"
    >
      {isBusy ? (
        <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
      ) : isThisSubmitted || feedback ? (
        <Check className="size-3 text-emerald-500" />
      ) : isToolAction ? (
        <Wrench className="size-3" />
      ) : isSubmitAction ? (
        <Send className="size-3" />
      ) : action === 'copy' ? (
        <Copy className="size-3" />
      ) : action === 'reset' ? (
        <RotateCcw className="size-3" />
      ) : null}
      <span>
        {isThisCallingTool
          ? '执行中…'
          : isThisSubmitting
            ? '发送中…'
            : isThisSubmitted
              ? '已提交'
              : feedback ?? label}
      </span>
    </Button>
  )
}
