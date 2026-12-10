import {
  FORBIDDEN_GEN_UI_KEYS,
  GEN_UI_CHROME_MODES,
  GEN_UI_MAX_EXPR_CHARS,
  GEN_UI_MAX_ID_CHARS,
  flattenGenUiElementIntoMap,
  isPlainGenUiObject,
  normalizeGenUiSpec,
  sanitizeGenUiRecord,
  type GenUiChrome,
  type GenUiDiagnostic,
  type GenUiElement,
  type GenUiSpec,
} from './gen-ui.js'
import {
  PRESENT_MAX_TEXT_CHARS,
  PRESENT_MAX_TITLE_CHARS,
  PRESENT_SCHEMA_VERSION,
  type PresentGenUi,
} from './present-result.js'

export const GEN_UI_DEFAULT_INLINE_TITLE = '交互视图'

export interface GenUiStreamResult {
  spec: GenUiSpec | null
  title: string
  summary?: string
  chrome?: GenUiChrome
  submitLabel?: string
  elementCount: number
  appliedLines: number
  diagnostics: GenUiDiagnostic[]
  failed: boolean
}

export interface ParseGenUiStreamOptions {
  closed?: boolean
  defaultTitle?: string
}

function tryParseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(text)
    return isPlainGenUiObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

function parseChrome(value: unknown): GenUiChrome | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return (GEN_UI_CHROME_MODES as readonly string[]).includes(trimmed)
    ? (trimmed as GenUiChrome)
    : undefined
}

function applyMetaFields(
  meta: Record<string, unknown>,
  acc: { title: string; summary?: string; chrome?: GenUiChrome; submitLabel?: string; explicitRoot?: string },
) {
  if (typeof meta.title === 'string' && meta.title.trim()) {
    acc.title = meta.title.trim().slice(0, PRESENT_MAX_TITLE_CHARS)
  }
  if (typeof meta.summary === 'string' && meta.summary.trim()) {
    acc.summary = meta.summary.trim().slice(0, PRESENT_MAX_TEXT_CHARS)
  }
  const chrome = parseChrome(meta.chrome)
  if (chrome !== undefined) {
    acc.chrome = chrome
  }
  if (typeof meta.submitLabel === 'string' && meta.submitLabel.trim()) {
    acc.submitLabel = meta.submitLabel.trim().slice(0, PRESENT_MAX_TITLE_CHARS)
  }
  if (typeof meta.root === 'string' && meta.root.trim() && meta.root.trim().length <= GEN_UI_MAX_ID_CHARS) {
    const r = meta.root.trim()
    if (!FORBIDDEN_GEN_UI_KEYS.has(r)) acc.explicitRoot = r
  }
}

function mergeComputedPatch(
  target: Record<string, string>,
  rawComputed: Record<string, unknown>,
) {
  for (const [rawKey, rawExpr] of Object.entries(rawComputed)) {
    const key = rawKey.trim()
    if (!key || key.length > GEN_UI_MAX_ID_CHARS || FORBIDDEN_GEN_UI_KEYS.has(key)) continue
    if (rawExpr === null) {
      delete target[key]
    } else if (typeof rawExpr === 'string' && rawExpr.trim()) {
      target[key] = rawExpr.trim().slice(0, GEN_UI_MAX_EXPR_CHARS)
    }
  }
}

/**
 * 增量解析正文内联 ```` ```gen-ui ```` 围栏中的 JSONL 流（同时兼容闭合后的整块 JSON 兜底）：
 * - 未闭合时忽略尚未到达换行符的最后半行，静默等待；
 * - 单行 JSON 写坏时仅跳过该行并记录诊断，不影响其余组件渲染；
 * - 闭合时若整体为单个 JSON 对象（含整包 `PresentGenUi` / `GenUiSpec` / 单根嵌套树），自动走宽容归一化。
 */
