import { Component, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { LayoutGrid, PanelRightOpen } from 'lucide-react'
import {
  COMPONENT_UI_MAX_SUBMIT_BYTES,
  type GenUiChrome,
  type GenUiElement,
  type GenUiSpec,
  type PresentGenUi,
} from '@yitom/contracts'
import { ArtifactZoomSurface } from '../artifacts/artifact-zoom-surface.js'
import { Button } from '../primitives/button.js'
import { cn } from '../primitives/cn.js'
import { useChatUiContext } from '../chat/chat-ui-context.js'
import type { GenerativeSubmitPayload } from '@yitom/chat-core'
import {
  RESULT_CARD_HEADER,
  RESULT_CARD_ICON,
  RESULT_CARD_SUMMARY,
  resultCardClassName,
} from '../primitives/result-card.js'
import { DEFAULT_GEN_UI_CATALOG } from './gen-ui-catalog.js'
import { evaluateGenUiComputed, evaluateGenUiCondition, resolveGenUiValue } from './gen-ui-expr.js'
import { useMessageGenUiScope } from '../chat/chat-gen-ui-scope.js'
import {
  collectInitialGenUiState,
  type GenUiCardProps,
  type GenUiCatalog,
  type GenUiRuntimeContext,
  type GenUiState,
  type GenUiToolCallResult,
} from './gen-ui-types.js'

const MAX_RENDER_DEPTH = 16
const EMPTY_SHARED_STATE: Record<string, unknown> = Object.freeze({})

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolveGenUiValueDeep(value: unknown, scope: Record<string, unknown>, depth = 0): unknown {
  if (depth > 8) return value
  if (typeof value === 'string') return resolveGenUiValue(value, scope)
  if (Array.isArray(value)) return value.map((item) => resolveGenUiValueDeep(item, scope, depth + 1))
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = resolveGenUiValueDeep(v, scope, depth + 1)
    }
    return out
  }
  return value
}

function collectFieldLabels(spec: GenUiSpec): Map<string, string> {
  const labels = new Map<string, string>()
  for (const [elId, el] of Object.entries(spec.elements)) {
    const p = el.props ?? {}
    const fieldId = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : elId
    if (typeof p.label === 'string' && p.label.trim()) {
      labels.set(fieldId, p.label.trim())
    }
  }
  return labels
}

function normalizeStateForSelections(state: GenUiState): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {}
  for (const [key, val] of Object.entries(state)) {
    if (Array.isArray(val)) {
      out[key] = val.map((item) => String(item))
    } else if (val === null || val === undefined) {
      out[key] = ''
    } else if (typeof val === 'object') {
      out[key] = JSON.stringify(val)
    } else {
      out[key] = String(val)
    }
  }
  return out
}

/** 纯函数：将 GenUI 交互态 + 按钮负载组装成可读展示文案与发给模型的后续输入 */
export function buildGenUiSubmitPayload(
  result: Pick<PresentGenUi, 'id' | 'title'>,
  threadId: string,
  state: GenUiState,
  fieldLabels?: Map<string, string>,
  extraPayload?: Record<string, unknown>,
  buttonLabel?: string,
): GenerativeSubmitPayload {
  const merged: GenUiState = { ...state, ...(extraPayload ?? {}) }
  const selections = normalizeStateForSelections(merged)

  // 纯追问胶囊点击（无其他交互态字段）：以自然追问语句呈现，不套“已提交（来自…）”表单壳
  if (
    extraPayload &&
    typeof extraPayload.prompt === 'string' &&
    extraPayload.prompt.trim().length > 0 &&
    Object.keys(extraPayload).length === 1 &&
    Object.keys(state).length === 0
  ) {
    const cleanPrompt = extraPayload.prompt.trim()
    return {
      resultId: result.id,
      threadId,
      title: result.title,
      selections,
      displayText: cleanPrompt,
      promptText: cleanPrompt,
    }
  }

  const entries = Object.entries(selections)
  const displayParts = entries.map(([key, value]) => {
    const label = fieldLabels?.get(key) ?? key
    const text = Array.isArray(value) ? (value.length ? value.join('、') : '（未选）') : value || '（空）'
    return `${label}=${text}`
  })
  const actionPrefix = buttonLabel && buttonLabel !== '确认' ? `「${buttonLabel}」` : ''
  const displayText =
    displayParts.length > 0
      ? `已提交${actionPrefix}（来自「${result.title}」）：${displayParts.join('；')}`
      : `已点击${actionPrefix || '确认'}（来自「${result.title}」）`

  const promptLines = [
    `[gen-ui-submit resultId=${result.id}]`,
    `界面「${result.title}」的用户交互提交${actionPrefix ? `（动作：${buttonLabel}）` : ''}：`,
    ...(entries.length > 0
      ? entries.map(([key, value]) => `- ${key}: ${Array.isArray(value) ? value.join(', ') : value}`)
      : ['- action: confirm']),
    '请基于以上交互结果继续回复（同一会话的后续回合）。',
  ]

  return {
    resultId: result.id,
    threadId,
    title: result.title,
    selections,
    displayText,
    promptText: promptLines.join('\n'),
  }
}

