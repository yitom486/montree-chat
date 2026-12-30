/**
 * `montree_present` 呈现结果契约（S2）。
 *
 * Agent 调用本地 present 工具，把“要展示什么”声明成版本化、可校验的
 * 判别联合 JSON；渲染端只展示校验通过的内容，不伪造章号、位置或数据。
 * 校验与展示共用同一解析入口（`parsePresentResult`），两端行为一致。
 */

export const PRESENT_SCHEMA_VERSION = 1 as const

/** 单个结果序列化 UTF-8 上限（MCP 请求体 256KiB，留封装余量） */
export const PRESENT_MAX_BYTES = 128 * 1024
/** HTML 源码上限（UTF-8 字节） */
export const PRESENT_MAX_HTML_BYTES = 96 * 1024
/** 比较卡章节数范围 */
export const PRESENT_COMPARE_MIN_CHAPTERS = 2
export const PRESENT_COMPARE_MAX_CHAPTERS = 6
/** 比较卡最多条目数 */
export const PRESENT_COMPARE_MAX_ITEMS = 30
/** 标题/单字段上限（字符） */
export const PRESENT_MAX_TITLE_CHARS = 200
export const PRESENT_MAX_TEXT_CHARS = 2000

/**
 * React artifact 挂载占位（不含引号）：主进程编译模板以 `"__MONTREE_MOUNT_ID__"`
 * 字面量发出渲染确认，渲染端按本次挂载 ID 做 JSON 字面量替换后送显。
 * 未替换的导出文件里它只是无监听者的普通字符串，不影响离线运行。
 */
export const REACT_ARTIFACT_MOUNT_TOKEN = '__MONTREE_MOUNT_ID__' as const

import {
  COMPONENT_UI_MAX_BYTES,
  COMPONENT_UI_MAX_TEXT_CHARS,
  validateComponentUiSpec,
  type ComponentUiSpec,
} from './component-ui.js'
import {
  applyGenUiPatch,
  FORBIDDEN_GEN_UI_KEYS,
  GEN_UI_CHROME_MODES,
  normalizeGenUiSpec,
  sanitizeGenUiRecord,
  type GenUiChrome,
  type GenUiPatch,
  type GenUiSpec,
} from './gen-ui.js'
import {
  isValidMcpAppUri,
  MCP_APP_MAX_HTML_BYTES,
  sanitizeMcpAppCsp,
  type McpAppToolResultPayload,
  type PresentMcpApp,
} from './mcp-app.js'

export type PresentResultKind = 'chapter-comparison' | 'html-artifact' | 'component-ui' | 'react-artifact' | 'gen-ui' | 'mcp-app'

export interface PresentResultBase {
  schemaVersion: typeof PRESENT_SCHEMA_VERSION
  kind: PresentResultKind
  /** 稳定 ID：同一输入重放不生成新 ID（见 `presentResultId`） */
  id: string
  title: string
  summary?: string
  /**
   * 来源文档指纹（chapter-comparison 必需，定位前校验归属；
   * html-artifact 无文档也可生成，此时缺省，定位不适用）。
   */
  documentFingerprint?: string
  /** 来源文档展示名（失效引导用，不做校验） */
  documentLabel?: string
}

export interface PresentChapterRef {
  /** 章节稳定键（与条目 chapterKey 对应） */
  key: string
  label: string
  /** 可定位时才有；缺失表示无定位内容 */
  flatIndex?: number
}

export interface PresentComparisonItem {
  id: string
  /** 比较维度（如“核心观点”“史料运用”） */
  dimension: string
  chapterKey: string
  excerpt?: string
  note?: string
  /** 摘录是否在对应章节正文中验证通过；false 不得提供定位入口 */
  verified: boolean
  flatIndex?: number
}

/** @deprecated 阅读器专属历史对照结构（兼容保留）；通用对照推荐迁移至 `PresentGenUi` + 宿主扩展组件。 */
export interface PresentChapterComparison extends PresentResultBase {
  kind: 'chapter-comparison'
  chapters: PresentChapterRef[]
  /** 允许为空（卡片显示无数据状态，不算无效） */
  items: PresentComparisonItem[]
}

export const ARTIFACT_INITIAL_HEIGHT_MIN = 64
export const ARTIFACT_INITIAL_HEIGHT_MAX = 640

