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

export const PRESENT_SCHEMA_VERSION = 1 as const

/** 单个结果序列化 UTF-8 上限（MCP 请求体 256KiB，留封装余量） */
export const PRESENT_MAX_BYTES = 128 * 1024
/** 标题/单字段上限（字符） */
export const PRESENT_MAX_TITLE_CHARS = 200
export const PRESENT_MAX_TEXT_CHARS = 2000

export interface PresentationEnvelope<K extends string> {
  schemaVersion: typeof PRESENT_SCHEMA_VERSION
  kind: K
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

export interface PresentGenUi extends PresentationEnvelope<'gen-ui'> {
  kind: 'gen-ui'
  spec: GenUiSpec
  /** 可选外壳风格：minimal 轻壳、bare 无框嵌入、card 完整卡片头（缺省由渲染器决定） */
  chrome?: GenUiChrome
  submitLabel?: string
}

export function asOptionalGenUiChrome(value: unknown): GenUiChrome | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return (GEN_UI_CHROME_MODES as readonly string[]).includes(trimmed)
    ? (trimmed as GenUiChrome)
    : undefined
}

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
export function presentResultId(kind: string, canonical: string): string {
  return `present-${kind}-${presentResultHash(`${kind}${canonical}`)}`
}

export function presentUtf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function asTrimmedString(value: unknown, maxChars: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxChars) return null
  return trimmed
}

export function asOptionalText(value: unknown, maxChars: number): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return trimmed.slice(0, maxChars)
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

export function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** 信封整体上限；超限返回错误文案（调用方明确报错，不静默截断）。 */
export function presentResultSizeError(result: PresentationEnvelope<string>): string | null {
  if (presentUtf8Bytes(JSON.stringify(result)) > PRESENT_MAX_BYTES) {
    return `呈现结果超过 ${PRESENT_MAX_BYTES / 1024}KiB 上限，请减少章节/条目或精简内容后重试`
  }
  return null
}