class GenUiErrorBoundary extends Component<{ children: ReactNode }, { failed: string | null }> {
  state = { failed: null as string | null }
  static getDerivedStateFromError(error: unknown) {
    return { failed: error instanceof Error ? error.message : '渲染失败' }
  }
  componentDidCatch() {}
  render() {
    if (this.state.failed) {
      return (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-[11px] text-muted-foreground">
          该交互界面渲染失败（{this.state.failed.slice(0, 120)}），可重试或改用普通回复。
        </p>
      )
    }
    return this.props.children
  }
}

function UnknownGenUiElement({ type, children }: { type: string; children?: ReactNode }) {
  return (
    <div
      className="rounded-lg border border-dashed border-border/60 bg-muted/25 px-2.5 py-2 text-[11px] text-muted-foreground"
      data-testid="gen-ui-unknown"
    >
      <p className="font-mono text-[10px]">未注册组件：{type}（已容错跳过）</p>
      {children ? <div className="mt-1.5 space-y-1.5">{children}</div> : null}
    </div>
  )
}

function renderGenUiElement(
  elementId: string,
  elements: Record<string, GenUiElement>,
  catalog: GenUiCatalog,
  runtime: GenUiRuntimeContext,
  visiting: Set<string>,
  depth: number,
): ReactNode {
  if (depth > MAX_RENDER_DEPTH || visiting.has(elementId)) return null
  const el = elements[elementId]
  if (!el) return null

  const cond =
    el.visibleWhen ?? (typeof el.props?.visibleWhen === 'string' ? el.props.visibleWhen : undefined)
  if (cond && !evaluateGenUiCondition(cond, runtime.resolvedState)) return null

  const nextVisiting = new Set(visiting)
  nextVisiting.add(elementId)

  const childIds = Array.isArray(el.children) ? el.children : []
  const childNodes: ReactNode[] = childIds.map((cid) =>
    renderGenUiElement(cid, elements, catalog, runtime, nextVisiting, depth + 1),
  )

  const Comp = catalog[el.type]
  if (!Comp) {
    return (
      <UnknownGenUiElement key={elementId} type={el.type}>
        {childNodes.length > 0 ? childNodes : undefined}
      </UnknownGenUiElement>
    )
  }

  return (
    <Comp
      key={elementId}
      id={elementId}
      props={el.props ?? {}}
      childNodes={childNodes}
      runtime={runtime}
    >
      {childNodes.length > 0 ? childNodes : undefined}
    </Comp>
  )
}

/** 自带边框与容器背景的根组件：在 minimal 轻壳下不额外套外边框，消除双层套娃。 */
const SELF_FRAMED_GEN_UI_TYPES = new Set([
  'Card',
  'Stepper',
  'Accordion',
  'Compare',
  'Matrix',
  'Table',
  'Chart',
  'Diagram',
  'SvgVisual',
  'Tree',
  'Quiz',
  'CodeBlock',
  'Metric',
  'Evidence',
  'DocPatchPreview',
])

/**
 * 判定根组件在 minimal 轻壳下是否已自带边框（免套外层卡片壳）：
 * - 根本身属于 SELF_FRAMED_GEN_UI_TYPES；
 * - 或根为 Grid 且所有直接子节点均已加载并属于 SELF_FRAMED_GEN_UI_TYPES（如多列 Card / Metric 宫格）。
 */