export interface PresentHtmlArtifact extends PresentResultBase {
  kind: 'html-artifact'
  /** 完整 HTML 源码片段（宿主负责套壳、CSP 与隔离，不在此校验脚本语义） */
  html: string
  /** 内置 SVG 图表直接在聊天中展示；不改变隔离策略。 */
  inline?: boolean
  /** 可选外壳风格：card（默认）、minimal 轻壳、bare 无框无缝嵌入 */
  chrome?: GenUiChrome
  /** 可选初始高度提示（px，钳制 64..640） */
  initialHeight?: number
}

/** @deprecated 早期 7 组件声明树（兼容保留）；请迁移至 `PresentGenUi`（`kind: "gen-ui"`）。 */
export interface PresentComponentUi extends PresentResultBase {
  kind: 'component-ui'
  /** 证据绑定章节（1–6 章，先读后呈，不编造摘录） */
  chapters: PresentChapterRef[]
  /**
   * 生成式 UI 树（与官方 GenerativeUISpec 同形，仅白名单组件）。
   * 宿主用官方 GenerativeUIRender 渲染，props 只含 JSON 数据。
   */
  ui: ComponentUiSpec
  /** 提交按钮兜底文案（树内 Button 仍为准，此处仅无按钮时用） */
  submitLabel?: string
}

export interface PresentReactArtifact extends PresentResultBase {
  kind: 'react-artifact'
  source: string
  css?: string
  /** 可选外壳风格：card 完整卡片头（默认兼容）、minimal 轻壳单行标题+hover 操作、bare 无框无缝嵌入正文 */
  chrome?: GenUiChrome
  /** 可选初始高度提示（px，钳制 64..640），避免矮微件出现 320px 空白跳变 */
  initialHeight?: number
}

export interface PresentGenUi extends PresentResultBase {
  kind: 'gen-ui'
  spec: GenUiSpec
  /** 可选外壳风格：minimal 轻壳、bare 无框嵌入、card 完整卡片头（缺省由渲染器决定） */
  chrome?: GenUiChrome
  submitLabel?: string
}

function asOptionalGenUiChrome(value: unknown): GenUiChrome | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return (GEN_UI_CHROME_MODES as readonly string[]).includes(trimmed)
    ? (trimmed as GenUiChrome)
    : undefined
}

function asOptionalArtifactInitialHeight(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined
  return Math.min(
    ARTIFACT_INITIAL_HEIGHT_MAX,
    Math.max(ARTIFACT_INITIAL_HEIGHT_MIN, Math.round(value)),
  )
}

export type MontreePresentResult =
  | PresentChapterComparison
  | PresentHtmlArtifact
  | PresentComponentUi
  | PresentReactArtifact
  | PresentGenUi
  | PresentMcpApp

/** FNV-1a 32bit（两端同实现；稳定 ID 基础） */
export function presentResultHash(canonical: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/** 同一输入重放得到同一 ID；更新复用结果 ID（调用方传回即复用）。 */
export function presentResultId(kind: PresentResultKind, canonical: string): string {
  return `present-${kind}-${presentResultHash(`${kind}${canonical}`)}`
}

export function presentUtf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asTrimmedString(value: unknown, maxChars: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxChars) return null
  return trimmed
}

function asOptionalText(value: unknown, maxChars: number): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return trimmed.slice(0, maxChars)
}

function asFlatIndex(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return undefined
  return value
}

function parseChapterRef(row: unknown): PresentChapterRef | null {
  if (!isRecord(row)) return null
  const key = asTrimmedString(row.key, 120)
  const label = asTrimmedString(row.label, PRESENT_MAX_TITLE_CHARS)
  if (!key || !label) return null
  const flatIndex = asFlatIndex(row.flatIndex)
  return flatIndex === undefined ? { key, label } : { key, label, flatIndex }
}