export function parseGenUiStream(
  raw: string,
  opts: ParseGenUiStreamOptions = {},
): GenUiStreamResult {
  const defaultTitle = opts.defaultTitle?.trim() || GEN_UI_DEFAULT_INLINE_TITLE
  const closed = Boolean(opts.closed)
  const trimmed = raw.trim()

  if (!trimmed) {
    return {
      spec: null,
      title: defaultTitle,
      elementCount: 0,
      appliedLines: 0,
      diagnostics: [],
      failed: closed,
    }
  }

  // 整块 JSON 兜底：若整体本身就是一个合法的完整 Spec/Envelope JSON 对象（常见于未按行改写的模型或美化多行 JSON）
  if (trimmed.startsWith('{')) {
    const whole = tryParseJsonObject(trimmed)
    if (
      whole &&
      (isPlainGenUiObject(whole.elements) ||
        isPlainGenUiObject(whole.spec) ||
        (closed && typeof whole.type === 'string'))
    ) {
      const acc: { title: string; summary?: string; chrome?: GenUiChrome; submitLabel?: string; explicitRoot?: string } = {
        title: defaultTitle,
      }
      applyMetaFields(whole, acc)
      const specCandidate = isPlainGenUiObject(whole.spec) ? whole.spec : whole
      const normalized = normalizeGenUiSpec(specCandidate)
      if (!normalized.ok) {
        return {
          spec: null,
          title: acc.title,
          ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
          ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
          ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
          elementCount: 0,
          appliedLines: 1,
          diagnostics: normalized.diagnostics,
          failed: closed,
        }
      }
      return {
        spec: normalized.value,
        title: acc.title,
        ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
        ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
        ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
        elementCount: Object.keys(normalized.value.elements).length,
        appliedLines: 1,
        diagnostics: normalized.warnings ?? [],
        failed: false,
      }
    }
  }

  // 行级 JSONL 流式解析
  const rawLines = raw.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const completeLines = closed
    ? rawLines
    : rawLines.filter((line) => line.endsWith('\n'))

  const acc: { title: string; summary?: string; chrome?: GenUiChrome; submitLabel?: string; explicitRoot?: string } = {
    title: defaultTitle,
  }
  const elements: Record<string, GenUiElement> = {}
  const state: Record<string, unknown> = {}
  const computed: Record<string, string> = {}
  const diagnostics: GenUiDiagnostic[] = []
  let appliedLines = 0
  let hasExplicitRootId = false

  for (let idx = 0; idx < completeLines.length; idx += 1) {
    const lineText = completeLines[idx]!.trim()
    if (!lineText) continue

    const parsed = tryParseJsonObject(lineText)
    if (!parsed) {
      diagnostics.push({
        path: `line:${idx + 1}`,
        message: '无效 JSON 行，已容错跳过',
      })
      continue
    }

    let consumed = false

    // 1. 删除元素指令（同步从父节点 children 清理引用，保持 Tabs/Accordion/Stepper 索引一致）
    if (parsed.op === 'remove' && typeof parsed.id === 'string') {
      const targetId = parsed.id.trim()
      if (targetId) {
        delete elements[targetId]
        for (const el of Object.values(elements)) {
          if (!el.children?.length) continue
          const nextChildren = el.children.filter((cid) => cid !== targetId)
          if (nextChildren.length !== el.children.length) {
            if (nextChildren.length > 0) el.children = nextChildren
            else delete el.children
          }
        }
      }
      appliedLines += 1
      continue
    }

    // 2. 元信息行
    if (isPlainGenUiObject(parsed.meta)) {
      applyMetaFields(parsed.meta, acc)
      consumed = true
    } else if (
      parsed.op === 'meta' ||
      (parsed.type === undefined &&
        parsed.elements === undefined &&
        parsed.id === undefined &&
        (parsed.title !== undefined ||
          parsed.summary !== undefined ||
          parsed.chrome !== undefined ||
          parsed.submitLabel !== undefined ||
          parsed.root !== undefined))
    ) {
      applyMetaFields(parsed, acc)
      consumed = true
    }

    // 3. 状态 / 计算公式行
    if (parsed.op === 'state' && isPlainGenUiObject(parsed.patch)) {
      const sanitized = sanitizeGenUiRecord(parsed.patch)
      if (sanitized) Object.assign(state, sanitized)
      consumed = true
    } else if (isPlainGenUiObject(parsed.state)) {
      const sanitized = sanitizeGenUiRecord(parsed.state)
      if (sanitized) Object.assign(state, sanitized)
      consumed = true
    }

    if (parsed.op === 'computed' && isPlainGenUiObject(parsed.patch)) {
      mergeComputedPatch(computed, parsed.patch)
      consumed = true
    } else if (isPlainGenUiObject(parsed.computed)) {
      mergeComputedPatch(computed, parsed.computed)
      consumed = true
    }

    // 4. 整表 elements 行
    if (isPlainGenUiObject(parsed.elements)) {
      if (typeof parsed.root === 'string' && parsed.root.trim()) {
        acc.explicitRoot = parsed.root.trim()
      }
      const reservedIds = new Set(Object.keys(elements))
      for (const k of Object.keys(parsed.elements)) {
        if (k.trim()) reservedIds.add(k.trim())
      }
      for (const [rawId, rawEl] of Object.entries(parsed.elements)) {
        const elId = rawId.trim()
        if (!elId) continue
        if (elId === 'root') hasExplicitRootId = true
        const err = flattenGenUiElementIntoMap(
          elId,
          rawEl,
          elements,
          reservedIds,
          diagnostics,
          `line:${idx + 1}.elements.${elId}`,
          1,
        )
        if (err) diagnostics.push(err)
      }
      consumed = true
    }

    // 5. 单元素行
    const elementCandidate = isPlainGenUiObject(parsed.element) ? parsed.element : parsed
    if (
      typeof elementCandidate.type === 'string' ||
      parsed.op === 'el' ||
      parsed.op === 'element'
    ) {
      const explicitId =
        typeof parsed.id === 'string' && parsed.id.trim()
          ? parsed.id.trim()
          : typeof elementCandidate.id === 'string' && elementCandidate.id.trim()
            ? elementCandidate.id.trim()
            : ''
      if (explicitId === 'root') {
        hasExplicitRootId = true
      }
      const rawId = explicitId || `el_${idx + 1}`

      const reservedIds = new Set(Object.keys(elements))
      reservedIds.add(rawId)
      if (acc.explicitRoot) reservedIds.add(acc.explicitRoot)

      const err = flattenGenUiElementIntoMap(
        rawId,
        elementCandidate,
        elements,
        reservedIds,
        diagnostics,
        `line:${idx + 1}`,
        1,
      )
      if (err) {
        diagnostics.push(err)
      } else {
        consumed = true
      }
    }

    if (consumed) {
      appliedLines += 1
    } else {
      diagnostics.push({
        path: `line:${idx + 1}`,
        message: '未识别的 gen-ui JSONL 指令，已跳过',
      })
    }
  }

  const elementKeys = Object.keys(elements)
  if (elementKeys.length === 0) {
    return {
      spec: null,
      title: acc.title,
      ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
      ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
      ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
      elementCount: 0,
      appliedLines,
      diagnostics,
      failed: closed,
    }
  }

  // 统计未被任何容器 children 引用的顶层元素，支持免写 root/id/children 的极简顺序 JSONL 流式写法
  const referencedChildren = new Set<string>()
  for (const el of Object.values(elements)) {
    if (!el.children) continue
    for (const cid of el.children) referencedChildren.add(cid)
  }
  const topLevelIds = elementKeys.filter((id) => !referencedChildren.has(id))

  const wrapTopLevelInStack = (ids: string[]): string => {
    let syntheticRoot = '__gen_ui_root'
    let suffix = 1
    while (elements[syntheticRoot]) {
      syntheticRoot = `__gen_ui_root_${suffix}`
      suffix += 1
    }
    elements[syntheticRoot] = {
      type: 'Stack',
      props: { direction: 'vertical', gap: 'sm' },
      children: ids,
    }
    return syntheticRoot
  }

  let resolvedRoot: string | undefined
  if (acc.explicitRoot) {
    if (elements[acc.explicitRoot]) {
      resolvedRoot = acc.explicitRoot
    } else if (closed && topLevelIds.length > 0) {
      // 闭合时显式 root 行写坏/缺失，但其余元素合法：自动兜底救回整卡而非直接报错
      diagnostics.push({
        path: 'root',
        message: `指定的根元素 "${acc.explicitRoot}" 缺失，已自动回退组合其余有效元素`,
      })
      resolvedRoot = topLevelIds.length === 1 ? topLevelIds[0] : wrapTopLevelInStack(topLevelIds)
    }
  } else if (
    hasExplicitRootId &&
    elements.root &&
    (topLevelIds.length <= 1 || Boolean(elements.root.children?.length))
  ) {
    resolvedRoot = 'root'
  } else if (topLevelIds.length === 1) {
    resolvedRoot = topLevelIds[0]
  } else if (topLevelIds.length > 1) {
    resolvedRoot = wrapTopLevelInStack(topLevelIds)
  } else {
    resolvedRoot = elementKeys[0]
  }

  if (!resolvedRoot) {
    if (closed) {
      diagnostics.push({
        path: 'root',
        message: `指定的根元素 "${acc.explicitRoot}" 未出现在任何有效元素行中`,
      })
    }
    return {
      spec: null,
      title: acc.title,
      ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
      ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
      ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
      elementCount: elementKeys.length,
      appliedLines,
      diagnostics,
      failed: closed,
    }
  }

  const normalized = normalizeGenUiSpec({
    root: resolvedRoot,
    elements,
    ...(Object.keys(state).length > 0 ? { state } : {}),
    ...(Object.keys(computed).length > 0 ? { computed } : {}),
  })

  if (!normalized.ok) {
    return {
      spec: null,
      title: acc.title,
      ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
      ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
      ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
      elementCount: elementKeys.length,
      appliedLines,
      diagnostics: [...diagnostics, ...normalized.diagnostics],
      failed: closed,
    }
  }

  return {
    spec: normalized.value,
    title: acc.title,
    ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
    ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
    ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
    elementCount: Object.keys(normalized.value.elements).length,
    appliedLines,
    diagnostics: [...diagnostics, ...(normalized.warnings ?? [])],
    failed: false,
  }
}

/** 将流式解析结果包装成标准 `PresentGenUi` 对象，直接供 `GenUiCard` 渲染。 */
export function toInlinePresentGenUi(
  cardId: string,
  parsed: GenUiStreamResult,
): PresentGenUi | null {
  if (!parsed.spec) return null
  return {
    schemaVersion: PRESENT_SCHEMA_VERSION,
    kind: 'gen-ui',
    id: cardId,
    title: parsed.title,
    ...(parsed.summary !== undefined ? { summary: parsed.summary } : {}),
    ...(parsed.chrome !== undefined ? { chrome: parsed.chrome } : {}),
    spec: parsed.spec,
    ...(parsed.submitLabel !== undefined ? { submitLabel: parsed.submitLabel } : {}),
  }
}