function isSelfFramedRootElement(
  rootEl: GenUiElement | undefined,
  elements: Record<string, GenUiElement>,
): boolean {
  if (!rootEl) return false
  if (SELF_FRAMED_GEN_UI_TYPES.has(rootEl.type)) return true
  if (rootEl.type === 'Grid' && rootEl.children && rootEl.children.length > 0) {
    return rootEl.children.every((cid) => {
      const child = elements[cid]
      return Boolean(child && SELF_FRAMED_GEN_UI_TYPES.has(child.type))
    })
  }
  return false
}

/**
 * 声明式扁平树 Generative UI 卡片（Track A）：
 * 零 eval、跨模型友好、支持 32 个内置组件 + 14 种零依赖 SVG 图表 + 宿主 `catalog` 扩展槽。
 */
export function GenUiCard({
  result,
  threadId = '',
  streaming = false,
  prompting,
  initialState: externalInitialState,
  onStateChange,
  catalog,
  onSubmit,
  onCallTool,
  onAction,
  renderHeaderActions,
  onOpenInPane,
  renderMermaid,
  chrome,
  bare = false,
  zoomable,
  className,
}: GenUiCardProps) {
  const effectiveChrome: GenUiChrome = bare ? 'bare' : (chrome ?? result.chrome ?? 'card')
  const enableZoom = (zoomable ?? effectiveChrome !== 'bare') && !streaming
  const { renderMermaid: ctxRenderMermaid, cardHostBridge, genUiCatalog: ctxGenUiCatalog } = useChatUiContext()
  const resolvedRenderMermaid = renderMermaid ?? ctxRenderMermaid
  const resolvedExternalInitialState = useMemo(
    () => externalInitialState ?? cardHostBridge?.getInitialCardState?.(result.id),
    [externalInitialState, cardHostBridge, result.id],
  )
  const resolvedOnAction = useMemo(
    () =>
      onAction ??
      (cardHostBridge?.onHostAction
        ? (action: string, payload?: Record<string, unknown>) => {
            void cardHostBridge.onHostAction!(action, payload, {
              cardId: result.id,
              kind: 'gen-ui',
              title: result.title,
              threadId,
            })
          }
        : undefined),
    [cardHostBridge, onAction, result.id, result.title, threadId],
  )
  const resolvedOnCallTool = useMemo<GenUiCardProps['onCallTool']>(
    () =>
      onCallTool ??
      (cardHostBridge?.onCallTool
        ? (req) =>
            cardHostBridge.onCallTool!({
              cardId: req.result.id,
              kind: 'gen-ui',
              toolName: req.toolName,
              args: req.args,
              buttonId: req.buttonId,
              resultKey: req.resultKey,
              state: req.state,
              threadId: req.threadId,
            })
        : undefined),
    [cardHostBridge, onCallTool],
  )
  const baseInitialState = useMemo(() => collectInitialGenUiState(result.spec), [result.spec])
  const mergedInitialState = useMemo(
    () =>
      resolvedExternalInitialState
        ? { ...baseInitialState, ...resolvedExternalInitialState }
        : baseInitialState,
    [baseInitialState, resolvedExternalInitialState],
  )
  const resolvedExternalInitialStateRef = useRef(resolvedExternalInitialState)
  resolvedExternalInitialStateRef.current = resolvedExternalInitialState
  const mergedInitialStateRef = useRef(mergedInitialState)
  mergedInitialStateRef.current = mergedInitialState
  const [state, setState] = useState<GenUiState>(mergedInitialState)
  const messageScope = useMessageGenUiScope()
  const sharedScopeName = result.spec.sharedScope?.trim() || undefined
  const activeScope = sharedScopeName && messageScope ? messageScope : null

  const prevResultIdRef = useRef(result.id)
  const prevBaseInitialStateRef = useRef(baseInitialState)
  useEffect(() => {
    if (prevResultIdRef.current !== result.id) {
      prevResultIdRef.current = result.id
      prevBaseInitialStateRef.current = baseInitialState
      setState(mergedInitialStateRef.current)
      return
    }
    const prevBase = prevBaseInitialStateRef.current
    const updatedKeys: Array<[string, unknown]> = []
    for (const [k, v] of Object.entries(baseInitialState)) {
      // JSON normalization clones arrays and records. An unchanged default must
      // not undo a user selection when another element receives a patch.
      if (Object.is(prevBase[k], v)) continue
      if (v && typeof v === 'object' && JSON.stringify(prevBase[k]) === JSON.stringify(v)) continue
      // 仅在流式水合期优先保留持久化恢复值；非流式期视为 patch_ui 下发的新值，直接覆盖生效
      const ext = streaming ? resolvedExternalInitialStateRef.current?.[k] : undefined
      updatedKeys.push([k, ext !== undefined ? ext : v])
    }
    prevBaseInitialStateRef.current = baseInitialState
    if (updatedKeys.length > 0) {
      const patch = Object.fromEntries(updatedKeys)
      setState((prev) => ({ ...prev, ...patch }))
      if (activeScope && sharedScopeName) {
        // Hydration only fills gaps. A subsequent model change wins for its keys.
        if (streaming) activeScope.seedDefaults(sharedScopeName, patch)
        else activeScope.patchScope(sharedScopeName, patch)
      }
    }
  }, [result.id, baseInitialState, streaming, activeScope, sharedScopeName])

  const subscribeSharedScope = useCallback(
    (onStoreChange: () => void) =>
      activeScope && sharedScopeName ? activeScope.subscribe(sharedScopeName, onStoreChange) : () => {},
    [activeScope, sharedScopeName],
  )
  const getSharedScopeSnapshot = useCallback(
    () => (activeScope && sharedScopeName ? activeScope.getSnapshot(sharedScopeName) : EMPTY_SHARED_STATE),
    [activeScope, sharedScopeName],
  )
  const sharedScopeState = useSyncExternalStore(
    subscribeSharedScope,
    getSharedScopeSnapshot,
    getSharedScopeSnapshot,
  )

  useEffect(() => {
    if (!activeScope || !sharedScopeName) return
    if (Object.keys(mergedInitialStateRef.current).length > 0) {
      activeScope.seedDefaults(sharedScopeName, mergedInitialStateRef.current)
    }
  }, [activeScope, sharedScopeName, result.id])

  const effectiveState = useMemo<GenUiState>(
    () => (activeScope && sharedScopeName ? { ...state, ...sharedScopeState } : state),
    [activeScope, sharedScopeName, state, sharedScopeState],
  )

  const resolvedState = useMemo(
    () => evaluateGenUiComputed(result.spec.computed, effectiveState),
    [result.spec.computed, effectiveState],
  )
  const dirtyRef = useRef(false)
  const onStateChangeRef = useRef(onStateChange)
  onStateChangeRef.current = onStateChange
  const cardHostBridgeRef = useRef(cardHostBridge)
  cardHostBridgeRef.current = cardHostBridge
  const cardMetaRef = useRef({ id: result.id, title: result.title })
  cardMetaRef.current = { id: result.id, title: result.title }
  useEffect(() => {
    if (!dirtyRef.current) return
    dirtyRef.current = false
    onStateChangeRef.current?.(effectiveState, resolvedState)
    cardHostBridgeRef.current?.onUpdateModelContext?.({
      cardId: cardMetaRef.current.id,
      kind: 'gen-ui',
      title: cardMetaRef.current.title,
      state: effectiveState,
      updatedAt: Date.now(),
    })
  }, [effectiveState, resolvedState])
  const fieldLabels = useMemo(() => collectFieldLabels(result.spec), [result.spec])
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [submittingButtonId, setSubmittingButtonId] = useState<string | null>(null)
  const [submittedButtonId, setSubmittedButtonId] = useState<string | null>(null)
  const submittedTimerRef = useRef<number | null>(null)
  const callingToolRef = useRef(false)
  const [callingToolButtonId, setCallingToolButtonId] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (submittedTimerRef.current !== null) {
        window.clearTimeout(submittedTimerRef.current)
      }
    }
  }, [])

  const mergedCatalog = useMemo<GenUiCatalog>(() => {
    if (!ctxGenUiCatalog && !catalog) return DEFAULT_GEN_UI_CATALOG
    return { ...DEFAULT_GEN_UI_CATALOG, ...(ctxGenUiCatalog ?? {}), ...(catalog ?? {}) }
  }, [ctxGenUiCatalog, catalog])

  const setField = useCallback((id: string, value: unknown) => {
    if (streaming) return
    dirtyRef.current = true
    setState((prev) => ({ ...prev, [id]: value }))
    if (activeScope && sharedScopeName) {
      activeScope.patchScope(sharedScopeName, { [id]: value })
    }
  }, [activeScope, sharedScopeName, streaming])

  const resetState = useCallback(() => {
    if (streaming) return
    dirtyRef.current = true
    setState(mergedInitialState)
    if (activeScope && sharedScopeName) {
      activeScope.resetScope(sharedScopeName, mergedInitialState)
    }
    setSubmitError(null)
  }, [activeScope, mergedInitialState, sharedScopeName, streaming])

  const patchState = useCallback((patch: Record<string, unknown>) => {
    if (streaming) return
    dirtyRef.current = true
    setState((prev) => ({ ...prev, ...patch }))
    if (activeScope && sharedScopeName) {
      activeScope.patchScope(sharedScopeName, patch)
    }
    setSubmitError(null)
  }, [activeScope, sharedScopeName, streaming])

  const submit = useCallback(
    (extraPayload?: Record<string, unknown>, buttonLabel?: string, buttonId?: string) => {
      if (streaming || prompting || submittingRef.current || !onSubmit) return
      const payload = buildGenUiSubmitPayload(result, threadId, effectiveState, fieldLabels, extraPayload, buttonLabel)
      if (new TextEncoder().encode(JSON.stringify(payload.selections)).length > COMPONENT_UI_MAX_SUBMIT_BYTES) {
        setSubmitError('提交数据超过 8KiB，请精简选项后重试')
        return
      }
      setSubmitError(null)
      const activeButtonId = buttonId ?? '__submit__'
      submittingRef.current = true
      setSubmitting(true)
      setSubmittingButtonId(activeButtonId)
      setSubmittedButtonId(null)
      if (submittedTimerRef.current !== null) {
        window.clearTimeout(submittedTimerRef.current)
        submittedTimerRef.current = null
      }
      void Promise.resolve(onSubmit(payload))
        .then(() => {
          setSubmittedButtonId(activeButtonId)
          submittedTimerRef.current = window.setTimeout(() => {
            submittedTimerRef.current = null
            setSubmittedButtonId(null)
          }, 1800)
        })
        .catch(() => {
          setSubmitError('提交失败，请重试')
        })
        .finally(() => {
          submittingRef.current = false
          setSubmitting(false)
          setSubmittingButtonId(null)
        })
    },
    [effectiveState, fieldLabels, onSubmit, prompting, result, streaming, threadId],
  )

  const callTool = useCallback<GenUiRuntimeContext['callTool']>(
    async (req) => {
      if (streaming || prompting || callingToolRef.current) return { ok: false }
      const rawArgs = resolveGenUiValueDeep(req.args ?? {}, resolvedState)
      const args = isPlainRecord(rawArgs) ? rawArgs : {}
      if (!resolvedOnCallTool) {
        if (resolvedOnAction) {
          resolvedOnAction('callTool', {
            toolName: req.toolName,
            args,
            ...(req.resultKey ? { resultKey: req.resultKey } : {}),
          })
          return { ok: true, message: '已触发' }
        }
        if (onSubmit) {
          submit({ action: 'callTool', toolName: req.toolName, ...args }, req.buttonLabel, req.buttonId)
          return { ok: true }
        }
        return { ok: false }
      }
      callingToolRef.current = true
      setCallingToolButtonId(req.buttonId)
      setSubmitError(null)
      try {
        const res = await Promise.resolve(
          resolvedOnCallTool({
            toolName: req.toolName,
            args,
            buttonId: req.buttonId,
            ...(req.resultKey ? { resultKey: req.resultKey } : {}),
            state: effectiveState,
            result,
            threadId,
          }),
        )
        if (isPlainRecord(res) && typeof res.error === 'string' && res.error.trim()) {
          setSubmitError(res.error.trim())
          return { ok: false }
        }
        const patch: Record<string, unknown> = {}
        const isEnvelope =
          isPlainRecord(res) &&
          ('statePatch' in res || 'value' in res || 'message' in res || 'error' in res)
        if (isPlainRecord(res) && isPlainRecord(res.statePatch)) {
          Object.assign(patch, res.statePatch)
        }
        if (req.resultKey) {
          if (isPlainRecord(res) && 'value' in res) {
            patch[req.resultKey] = res.value
          } else if (res !== undefined && !isEnvelope) {
            patch[req.resultKey] = res
          }
        }
        if (Object.keys(patch).length > 0) {
          patchState(patch)
        }
        const msg =
          isPlainRecord(res) && typeof (res as GenUiToolCallResult).message === 'string'
            ? (res as GenUiToolCallResult).message
            : '已完成'
        return { ok: true, message: msg }
      } catch (err) {
        setSubmitError(err instanceof Error && err.message ? err.message : '工具调用失败，请重试')
        return { ok: false }
      } finally {
        callingToolRef.current = false
        setCallingToolButtonId(null)
      }
    },
    [resolvedOnAction, resolvedOnCallTool, onSubmit, patchState, prompting, resolvedState, result, effectiveState, streaming, submit, threadId],
  )

  const runtime = useMemo<GenUiRuntimeContext>(
    () => ({
      result,
      state: effectiveState,
      resolvedState,
      streaming,
      disabled: Boolean(streaming) || Boolean(prompting) || submitting || !onSubmit,
      prompting: Boolean(prompting),
      submitting,
      submittingButtonId,
      submittedButtonId,
      hasToolCaller: Boolean(resolvedOnCallTool),
      callingToolButtonId,
      setField,
      resetState,
      patchState,
      submit,
      callTool,
      triggerAction: resolvedOnAction,
      renderMermaid: resolvedRenderMermaid,
    }),
    [
      callTool,
      callingToolButtonId,
      resolvedOnAction,
      resolvedOnCallTool,
      onSubmit,
      patchState,
      prompting,
      resetState,
      resolvedRenderMermaid,
      resolvedState,
      result,
      setField,
      effectiveState,
      streaming,
      submit,
      submittedButtonId,
      submitting,
      submittingButtonId,
    ],
  )

  const elementCount = Object.keys(result.spec.elements).length
  const rootEl = result.spec.elements[result.spec.root]
  const isSelfFramedRoot = isSelfFramedRootElement(rootEl, result.spec.elements)
  const isPureChipsRoot = rootEl?.type === 'ActionChips'

  const innerContent = (
    <>
      {submitError ? (
        <p role="alert" className="mb-2 text-xs text-destructive">
          {submitError}
        </p>
      ) : null}
      <GenUiErrorBoundary>
        {streaming && elementCount === 0 ? (
          <div className="space-y-2" data-testid="gen-ui-streaming-skeleton">
            <div className="h-3.5 w-1/3 animate-pulse rounded bg-muted/50 motion-reduce:animate-none" />
            <div className="h-9 w-full animate-pulse rounded-lg bg-muted/45 motion-reduce:animate-none" />
          </div>
        ) : (
          <div className="min-w-0">
            {renderGenUiElement(
              result.spec.root,
              result.spec.elements,
              mergedCatalog,
              runtime,
              new Set<string>(),
              0,
            )}
          </div>
        )}
      </GenUiErrorBoundary>
    </>
  )

  const body = enableZoom ? (
    <ArtifactZoomSurface title={result.title}>{innerContent}</ArtifactZoomSurface>
  ) : (
    innerContent
  )

  const streamingDot = streaming ? (
    <span
      data-testid="gen-ui-streaming-footer"
      aria-label="正在生成"
      className="inline-block size-1.5 shrink-0 animate-pulse rounded-full bg-primary/70 motion-reduce:animate-none"
    />
  ) : null

  if (effectiveChrome === 'bare') {
    return (
      <div
        className={cn('@container min-w-0', className)}
        inert={streaming || undefined}
        aria-busy={streaming || undefined}
        data-gen-ui-chrome="bare"
        data-gen-ui-streaming={streaming ? 'true' : undefined}
        data-testid="gen-ui-card"
        data-present-id={result.id}
      >
        {streaming ? (
          <div
            data-testid="gen-ui-streaming-footer"
            aria-label="正在生成"
            className="mb-1 h-0.5 w-16 animate-pulse rounded-full bg-primary/45 motion-reduce:animate-none"
          />
        ) : null}
        {body}
      </div>
    )
  }

  const actionsNode =
    renderHeaderActions || onOpenInPane ? (
      <div
        className={cn(
          'flex shrink-0 items-center gap-1',
          effectiveChrome === 'minimal'
            ? 'opacity-80 transition-opacity sm:opacity-0 sm:group-hover/genui:opacity-100 sm:group-focus-within/genui:opacity-100'
            : '',
        )}
      >
        {renderHeaderActions ? renderHeaderActions({ result, state: effectiveState, resolvedState }) : null}
        {onOpenInPane ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 shrink-0 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={() => onOpenInPane(result)}
            title="在独立面板打开"
          >
            <PanelRightOpen className="size-3" />
            <span>展开面板</span>
          </Button>
        ) : null}
      </div>
    ) : null

  if (effectiveChrome === 'minimal') {
    const hasExplicitTitle = Boolean(result.title && result.title !== '交互视图')
    const showHeader =
      hasExplicitTitle || Boolean(result.summary) || Boolean(actionsNode) || streaming

    // 纯追问胶囊条且无标题/操作时直接零边框融入正文
    if (isPureChipsRoot && !hasExplicitTitle && !result.summary && !actionsNode) {
      return (
        <div
          className={cn('@container group/genui min-w-0', className)}
          data-gen-ui-chrome="minimal"
          data-gen-ui-streaming={streaming ? 'true' : undefined}
          data-testid="gen-ui-card"
          data-present-id={result.id}
        >
          {streamingDot ? <div className="mb-1 flex items-center">{streamingDot}</div> : null}
          <div className="min-w-0" inert={streaming || undefined} aria-busy={streaming || undefined}>
            {body}
          </div>
        </div>
      )
    }

    const headerRow = showHeader ? (
      <div
        className={cn(
          'flex min-w-0 items-center justify-between gap-2',
          isSelfFramedRoot ? 'px-0.5 pb-1.5' : 'pb-2',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {hasExplicitTitle ? (
            <h4 className="truncate text-xs font-semibold tracking-tight text-foreground/90">
              {result.title}
            </h4>
          ) : null}
          {result.summary ? (
            <span className="truncate text-[11px] text-muted-foreground">
              {hasExplicitTitle ? `· ${result.summary}` : result.summary}
            </span>
          ) : null}
          {streamingDot}
        </div>
        {actionsNode}
      </div>
    ) : null

    // 根组件本身已带边框/底色时，不再套第二层卡片壳，彻底消除双边框套娃
    if (isSelfFramedRoot) {
      return (
        <div
          className={cn('@container group/genui min-w-0 animate-result-card-in', className)}
          data-gen-ui-chrome="minimal"
          data-gen-ui-streaming={streaming ? 'true' : undefined}
          data-testid="gen-ui-card"
          data-present-id={result.id}
        >
          {headerRow}
          <div className="min-w-0" inert={streaming || undefined} aria-busy={streaming || undefined}>
            {body}
          </div>
        </div>
      )
    }

    return (
      <div
        className={cn(
          '@container group/genui min-w-0 rounded-xl border border-border/45 bg-card/50 px-3 py-2.5 animate-result-card-in',
          className,
        )}
        data-gen-ui-chrome="minimal"
        data-gen-ui-streaming={streaming ? 'true' : undefined}
        data-testid="gen-ui-card"
        data-present-id={result.id}
      >
        {headerRow}
        <div
          className="min-w-0 space-y-2"
          inert={streaming || undefined}
          aria-busy={streaming || undefined}
        >
          {body}
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn('@container group/genui', resultCardClassName(className))}
      data-gen-ui-chrome="card"
      data-testid="gen-ui-card"
      data-present-id={result.id}
      data-gen-ui-streaming={streaming ? 'true' : undefined}
    >
      <div className={RESULT_CARD_HEADER}>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className={RESULT_CARD_ICON}>
              <LayoutGrid className="size-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <h4 className="truncate text-xs font-semibold tracking-tight text-foreground">{result.title}</h4>
                {streamingDot}
              </div>
              {result.summary ? <p className={RESULT_CARD_SUMMARY}>{result.summary}</p> : null}
            </div>
          </div>
          {actionsNode}
        </div>
      </div>
      <div
        className="min-w-0 space-y-2 p-3"
        inert={streaming || undefined}
        aria-busy={streaming || undefined}
      >
        {body}
      </div>
    </div>
  )
}