function parseComparisonItem(row: unknown, chapterKeys: Set<string>): PresentComparisonItem | null {
  if (!isRecord(row)) return null
  const id = asTrimmedString(row.id, 120)
  const dimension = asTrimmedString(row.dimension, PRESENT_MAX_TITLE_CHARS)
  const chapterKey = typeof row.chapterKey === 'string' ? row.chapterKey : ''
  if (!id || !dimension || !chapterKeys.has(chapterKey)) return null
  const excerpt = asOptionalText(row.excerpt, PRESENT_MAX_TEXT_CHARS)
  const note = asOptionalText(row.note, PRESENT_MAX_TEXT_CHARS)
  const flatIndex = asFlatIndex(row.flatIndex)
  return {
    id,
    dimension,
    chapterKey,
    ...(excerpt !== undefined ? { excerpt } : {}),
    ...(note !== undefined ? { note } : {}),
    verified: row.verified === true,
    ...(flatIndex === undefined ? {} : { flatIndex }),
  }
}

/**
 * 解析并校验呈现结果；失败返回 null（调用方保留可读失败/原始详情，
 * 不使整条消息崩溃）。未知 kind 与 schemaVersion !== 1 一律拒绝。
 */
export function parsePresentResult(value: unknown): MontreePresentResult | null {
  const input = typeof value === 'string' ? tryParseJson(value) : value
  if (!isRecord(input)) return null
  if (input.schemaVersion !== PRESENT_SCHEMA_VERSION) return null
  if (typeof input.id !== 'string' || !input.id.trim() || input.id.length > 160) return null
  const title = asTrimmedString(input.title, PRESENT_MAX_TITLE_CHARS)
  if (!title) return null
  const documentLabel = asOptionalText(input.documentLabel, PRESENT_MAX_TITLE_CHARS)
  const documentFingerprint =
    typeof input.documentFingerprint === 'string' && input.documentFingerprint.trim()
      ? input.documentFingerprint.trim().slice(0, 500)
      : undefined
  const summary = asOptionalText(input.summary, PRESENT_MAX_TEXT_CHARS)
  const base = {
    schemaVersion: PRESENT_SCHEMA_VERSION,
    id: input.id.trim(),
    title,
    ...(summary !== undefined ? { summary } : {}),
    ...(documentFingerprint !== undefined ? { documentFingerprint } : {}),
    ...(documentLabel !== undefined ? { documentLabel } : {}),
  } as const

  if (input.kind === 'chapter-comparison') {
    if (base.documentFingerprint === undefined) return null
    if (!Array.isArray(input.chapters)) return null
    if (
      input.chapters.length < PRESENT_COMPARE_MIN_CHAPTERS ||
      input.chapters.length > PRESENT_COMPARE_MAX_CHAPTERS
    ) {
      return null
    }
    const chapters: PresentChapterRef[] = []
    const keys = new Set<string>()
    for (const row of input.chapters) {
      const parsed = parseChapterRef(row)
      if (!parsed || keys.has(parsed.key)) return null
      keys.add(parsed.key)
      chapters.push(parsed)
    }
    if (!Array.isArray(input.items) || input.items.length > PRESENT_COMPARE_MAX_ITEMS) {
      return null
    }
    const items: PresentComparisonItem[] = []
    const seenIds = new Set<string>()
    for (const row of input.items) {
      const parsed = parseComparisonItem(row, keys)
      if (!parsed || seenIds.has(parsed.id)) return null
      seenIds.add(parsed.id)
      items.push(parsed)
    }
    return { ...base, kind: 'chapter-comparison', chapters, items }
  }

  if (input.kind === 'react-artifact') {
    if (typeof input.source !== 'string' || !input.source.trim() || presentUtf8Bytes(input.source) > PRESENT_MAX_HTML_BYTES) return null
    if (input.css !== undefined && (typeof input.css !== 'string' || presentUtf8Bytes(input.css) > 16 * 1024)) return null
    const chrome = asOptionalGenUiChrome(input.chrome)
    const initialHeight = asOptionalArtifactInitialHeight(input.initialHeight)
    return {
      ...base,
      kind: 'react-artifact',
      source: input.source,
      ...(typeof input.css === 'string' ? { css: input.css } : {}),
      ...(chrome !== undefined ? { chrome } : {}),
      ...(initialHeight !== undefined ? { initialHeight } : {}),
    }
  }

  if (input.kind === 'html-artifact') {
    if (typeof input.html !== 'string' || !input.html.trim()) return null
    if (presentUtf8Bytes(input.html) > PRESENT_MAX_HTML_BYTES) return null
    if (input.inline !== undefined && typeof input.inline !== 'boolean') return null
    const chrome = asOptionalGenUiChrome(input.chrome)
    const initialHeight = asOptionalArtifactInitialHeight(input.initialHeight)
    return {
      ...base,
      kind: 'html-artifact',
      html: input.html,
      ...(input.inline !== undefined ? { inline: input.inline } : {}),
      ...(chrome !== undefined ? { chrome } : {}),
      ...(initialHeight !== undefined ? { initialHeight } : {}),
    }
  }

  if (input.kind === 'component-ui') {
    if (base.documentFingerprint === undefined) return null
    if (!Array.isArray(input.chapters)) return null
    if (
      input.chapters.length < 1 ||
      input.chapters.length > PRESENT_COMPARE_MAX_CHAPTERS
    ) {
      return null
    }
    const chapters: PresentChapterRef[] = []
    const keys = new Set<string>()
    for (const row of input.chapters) {
      const parsed = parseChapterRef(row)
      if (!parsed || keys.has(parsed.key)) return null
      keys.add(parsed.key)
      chapters.push(parsed)
    }
    if (typeof input.ui !== 'object' || input.ui === null) return null
    if (validateComponentUiSpec(input.ui) !== null) return null
    if (presentUtf8Bytes(JSON.stringify(input.ui)) > COMPONENT_UI_MAX_BYTES) return null
    const submitLabel = asOptionalText(input.submitLabel, PRESENT_MAX_TITLE_CHARS)
    return {
      ...base,
      kind: 'component-ui',
      chapters,
      ui: input.ui as ComponentUiSpec,
      ...(submitLabel !== undefined ? { submitLabel } : {}),
    }
  }

  if (input.kind === 'gen-ui') {
    const normalized = normalizeGenUiSpec(input.spec)
    if (!normalized.ok) return null
    const chrome = asOptionalGenUiChrome(input.chrome)
    const submitLabel = asOptionalText(input.submitLabel, PRESENT_MAX_TITLE_CHARS)
    return {
      ...base,
      kind: 'gen-ui',
      spec: normalized.value,
      ...(chrome !== undefined ? { chrome } : {}),
      ...(submitLabel !== undefined ? { submitLabel } : {}),
    }
  }

  if (input.kind === 'mcp-app') {
    if (!isValidMcpAppUri(input.resourceUri)) return null
    let html: string | undefined
    if (input.html !== undefined) {
      if (typeof input.html !== 'string' || !input.html.trim()) return null
      if (presentUtf8Bytes(input.html) > MCP_APP_MAX_HTML_BYTES) return null
      html = input.html
    }
    const toolName = asOptionalText(input.toolName, 120)
    const toolInput =
      isRecord(input.toolInput) && !Array.isArray(input.toolInput)
        ? (input.toolInput as Record<string, unknown>)
        : undefined
    const toolResult =
      isRecord(input.toolResult) && !Array.isArray(input.toolResult)
        ? (input.toolResult as McpAppToolResultPayload)
        : undefined
    const csp = sanitizeMcpAppCsp(input.csp)
    return {
      ...base,
      kind: 'mcp-app',
      resourceUri: input.resourceUri,
      ...(html !== undefined ? { html } : {}),
      ...(toolName !== undefined ? { toolName } : {}),
      ...(toolInput !== undefined ? { toolInput } : {}),
      ...(toolResult !== undefined ? { toolResult } : {}),
      ...(csp !== undefined ? { csp } : {}),
    }
  }

  return null
}

