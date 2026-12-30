/**
 * `montree_present` 呈现结果契约（S2）。
 *
 * Agent 调用本地 present 工具，把“要展示什么”声明成版本化、可校验的
 * 判别联合 JSON；渲染端只展示校验通过的内容，不伪造章号、位置或数据。
 * 校验与展示共用同一解析入口（`parsePresentResult`），两端行为一致。
 */

/** HTML 源码上限（UTF-8 字节） */
export const PRESENT_MAX_HTML_BYTES = 96 * 1024
/** 比较卡章节数范围 */
export const PRESENT_COMPARE_MIN_CHAPTERS = 2
export const PRESENT_COMPARE_MAX_CHAPTERS = 6
/** 比较卡最多条目数 */
export const PRESENT_COMPARE_MAX_ITEMS = 30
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
import { normalizeGenUiSpec, type GenUiChrome } from '@yitom/genui-core'
import {
  PRESENT_MAX_BYTES, PRESENT_MAX_TEXT_CHARS, PRESENT_MAX_TITLE_CHARS, PRESENT_SCHEMA_VERSION,
  asOptionalGenUiChrome, asOptionalText, asTrimmedString, isRecord, presentUtf8Bytes,
  presentResultId as createResultId, presentResultSizeError as checkEnvelopeSize,
  tryParseJson, type PresentationEnvelope, type PresentGenUi,
} from '@yitom/genui-core/envelope'
export {
  PRESENT_MAX_BYTES, PRESENT_MAX_TEXT_CHARS, PRESENT_MAX_TITLE_CHARS, PRESENT_SCHEMA_VERSION,
  presentResultHash, presentUtf8Bytes, type PresentGenUi, type PresentGenUiPatchEnvelope,
  buildGenUiPresentResult, parseGenUiPatchEnvelope, applyPresentGenUiPatch,
} from '@yitom/genui-core/envelope'
import {
  isValidMcpAppUri,
  MCP_APP_MAX_HTML_BYTES,
  sanitizeMcpAppCsp,
  type McpAppToolResultPayload,
  type PresentMcpApp,
} from './mcp-app.js'

export type PresentResultKind = 'chapter-comparison' | 'html-artifact' | 'component-ui' | 'react-artifact' | 'gen-ui' | 'mcp-app'

export interface PresentResultBase extends PresentationEnvelope<PresentResultKind> {}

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

export function presentResultId(kind: PresentResultKind, canonical: string): string {
  return createResultId(kind, canonical)
}

export function presentResultSizeError(result: MontreePresentResult): string | null {
  return checkEnvelopeSize(result)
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