export interface PresentGenUiPatchEnvelope {
  schemaVersion: typeof PRESENT_SCHEMA_VERSION
  kind: 'gen-ui-patch'
  targetId: string
  patch: GenUiPatch
}

/**
 * 直接从工具参数构造标准 `PresentGenUi` 信封（零宿主快照往返，适用于任意 MCP 服务端）。
 * 若提供 `targetId`（或 `id`），复用该卡片 ID 以支持整卡原地更新。
 */
export function buildGenUiPresentResult(
  args: Record<string, unknown>,
): { ok: true; value: PresentGenUi } | { ok: false; error: string } {
  const title = asTrimmedString(args.title, PRESENT_MAX_TITLE_CHARS)
  if (!title) return { ok: false, error: 'title 不能为空且不超过 200 字' }
  const summary = asOptionalText(args.summary, PRESENT_MAX_TEXT_CHARS)
  const chrome = asOptionalGenUiChrome(args.chrome)
  const submitLabel = asOptionalText(args.submitLabel, PRESENT_MAX_TITLE_CHARS)

  let explicitTargetId: string | undefined
  const rawTargetId = args.targetId ?? args.id
  if (rawTargetId !== undefined && rawTargetId !== null) {
    if (typeof rawTargetId !== 'string') {
      return { ok: false, error: 'targetId 必须为非空字符串' }
    }
    const trimmedTargetId = rawTargetId.trim()
    if (!trimmedTargetId || trimmedTargetId.length > 160 || FORBIDDEN_GEN_UI_KEYS.has(trimmedTargetId) || /\s/.test(trimmedTargetId)) {
      return { ok: false, error: 'targetId 非法：需为 1-160 字符且不含空白' }
    }
    explicitTargetId = trimmedTargetId
  }

  const specSource = isRecord(args.spec)
    ? args.spec
    : args.elements === undefined && typeof args.type === 'string'
      ? {
          type: args.type,
          ...(args.props !== undefined ? { props: args.props } : {}),
          ...(args.children !== undefined ? { children: args.children } : {}),
          ...(args.visibleWhen !== undefined ? { visibleWhen: args.visibleWhen } : {}),
          ...(args.state !== undefined ? { state: args.state } : {}),
          ...(args.computed !== undefined ? { computed: args.computed } : {}),
        }
      : {
          root: args.root,
          elements: args.elements,
          state: args.state,
          ...(args.computed !== undefined ? { computed: args.computed } : {}),
        }
  const normalized = normalizeGenUiSpec({ sharedScope: args.sharedScope, ...specSource })
  if (!normalized.ok) return normalized

  const canonical = JSON.stringify({
    title,
    summary: summary ?? null,
    ...(chrome !== undefined ? { chrome } : {}),
    spec: normalized.value,
    submitLabel: submitLabel ?? null,
  })
  const result: PresentGenUi = {
    schemaVersion: PRESENT_SCHEMA_VERSION,
    kind: 'gen-ui',
    id: explicitTargetId ?? presentResultId('gen-ui', canonical),
    title,
    ...(summary !== undefined ? { summary } : {}),
    ...(chrome !== undefined ? { chrome } : {}),
    spec: normalized.value,
    ...(submitLabel !== undefined ? { submitLabel } : {}),
  }
  const sizeErr = presentResultSizeError(result)
  if (sizeErr) return { ok: false, error: sizeErr }
  return { ok: true, value: result }
}

/** 解析并校验 `gen-ui-patch` 增量补丁信封。 */
export function parseGenUiPatchEnvelope(value: unknown): PresentGenUiPatchEnvelope | null {
  const input = typeof value === 'string' ? tryParseJson(value) : value
  if (!isRecord(input)) return null
  if (input.schemaVersion !== PRESENT_SCHEMA_VERSION || input.kind !== 'gen-ui-patch') return null
  const targetId = typeof input.targetId === 'string' ? input.targetId.trim() : ''
  if (!targetId || targetId.length > 160 || FORBIDDEN_GEN_UI_KEYS.has(targetId) || /\s/.test(targetId)) {
    return null
  }
  const rawPatch = isRecord(input.patch) ? input.patch : input
  const patch: GenUiPatch = {}

  if (typeof rawPatch.title === 'string' && rawPatch.title.trim()) {
    patch.title = rawPatch.title.trim().slice(0, PRESENT_MAX_TITLE_CHARS)
  }
  if (rawPatch.summary === null) {
    patch.summary = null
  } else if (typeof rawPatch.summary === 'string') {
    patch.summary = rawPatch.summary.trim() ? rawPatch.summary.trim().slice(0, PRESENT_MAX_TEXT_CHARS) : null
  }
  if (rawPatch.chrome === null) {
    patch.chrome = null
  } else {
    const parsedChrome = asOptionalGenUiChrome(rawPatch.chrome)
    if (parsedChrome !== undefined) patch.chrome = parsedChrome
  }
  if (rawPatch.submitLabel === null) {
    patch.submitLabel = null
  } else if (typeof rawPatch.submitLabel === 'string') {
    patch.submitLabel = rawPatch.submitLabel.trim()
      ? rawPatch.submitLabel.trim().slice(0, PRESENT_MAX_TITLE_CHARS)
      : null
  }
  if (typeof rawPatch.root === 'string' && rawPatch.root.trim()) {
    patch.root = rawPatch.root.trim()
  }
  const sanitizedState = sanitizeGenUiRecord(rawPatch.state)
  if (sanitizedState) {
    patch.state = sanitizedState
  }
  if (isRecord(rawPatch.computed) && !Array.isArray(rawPatch.computed)) {
    const comp: Record<string, string | null> = {}
    for (const [k, v] of Object.entries(rawPatch.computed)) {
      const key = k.trim()
      if (!key || FORBIDDEN_GEN_UI_KEYS.has(key)) continue
      if (v === null) comp[key] = null
      else if (typeof v === 'string' && v.trim()) comp[key] = v.trim()
    }
    if (Object.keys(comp).length > 0) patch.computed = comp
  }
  if (isRecord(rawPatch.upsertElements) && !Array.isArray(rawPatch.upsertElements)) {
    patch.upsertElements = rawPatch.upsertElements as GenUiPatch['upsertElements']
  }
  if (Array.isArray(rawPatch.removeElements)) {
    const removed = rawPatch.removeElements
      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0 && !FORBIDDEN_GEN_UI_KEYS.has(id.trim()))
      .map((id) => id.trim())
    if (removed.length > 0) patch.removeElements = removed
  }

  return {
    schemaVersion: PRESENT_SCHEMA_VERSION,
    kind: 'gen-ui-patch',
    targetId,
    patch,
  }
}

/** 将 `GenUiPatch` 应用到已有 `PresentGenUi` 卡片（保留原 `id` 与校验）。 */
export function applyPresentGenUiPatch(
  base: PresentGenUi,
  rawPatch: unknown,
): { ok: true; value: PresentGenUi } | { ok: false; error: string } {
  const patchObj =
    isRecord(rawPatch) && rawPatch.kind === 'gen-ui-patch' && isRecord(rawPatch.patch)
      ? (rawPatch.patch as GenUiPatch)
      : isRecord(rawPatch)
        ? (rawPatch as GenUiPatch)
        : null
  if (!patchObj) return { ok: false, error: 'gen-ui-patch 格式无效' }

  const specRes = applyGenUiPatch(base.spec, patchObj)
  if (!specRes.ok) return { ok: false, error: specRes.error }

  const nextTitle =
    typeof patchObj.title === 'string' && patchObj.title.trim()
      ? patchObj.title.trim().slice(0, PRESENT_MAX_TITLE_CHARS)
      : base.title
  const nextSummary =
    patchObj.summary === null
      ? undefined
      : typeof patchObj.summary === 'string'
        ? patchObj.summary.trim()
          ? patchObj.summary.trim().slice(0, PRESENT_MAX_TEXT_CHARS)
          : undefined
        : base.summary
  const nextSubmitLabel =
    patchObj.submitLabel === null
      ? undefined
      : typeof patchObj.submitLabel === 'string'
        ? patchObj.submitLabel.trim()
          ? patchObj.submitLabel.trim().slice(0, PRESENT_MAX_TITLE_CHARS)
          : undefined
        : base.submitLabel

  const nextChrome =
    patchObj.chrome === null
      ? undefined
      : asOptionalGenUiChrome(patchObj.chrome) ?? base.chrome

  const updated: PresentGenUi = {
    schemaVersion: PRESENT_SCHEMA_VERSION,
    kind: 'gen-ui',
    id: base.id,
    title: nextTitle,
    ...(nextSummary !== undefined ? { summary: nextSummary } : {}),
    ...(nextChrome !== undefined ? { chrome: nextChrome } : {}),
    spec: specRes.value,
    ...(nextSubmitLabel !== undefined ? { submitLabel: nextSubmitLabel } : {}),
  }
  const sizeErr = presentResultSizeError(updated)
  if (sizeErr) return { ok: false, error: sizeErr }
  return { ok: true, value: updated }
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** 信封整体上限；超限返回错误文案（调用方明确报错，不静默截断）。 */
export function presentResultSizeError(result: MontreePresentResult): string | null {
  if (presentUtf8Bytes(JSON.stringify(result)) > PRESENT_MAX_BYTES) {
    return `呈现结果超过 ${PRESENT_MAX_BYTES / 1024}KiB 上限，请减少章节/条目或精简内容后重试`
  }
  return null
}
