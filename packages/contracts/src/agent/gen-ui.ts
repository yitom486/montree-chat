/**
 * 通用声明式 Generative UI 契约（扁平元素表 + 宽容归一化 + 流式/增量 Patch 支持）。
 *
 * 设计要点：
 * 1. 扁平 `{ root, elements, state?, computed? }` 结构：零递归 `$ref`，全模型兼容。
 * 2. 宽容归一化（Forgiving Parser）：自动拍平嵌套树、归一化高频属性别名、保留未知组件类型与多余属性；
 *    仅在真正不可渲染或触及安全边界（环、超深、超元素上限、超 64KiB）时返回结构化精确诊断。
 * 3. 与领域业务零绑定；内置 catalog 元数据同时驱动纯声明式工具描述与内联流式提示。
 */

export const GEN_UI_MAX_BYTES = 64 * 1024
export const GEN_UI_MAX_ELEMENTS = 250
export const GEN_UI_MAX_DEPTH = 14
export const GEN_UI_MAX_ID_CHARS = 80
export const GEN_UI_MAX_TEXT_CHARS = 8000
export const GEN_UI_MAX_SUBMIT_BYTES = 8 * 1024
export const GEN_UI_MAX_COMPUTED = 32
export const GEN_UI_MAX_EXPR_CHARS = 1200

export const GEN_UI_BUILTIN_TYPES = [
  'Stack',
  'Grid',
  'Card',
  'Tabs',
  'Accordion',
  'Stepper',
  'Separator',
  'Text',
  'Badge',
  'Callout',
  'Progress',
  'Metric',
  'KeyValue',
  'FlipCard',
  'Math',
  'Compare',
  'Matrix',
  'Table',
  'Chart',
  'Diagram',
  'Timeline',
  'Tree',
  'CodeBlock',
  'Select',
  'Segmented',
  'Switch',
  'Slider',
  'Input',
  'Checklist',
  'Quiz',
  'Button',
  'ActionChips',
  'SvgVisual',
] as const

export const GEN_UI_CHROME_MODES = ['card', 'minimal', 'bare'] as const

export type GenUiChrome = (typeof GEN_UI_CHROME_MODES)[number]

export const GEN_UI_CHART_TYPES = [
  'bar',
  'stackedBar',
  'horizontalBar',
  'line',
  'area',
  'pie',
  'donut',
  'radar',
  'scatter',
  'heatmap',
  'funnel',
  'gauge',
  'waterfall',
  'treemap',
] as const

export type GenUiChartType = (typeof GEN_UI_CHART_TYPES)[number]

export type GenUiBuiltinType = (typeof GEN_UI_BUILTIN_TYPES)[number]

export interface GenUiSvgVisualProps {
  /** 仅允许安全 SVG 矢量标签，支持 {{expr}} 0ms 插值与宿主语义 CSS 变量 */
  svg: string
  title?: string
  caption?: string
  /** 最大显示高度 px，默认 360，钳制 64..640 */
  maxHeight?: number
}

export interface GenUiElement {
  /** 组件类型名（内置 33 种或宿主 catalog 注册的自定义类型；未知类型渲染降级提示） */
  type: string
  /** 纯 JSON 属性（函数/符号/原型污染键会在归一化时剥离） */
  props?: Record<string, unknown>
  /** 子元素 ID 列表（指向 `elements` 中的键） */
  children?: string[]
  /** 可选本地条件显隐表达式（在 0ms 内基于 state/computed 实时求值） */
  visibleWhen?: string
}

export interface GenUiSpec {
  root: string
  elements: Record<string, GenUiElement>
  /** 交互控件初始状态（按控件 id 索引） */
  state?: Record<string, unknown>
  /** 可选本地 0ms 衍生计算表达式映射（随控件交互实时重算，无需请求大模型） */
  computed?: Record<string, string>
  /** 可选：同条消息内声明相同作用域名的多张 inline gen-ui 共享 state（0ms 跨卡联动） */
  sharedScope?: string
}

export interface GenUiDiagnostic {
  path: string
  message: string
  hint?: string
}

export type GenUiNormalizeResult =
  | { ok: true; value: GenUiSpec; warnings?: GenUiDiagnostic[] }
  | { ok: false; error: string; diagnostics: GenUiDiagnostic[] }

export interface GenUiPatch {
  title?: string
  summary?: string | null
  chrome?: GenUiChrome | null
  root?: string
  state?: Record<string, unknown>
  computed?: Record<string, string | null>
  upsertElements?: Record<string, GenUiElement>
  removeElements?: string[]
  submitLabel?: string | null
}

export interface GenUiCatalogComponentMeta {
  type: string
  category: 'layout' | 'display' | 'data' | 'input' | 'custom'
  signature: string
  summary?: string
}

const GEN_UI_SHARED_SCOPE_RE = /^[a-zA-Z0-9_.:-]{1,40}$/

export function normalizeGenUiSharedScope(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed || FORBIDDEN_GEN_UI_KEYS.has(trimmed)) return undefined
  return GEN_UI_SHARED_SCOPE_RE.test(trimmed) ? trimmed : undefined
}

export const FORBIDDEN_GEN_UI_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length
}

export function isPlainGenUiObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 递归清洗纯 JSON 数据：去除原型污染键与非法值，限制深度防畸形载荷。 */
export function sanitizeGenUiJsonValue(value: unknown, depth = 0): unknown {
  if (depth > 16) return undefined
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string') {
    return value.length > GEN_UI_MAX_TEXT_CHARS ? value.slice(0, GEN_UI_MAX_TEXT_CHARS) : value
  }
  if (Array.isArray(value)) {
    const out: unknown[] = []
    for (let i = 0; i < value.length && out.length < 500; i += 1) {
      const cleaned = sanitizeGenUiJsonValue(value[i], depth + 1)
      if (cleaned !== undefined) out.push(cleaned)
    }
    return out
  }
  if (isPlainGenUiObject(value)) {
    const out: Record<string, unknown> = {}
    let count = 0
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_GEN_UI_KEYS.has(k) || count >= 200) continue
      const cleaned = sanitizeGenUiJsonValue(v, depth + 1)
      if (cleaned !== undefined) {
        out[k] = cleaned
        count += 1
      }
    }
    return out
  }
  return undefined
}

export function sanitizeGenUiRecord(value: unknown): Record<string, unknown> | undefined {
  if (!isPlainGenUiObject(value)) return undefined
  const cleaned = sanitizeGenUiJsonValue(value, 0)
  return isPlainGenUiObject(cleaned) ? cleaned : undefined
}

export function sanitizeGenUiComputed(
  rawComputed: unknown,
): Record<string, string> | undefined {
  if (!isPlainGenUiObject(rawComputed)) return undefined
  const cleanedComputed: Record<string, string> = {}
  let count = 0
  for (const [rawKey, rawExpr] of Object.entries(rawComputed)) {
    if (count >= GEN_UI_MAX_COMPUTED) break
    const key = rawKey.trim()
    if (!key || key.length > GEN_UI_MAX_ID_CHARS || FORBIDDEN_GEN_UI_KEYS.has(key)) continue
    if (typeof rawExpr !== 'string') continue
    const expr = rawExpr.trim()
    if (!expr) continue
    cleanedComputed[key] = expr.slice(0, GEN_UI_MAX_EXPR_CHARS)
    count += 1
  }
  return Object.keys(cleanedComputed).length > 0 ? cleanedComputed : undefined
}

/** 归一化高频属性别名，不破坏已有规范字段。 */
export function normalizeGenUiElementProps(
  type: string,
  props: Record<string, unknown> | undefined,
  elementPath: string,
  warnings: GenUiDiagnostic[],
): Record<string, unknown> | undefined {
  if (!props) return undefined
  const next: Record<string, unknown> = { ...props }

  if (type === 'Text') {
    if (next.content === undefined) {
      if (typeof next.text === 'string') next.content = next.text
      else if (typeof next.value === 'string') next.content = next.value
    }
  } else if (type === 'Badge') {
    if (next.label === undefined && typeof next.text === 'string') {
      next.label = next.text
    }
  } else if (type === 'Callout') {
    if (next.content === undefined) {
      if (typeof next.text === 'string') next.content = next.text
      else if (typeof next.message === 'string') next.content = next.message
    }
  } else if (type === 'Button') {
    if (next.label === undefined && typeof next.text === 'string') {
      next.label = next.text
    }
  } else if (type === 'CodeBlock') {
    if (next.code === undefined && typeof next.content === 'string') {
      next.code = next.content
    }
    if (next.language === undefined && typeof next.lang === 'string') {
      next.language = next.lang
    }
  } else if (type === 'Diagram') {
    if (next.code === undefined) {
      if (typeof next.mermaid === 'string') next.code = next.mermaid
      else if (typeof next.mermaidCode === 'string') next.code = next.mermaidCode
    }
  } else if (type === 'Chart') {
    if (next.chartType === undefined && typeof next.type === 'string') {
      next.chartType = next.type
    }
    if (Array.isArray(next.series)) {
      next.series.forEach((item, idx) => {
        if (isPlainGenUiObject(item) && (typeof item.key !== 'string' || !item.key.trim())) {
          warnings.push({
            path: `${elementPath}.props.series[${idx}]`,
            message: '缺少 key',
            hint: '请为 series 项补充字符串类型的 key 字段',
          })
        }
      })
    }
  } else if (type === 'Metric') {
    if (next.delta === undefined && typeof next.change === 'string') {
      next.delta = next.change
    }
  } else if (type === 'Select' || type === 'Segmented') {
    if (Array.isArray(next.options)) {
      next.options = next.options.map((opt) =>
        typeof opt === 'string' ? { value: opt, label: opt } : opt,
      )
    }
  } else if (type === 'Math') {
    if (next.content === undefined) {
      if (typeof next.latex === 'string') next.content = next.latex
      else if (typeof next.tex === 'string') next.content = next.tex
      else if (typeof next.formula === 'string') next.content = next.formula
      else if (typeof next.expression === 'string') next.content = next.expression
    }
    if (next.display === undefined && typeof next.block === 'boolean') {
      next.display = next.block
    }
  } else if (type === 'Tree') {
    if (next.items === undefined && Array.isArray(next.nodes)) {
      next.items = next.nodes
    }
  } else if (type === 'Quiz') {
    if (next.questions === undefined && Array.isArray(next.items)) {
      next.questions = next.items
    }
    if (Array.isArray(next.questions)) {
      next.questions = next.questions.map((q) => {
        if (!isPlainGenUiObject(q)) return q
        const normalized: Record<string, unknown> = { ...q }
        if (normalized.prompt === undefined && typeof normalized.question === 'string') {
          normalized.prompt = normalized.question
        }
        if (Array.isArray(normalized.options)) {
          normalized.options = normalized.options.map((opt) =>
            typeof opt === 'string' ? { value: opt, label: opt } : opt,
          )
        }
        return normalized
      })
    }
  } else if (type === 'Tabs') {
    if (Array.isArray(next.tabs)) {
      next.tabs = next.tabs.map((tab, idx) =>
        typeof tab === 'string' ? { id: String(idx), label: tab } : tab,
      )
    }
  } else if (type === 'Table') {
    if (Array.isArray(next.columns)) {
      next.columns = next.columns.map((col) =>
        typeof col === 'string' ? { key: col, label: col } : col,
      )
    }
  } else if (type === 'SvgVisual') {
    if (next.svg === undefined) {
      if (typeof next.code === 'string') next.svg = next.code
      else if (typeof next.markup === 'string') next.svg = next.markup
      else if (typeof next.content === 'string') next.svg = next.content
    }
  }

  return Object.keys(next).length > 0 ? next : undefined
}

function isValidGenUiId(id: string): boolean {
  return Boolean(id && id.length <= GEN_UI_MAX_ID_CHARS && !FORBIDDEN_GEN_UI_KEYS.has(id))
}

function allocateChildElementId(
  rawChild: Record<string, unknown>,
  parentId: string,
  childIndex: number,
  reservedIds: Set<string>,
  elements: Record<string, GenUiElement>,
): string {
  const preferred = typeof rawChild.id === 'string' ? rawChild.id.trim() : ''
  if (isValidGenUiId(preferred) && !reservedIds.has(preferred) && !elements[preferred]) {
    reservedIds.add(preferred)
    return preferred
  }
  const baseRaw = `${parentId}_c${childIndex}`
  const base =
    baseRaw.length <= GEN_UI_MAX_ID_CHARS ? baseRaw : baseRaw.slice(0, GEN_UI_MAX_ID_CHARS)
  if (!reservedIds.has(base) && !elements[base]) {
    reservedIds.add(base)
    return base
  }
  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const tag = `_${suffix}`
    const candidate =
      base.length + tag.length <= GEN_UI_MAX_ID_CHARS
        ? `${base}${tag}`
        : `${base.slice(0, GEN_UI_MAX_ID_CHARS - tag.length)}${tag}`
    if (!reservedIds.has(candidate) && !elements[candidate]) {
      reservedIds.add(candidate)
      return candidate
    }
  }
  return base
}

/**
 * 将单个元素（含可能的嵌套对象 `children`）拍平写入 `elements` 映射表。
 * 返回校验错误诊断；`null` 表示写入成功。
 */
export function flattenGenUiElementIntoMap(
  id: string,
  rawEl: unknown,
  elements: Record<string, GenUiElement>,
  reservedIds: Set<string>,
  warnings: GenUiDiagnostic[],
  elementPath: string,
  depth = 1,
): GenUiDiagnostic | null {
  if (depth > GEN_UI_MAX_DEPTH) {
    return {
      path: elementPath,
      message: `gen-ui 嵌套深度超过上限（最多 ${GEN_UI_MAX_DEPTH} 层）`,
      hint: '请减少容器嵌套层级',
    }
  }
  if (!isValidGenUiId(id)) {
    return {
      path: elementPath,
      message: `gen-ui 元素 ID "${id}" 非法`,
      hint: `请使用不超过 ${GEN_UI_MAX_ID_CHARS} 字符的非保留字符串 ID`,
    }
  }
  if (!isPlainGenUiObject(rawEl)) {
    return { path: elementPath, message: '元素必须为对象' }
  }
  const type = typeof rawEl.type === 'string' ? rawEl.type.trim() : ''
  if (!type || type.length > GEN_UI_MAX_ID_CHARS || FORBIDDEN_GEN_UI_KEYS.has(type)) {
    return {
      path: `${elementPath}.type`,
      message: `元素 "${id}" 缺少合法的 type`,
      hint: '请提供组件类型名，如 Stack / Text / Metric / Chart',
    }
  }
  if (!elements[id] && Object.keys(elements).length >= GEN_UI_MAX_ELEMENTS) {
    return {
      path: elementPath,
      message: `gen-ui 元素数超过上限（最多 ${GEN_UI_MAX_ELEMENTS} 个）`,
      hint: '请精简元素数量后重试',
    }
  }

  const sanitizedProps = sanitizeGenUiRecord(rawEl.props)
  const props = normalizeGenUiElementProps(type, sanitizedProps, elementPath, warnings)
  const visibleWhen =
    typeof rawEl.visibleWhen === 'string' && rawEl.visibleWhen.trim()
      ? rawEl.visibleWhen.trim().slice(0, GEN_UI_MAX_EXPR_CHARS)
      : undefined

  const rawChildrenInput =
    Array.isArray(rawEl.children)
      ? rawEl.children
      : isPlainGenUiObject(rawEl.children) && typeof rawEl.children.type === 'string'
        ? [rawEl.children]
        : undefined

  let children: string[] | undefined
  if (rawChildrenInput) {
    const resolvedChildren: string[] = []
    for (let i = 0; i < rawChildrenInput.length; i += 1) {
      const child = rawChildrenInput[i]
      if (typeof child === 'string') {
        const cid = child.trim()
        if (cid && !FORBIDDEN_GEN_UI_KEYS.has(cid)) resolvedChildren.push(cid)
      } else if (isPlainGenUiObject(child) && typeof child.type === 'string') {
        const cid = allocateChildElementId(child, id, i, reservedIds, elements)
        const err = flattenGenUiElementIntoMap(
          cid,
          child,
          elements,
          reservedIds,
          warnings,
          `${elementPath}.children[${i}]`,
          depth + 1,
        )
        if (err) return err
        resolvedChildren.push(cid)
      }
    }
    if (resolvedChildren.length > 0) children = resolvedChildren
  }

  elements[id] = {
    type,
    ...(props && Object.keys(props).length > 0 ? { props } : {}),
    ...(children && children.length > 0 ? { children } : {}),
    ...(visibleWhen ? { visibleWhen } : {}),
  }
  return null
}

/**
 * 容错归一化与安全校验：返回干净的 `GenUiSpec` 或带精准路径的诊断错误。
 * 支持嵌套树自动拍平、属性别名归一化、缺省 `root` 推断；
 * 拒绝场景仅限真正不可渲染或危险的结构（显式无效 root、空表、环、超深、超 250 元素、超 64KiB）。
 */
export function normalizeGenUiSpec(raw: unknown): GenUiNormalizeResult {
  if (!isPlainGenUiObject(raw)) {
    return {
      ok: false,
      error: 'gen-ui 缺少合法的 spec 对象（需要 root 与 elements）',
      diagnostics: [{ path: '$', message: 'spec 必须为 JSON 对象', hint: '传入 { root, elements }' }],
    }
  }

  const warnings: GenUiDiagnostic[] = []
  let source = raw

  // 单根嵌套树：直接传入 { type, props?, children?, state?, computed? } 而无 elements
  if (typeof raw.type === 'string' && !isPlainGenUiObject(raw.elements)) {
    const inferredRootId =
      typeof raw.id === 'string' && isValidGenUiId(raw.id.trim()) ? raw.id.trim() : 'root'
    source = {
      root: inferredRootId,
      elements: { [inferredRootId]: raw },
      sharedScope: raw.sharedScope,
      ...(raw.state !== undefined ? { state: raw.state } : {}),
      ...(raw.computed !== undefined ? { computed: raw.computed } : {}),
    }
    warnings.push({
      path: '$',
      message: '已自动将单根嵌套组件拍平为 elements 映射表',
    })
  }

  if (!isPlainGenUiObject(source.elements)) {
    return {
      ok: false,
      error: 'gen-ui 缺少合法的 elements 元素映射表',
      diagnostics: [
        {
          path: 'elements',
          message: '缺少合法的 elements 映射表',
          hint: '请提供 elements: { [id]: { type, props?, children? } }',
        },
      ],
    }
  }

  const entries = Object.entries(source.elements)
  if (entries.length === 0) {
    return {
      ok: false,
      error: 'gen-ui elements 不能为空',
      diagnostics: [{ path: 'elements', message: 'elements 不能为空', hint: '至少包含一个根组件元素' }],
    }
  }
  if (entries.length > GEN_UI_MAX_ELEMENTS) {
    return {
      ok: false,
      error: `gen-ui 元素数超过上限（最多 ${GEN_UI_MAX_ELEMENTS} 个）`,
      diagnostics: [{ path: 'elements', message: `元素数超过上限 ${GEN_UI_MAX_ELEMENTS}` }],
    }
  }

  const reservedIds = new Set<string>()
  for (const [rawId] of entries) {
    const id = rawId.trim()
    if (isValidGenUiId(id)) reservedIds.add(id)
  }

  const elements: Record<string, GenUiElement> = {}
  for (const [rawId, rawEl] of entries) {
    const id = rawId.trim()
    if (!isValidGenUiId(id)) continue
    if (!isPlainGenUiObject(rawEl)) continue
    const type = typeof rawEl.type === 'string' ? rawEl.type.trim() : ''
    if (!type || type.length > GEN_UI_MAX_ID_CHARS || FORBIDDEN_GEN_UI_KEYS.has(type)) continue
    const err = flattenGenUiElementIntoMap(
      id,
      rawEl,
      elements,
      reservedIds,
      warnings,
      `elements.${id}`,
      1,
    )
    if (err) {
      return {
        ok: false,
        error: err.message,
        diagnostics: [err],
      }
    }
  }

  if (Object.keys(elements).length === 0) {
    return {
      ok: false,
      error: 'gen-ui elements 中未包含有效组件元素',
      diagnostics: [{ path: 'elements', message: '未包含有效组件元素' }],
    }
  }

  const rawRootValue = source.root
  const rootOmitted =
    rawRootValue === undefined ||
    rawRootValue === null ||
    (typeof rawRootValue === 'string' && rawRootValue.trim() === '')

  let root: string
  if (rootOmitted) {
    root = elements.root ? 'root' : Object.keys(elements)[0]!
    warnings.push({
      path: 'root',
      message: `省略了 root，已自动推断根元素 "${root}"`,
    })
  } else {
    root = typeof rawRootValue === 'string' ? rawRootValue.trim() : ''
    if (!isValidGenUiId(root)) {
      return {
        ok: false,
        error: 'gen-ui 缺少合法的 root 元素 ID',
        diagnostics: [
          {
            path: 'root',
            message: '缺少合法的 root 元素 ID',
            hint: `请将 root 设为 elements 中的已有 ID（如 "${Object.keys(elements)[0]}"）`,
          },
        ],
      }
    }
    if (!elements[root]) {
      return {
        ok: false,
        error: `gen-ui root="${root}" 在 elements 中不存在或类型无效`,
        diagnostics: [
          {
            path: 'root',
            message: `root="${root}" 在 elements 中不存在或类型无效`,
            hint: `请检查 root 是否拼写正确，或在 elements 中补充 "${root}"`,
          },
        ],
      }
    }
  }

  // 环检测与最大深度校验（只遍历从 root 可达的子树，忽略悬空引用）
  const visiting = new Set<string>()
  const visit = (id: string, depth: number): GenUiDiagnostic | null => {
    if (depth > GEN_UI_MAX_DEPTH) {
      return {
        path: `elements.${id}`,
        message: `gen-ui 嵌套深度超过上限（最多 ${GEN_UI_MAX_DEPTH} 层）`,
        hint: '请减少组件嵌套深度',
      }
    }
    if (visiting.has(id)) {
      return {
        path: `elements.${id}.children`,
        message: `gen-ui 存在循环引用（元素 "${id}"）`,
        hint: '请移除指向祖先节点的 children 引用',
      }
    }
    const el = elements[id]
    if (!el || !el.children) return null
    visiting.add(id)
    for (const childId of el.children) {
      if (!elements[childId]) continue
      const err = visit(childId, depth + 1)
      if (err) return err
    }
    visiting.delete(id)
    return null
  }
  const treeErr = visit(root, 1)
  if (treeErr) {
    return {
      ok: false,
      error: treeErr.message,
      diagnostics: [treeErr],
    }
  }

  const state = sanitizeGenUiRecord(source.state)
  const computed = sanitizeGenUiComputed(source.computed)
  const sharedScope = normalizeGenUiSharedScope(source.sharedScope)
  const spec: GenUiSpec = {
    root,
    elements,
    ...(state && Object.keys(state).length > 0 ? { state } : {}),
    ...(computed ? { computed } : {}),
    ...(sharedScope ? { sharedScope } : {}),
  }

  if (utf8Bytes(JSON.stringify(spec)) > GEN_UI_MAX_BYTES) {
    return {
      ok: false,
      error: `gen-ui 超过 ${GEN_UI_MAX_BYTES / 1024}KiB 上限，请精简元素或数据量后重试`,
      diagnostics: [
        {
          path: '$',
          message: `序列化体积超过 ${GEN_UI_MAX_BYTES / 1024}KiB 上限`,
          hint: '请精简表格行数、图表数据或元素数量',
        },
      ],
    }
  }

  return warnings.length > 0 ? { ok: true, value: spec, warnings } : { ok: true, value: spec }
}

/** 对已有合法 `GenUiSpec` 执行局部增量更新并再次经过完整安全校验。 */
export function applyGenUiPatch(base: GenUiSpec, rawPatch: unknown): GenUiNormalizeResult {
  if (!isPlainGenUiObject(rawPatch)) {
    return {
      ok: false,
      error: 'gen-ui patch 必须为 JSON 对象',
      diagnostics: [{ path: '$', message: 'patch 必须为 JSON 对象' }],
    }
  }

  const nextElements: Record<string, unknown> = {}
  for (const [id, el] of Object.entries(base.elements)) {
    nextElements[id] = {
      type: el.type,
      ...(el.props ? { props: { ...el.props } } : {}),
      ...(el.children ? { children: [...el.children] } : {}),
      ...(el.visibleWhen ? { visibleWhen: el.visibleWhen } : {}),
    }
  }

  const removedSet = new Set<string>()
  if (Array.isArray(rawPatch.removeElements)) {
    for (const rawId of rawPatch.removeElements) {
      if (typeof rawId !== 'string') continue
      const id = rawId.trim()
      if (!isValidGenUiId(id)) continue
      removedSet.add(id)
      delete nextElements[id]
    }
  }

  if (removedSet.size > 0) {
    for (const [id, rawEl] of Object.entries(nextElements)) {
      if (!isPlainGenUiObject(rawEl) || !Array.isArray(rawEl.children)) continue
      const filtered = rawEl.children.filter(
        (c) => typeof c !== 'string' || !removedSet.has(c.trim()),
      )
      nextElements[id] = {
        ...rawEl,
        children: filtered,
      }
    }
  }

  if (isPlainGenUiObject(rawPatch.upsertElements)) {
    for (const [rawId, rawEl] of Object.entries(rawPatch.upsertElements)) {
      const id = rawId.trim()
      if (!isValidGenUiId(id)) continue
      nextElements[id] = rawEl
    }
  }

  let nextState: Record<string, unknown> | undefined = base.state ? { ...base.state } : undefined
  const sanitizedStatePatch = sanitizeGenUiRecord(rawPatch.state)
  if (sanitizedStatePatch) {
    nextState = { ...(nextState ?? {}), ...sanitizedStatePatch }
  }

  let nextComputed: Record<string, string> | undefined = base.computed ? { ...base.computed } : undefined
  if (isPlainGenUiObject(rawPatch.computed)) {
    const mergedComputed: Record<string, string> = { ...(nextComputed ?? {}) }
    for (const [rawKey, rawExpr] of Object.entries(rawPatch.computed)) {
      const key = rawKey.trim()
      if (!isValidGenUiId(key)) continue
      if (rawExpr === null) {
        delete mergedComputed[key]
      } else if (typeof rawExpr === 'string' && rawExpr.trim()) {
        mergedComputed[key] = rawExpr.trim().slice(0, GEN_UI_MAX_EXPR_CHARS)
      }
    }
    nextComputed = Object.keys(mergedComputed).length > 0 ? mergedComputed : undefined
  }

  const nextRoot =
    typeof rawPatch.root === 'string' && rawPatch.root.trim()
      ? rawPatch.root.trim()
      : base.root

  return normalizeGenUiSpec({
    root: nextRoot,
    elements: nextElements,
    ...(nextState && Object.keys(nextState).length > 0 ? { state: nextState } : {}),
    ...(nextComputed ? { computed: nextComputed } : {}),
    ...(base.sharedScope ? { sharedScope: base.sharedScope } : {}),
  })
}

export const GEN_UI_BUILTIN_CATALOG_META: readonly GenUiCatalogComponentMeta[] = [
  // layout
  { type: 'Stack', category: 'layout', signature: 'Stack({ direction?: "vertical"|"horizontal", gap?: "sm"|"md"|"lg", wrap?: boolean })' },
  { type: 'Grid', category: 'layout', signature: 'Grid({ columns?: 1|2|3|4, gap?: "sm"|"md"|"lg" })' },
  { type: 'Card', category: 'layout', signature: 'Card({ title?, description?, eyebrow?, tags?, detail?, defaultOpen?, tone?: "neutral"|"primary"|"success"|"warning"|"danger" })', summary: '可带眉标、标签与默认折叠点击展开的 detail 详情区' },
  { type: 'Tabs', category: 'layout', signature: 'Tabs({ id?, tabs: [{ id, label }] })', summary: 'children 按顺序与 tabs 对应' },
  { type: 'Accordion', category: 'layout', signature: 'Accordion({ items: [{ id?, title, subtitle?, badge?, content?, defaultOpen? }], multiple?: boolean })', summary: '可用 children 按顺序嵌入子组件' },
  { type: 'Stepper', category: 'layout', signature: 'Stepper({ id?, steps: [{ id?, title, subtitle?, description?, badge? }], defaultStep?: number })', summary: '可用 children 按步切换子组件，支持绑定 state 联动' },
  { type: 'Separator', category: 'layout', signature: 'Separator({ label? })' },
  // display
  { type: 'Text', category: 'display', signature: 'Text({ content, variant?: "title"|"subtitle"|"body"|"muted"|"caption" })', summary: '仅用于卡片内 {{expr}} 动态读数、visibleWhen 条件结论或容器内短标签；常规解释段落请写在卡片外 Markdown' },
  { type: 'Badge', category: 'display', signature: 'Badge({ label, tone?: "neutral"|"primary"|"success"|"warning"|"danger" })' },
  { type: 'Callout', category: 'display', signature: 'Callout({ title?, content, tone?: "info"|"success"|"warning"|"danger" })' },
  { type: 'Progress', category: 'display', signature: 'Progress({ label?, value, valueFrom?, max?: 100 })' },
  { type: 'Metric', category: 'display', signature: 'Metric({ label, value, valueFrom?, delta?, trend?: "up"|"down"|"neutral", hint? })' },
  { type: 'KeyValue', category: 'display', signature: 'KeyValue({ items: [{ key, label?, value, hint?, tone? }], columns?: 1|2|3 })' },
  { type: 'FlipCard', category: 'display', signature: 'FlipCard({ cards?: [{ id?, front, back, tag?, hint? }], front?, back?, tag?, hint?, columns?: 1|2|3 })' },
  { type: 'Math', category: 'display', signature: 'Math({ content, display?: boolean, label?, caption? })', summary: 'KaTeX 公式，支持 {{expr}} 动态参数联动' },
  { type: 'Compare', category: 'display', signature: 'Compare({ leftLabel?, rightLabel?, columns?: [{ title, badge?, tone?, summary?, points }], items?: [{ aspect, left, right, highlight?, note? }] })', summary: '左右方案/前后异同对照' },
  { type: 'Matrix', category: 'display', signature: 'Matrix({ xAxis?, yAxis?, quadrants?: [{ title, subtitle?, tone?, items }], rows?, columns?, cells? })', summary: '2×2 四象限或二维决策矩阵' },
  // data
  { type: 'Table', category: 'data', signature: 'Table({ columns: [{ key, label, align?: "left"|"right" }], rows, sortable?: boolean })' },
  { type: 'Chart', category: 'data', signature: 'Chart({ chartType: "bar"|"stackedBar"|"horizontalBar"|"line"|"area"|"pie"|"donut"|"radar"|"scatter"|"heatmap"|"funnel"|"gauge"|"waterfall"|"treemap", title?, data, xKey?, yKey?, sizeKey?, value?, min?, max?, unit?, series?, threshold?, thresholdKey?, thresholdLabel?, height? })' },
  { type: 'Diagram', category: 'data', signature: 'Diagram({ code, title?, caption? })', summary: '原生 Mermaid 图解' },
  { type: 'SvgVisual', category: 'data', signature: 'SvgVisual({ svg, title?, caption?, maxHeight? })', summary: '安全白名单内联矢量图（支持 {{expr}} 0ms 驱动与 var(--foreground/--muted-foreground/--border/--primary/--chart-1..5)，SVG 属性推荐单引号）' },
  { type: 'Timeline', category: 'data', signature: 'Timeline({ items: [{ title, time?, subtitle?, description?, status?: "done"|"active"|"pending" }] })' },
  { type: 'Tree', category: 'data', signature: 'Tree({ id?, items: [{ id?, label, badge?, detail?, tone?, defaultOpen?, children? }] })', summary: '可折叠层级概念/目录树，点击节点可选中写入 state' },
  { type: 'CodeBlock', category: 'data', signature: 'CodeBlock({ code, language?, title? })' },
  // input
  { type: 'Select', category: 'input', signature: 'Select({ id, label?, options: [{ value, label, description? }], multi?: boolean, defaultValue? })' },
  { type: 'Segmented', category: 'input', signature: 'Segmented({ id, label?, options: [{ value, label, badge? }], defaultValue? })', summary: '2–6 项横向分段切换器' },
  { type: 'Switch', category: 'input', signature: 'Switch({ id, label, description?, defaultValue?: boolean })' },
  { type: 'Slider', category: 'input', signature: 'Slider({ id, label?, min, max, step?, defaultValue?, unit? })' },
  { type: 'Input', category: 'input', signature: 'Input({ id, label?, placeholder?, defaultValue?, multiline?: boolean })' },
  { type: 'Checklist', category: 'input', signature: 'Checklist({ id, label?, showProgress?: boolean, strikethrough?: boolean, items: [{ id, label, checked?, note? }] })' },
  { type: 'Quiz', category: 'input', signature: 'Quiz({ id?, title?, questions: [{ id?, type?: "single"|"multi"|"cloze", prompt, options?, answer, explanation?, hint?, placeholder? }], allowRetry?: boolean })', summary: '端侧 0ms 即时判分与解析练习卡' },
  { type: 'Button', category: 'input', signature: 'Button({ label, action?: "submit"|"copy"|"reset"|"setState"|"callTool", payload?, toolName?, toolArgs?, resultKey?, variant?: "primary"|"secondary"|"outline"|"ghost" })' },
  { type: 'ActionChips', category: 'input', signature: 'ActionChips({ label?, stateKey?, items: [{ label, prompt?, value?, badge?, tone? }] })', summary: '横向追问/快捷视角切换胶囊条；带 stateKey 时切换本地 state，否则点击直接发送追问' },
]

function mergeCatalogMeta(
  extraComponents?: readonly GenUiCatalogComponentMeta[],
): GenUiCatalogComponentMeta[] {
  if (!extraComponents?.length) return [...GEN_UI_BUILTIN_CATALOG_META]
  const map = new Map<string, GenUiCatalogComponentMeta>()
  for (const item of GEN_UI_BUILTIN_CATALOG_META) {
    map.set(item.type, item)
  }
  for (const item of extraComponents) {
    const type = item.type.trim()
    if (!type) continue
    map.set(type, { ...item, type })
  }
  return [...map.values()]
}

function formatCatalogSection(entries: readonly GenUiCatalogComponentMeta[]): string[] {
  const groups: Array<{ category: GenUiCatalogComponentMeta['category']; label: string }> = [
    { category: 'layout', label: '布局与导航' },
    { category: 'display', label: '展示与学习' },
    { category: 'data', label: '数据与图解' },
    { category: 'input', label: '交互控件' },
    { category: 'custom', label: '宿主扩展' },
  ]
  const lines: string[] = []
  for (const group of groups) {
    const matched = entries.filter((entry) => entry.category === group.category)
    if (matched.length === 0) continue
    const desc = matched
      .map((item) => (item.summary ? `${item.signature}（${item.summary}）` : item.signature))
      .join('、')
    lines.push(`- ${group.label}：${desc}`)
  }
  return lines
}

const GEN_UI_EXPRESSION_LINE =
  '本地 0ms 表达式运行时：在 `computed` 定义表达式（支持 `+ - * / % < <= > >= == != && || ! ?:` 与 `has(arr,v)/count(arr)/sum/min/max/clamp/round/abs/if`），在展示文本/数值/`Table.rows`/`Chart.data`/`SvgVisual.svg` 中用 `{{expr}}` 插值，在任意元素用 `visibleWhen` 控制条件显隐。'

const GEN_UI_SCOPE_LINE =
  '需跨卡联动时，同一回答内的相关卡片使用相同的 sharedScope（1–40 位英文、数字、_ . : -）及状态键。内联示例：`{"meta":{"sharedScope":"watch"}}`。无关卡片省略此字段。'

const GEN_UI_STATE_TYPE_LINE =
  '交互控件 state 值类型速查：Slider/Stepper→number，Switch→boolean，Segmented/Tabs/Select/Tree→string，Select(multi)/Checklist→string[]。'

const GEN_UI_CALL_TOOL_LINE =
  '当宿主注入 `onCallTool` 时，`Button({ action: "callTool", toolName, toolArgs?, resultKey? })` 会先对 `toolArgs` 中的 `{{expr}}` 求值并调用宿主工具，随后将返回的 `statePatch` / `resultKey` 写回本地 `state`。'

/**
 * 由当前组件目录元数据动态生成纯声明式工具描述（无主观设计指导，避免与 catalog 漂移）。
 */
export function buildGenUiToolDescription(
  extraComponents?: readonly GenUiCatalogComponentMeta[],
): string {
  const entries = mergeCatalogMeta(extraComponents)
  return [
    '渲染声明式交互 UI 卡片（纯展示与本地交互，不修改文件）。',
    '参数契约：`{ title, summary?, root, elements, state?, computed?, sharedScope?, submitLabel?, targetId? }`；每个 element 为 `{ type, props?, children?, visibleWhen? }`，`children` 为子元素 ID 数组（支持嵌套对象自动拍平与常见属性别名归一化）。',
    GEN_UI_EXPRESSION_LINE,
    GEN_UI_STATE_TYPE_LINE,
    GEN_UI_SCOPE_LINE,
    `可用组件目录（共 ${entries.length} 种）：`,
    ...formatCatalogSection(entries),
    GEN_UI_CALL_TOOL_LINE,
    '调用成功后可用 ```montree-present 围栏（正文只写返回的 id）在正文段落间引用卡片；传入已有卡片的 `targetId` 或使用 `patch_ui` 可原地更新卡片。',
  ].join('\n')
}

/**
 * 动态生成正文内联流式 ```` ```gen-ui ```` JSONL 通道的纯声明式协议说明。
 */
export function buildGenUiInlinePrompt(
  extraComponents?: readonly GenUiCatalogComponentMeta[],
): string {
  const entries = mergeCatalogMeta(extraComponents)
  return [
    '正文内联流式 GenUI 协议：在回答正文中使用 ```gen-ui 围栏输出 JSONL 指令（支持单行或自然缩进的多行 JSON 对象，长 SvgVisual / 嵌套 Grid 可直接换行书写，前端边流式边渐进渲染；普通解释段落请写在卡片外 Markdown，卡片只放结构化视图/交互控件）：',
    '- 元信息行（可选）：`{"meta":{"title":"标题","summary":"可选摘要","chrome":"minimal|bare|card"}}`（内联默认 minimal 轻壳；纯胶囊条或极简微卡可用 bare 无壳）',
    '- 状态与公式行（可选）：`{"state":{"rate":8},"computed":{"years":"round(72 / rate)"}}`',
    '- 极简顺序元素行（推荐，免写 root/id/children，自动按顺序垂直排布）：`{"type":"Slider","props":{"id":"rate","label":"年化","min":1,"max":20}}`、`{"type":"Metric","props":{"label":"翻倍年数","value":"{{years}} 年"}}`',
    '- 嵌套布局行（Grid/Tabs/Stepper 支持单行内联 `children:[{"type":"...","props":{...}}]` 自动拍平，无需手工维护 ID；也可显式写 id/children）：`{"type":"Grid","props":{"columns":2},"children":[{"type":"Metric","props":{"label":"A","value":"1"}}]}`；删除可用 `{"op":"remove","id":"a"}`',
    '- 黄金范例 1（零 ID 交互切换）：\n  `{"meta":{"title":"架构对比"}}`\n  `{"state":{"view":"flow"}}`\n  `{"type":"Segmented","props":{"id":"view","options":[{"value":"flow","label":"流程"},{"value":"check","label":"清单"}]}}`\n  `{"type":"Checklist","visibleWhen":"view==\'check\'","props":{"id":"c","items":["验证边界","收敛工具","补齐测试"]}}`',
    '- 黄金范例 2（安全内联矢量图 + 0ms 滑块联动，SVG 属性用单引号）：\n  `{"state":{"pct":60},"computed":{"w":"pct * 2"}}`\n  `{"type":"Slider","props":{"id":"pct","label":"占比","min":10,"max":100,"unit":"%"}}`\n  `{"type":"SvgVisual","props":{"svg":"<svg viewBox=\'0 0 220 36\'><rect x=\'0\' y=\'8\' width=\'{{w}}\' height=\'20\' rx=\'6\' fill=\'var(--chart-1)\'/><text x=\'8\' y=\'22\' fill=\'var(--primary-foreground)\' font-size=\'11\'>{{pct}}%</text></svg>"}}`',
    GEN_UI_EXPRESSION_LINE,
    GEN_UI_STATE_TYPE_LINE,
    GEN_UI_SCOPE_LINE,
    `可用组件目录（共 ${entries.length} 种）：`,
    ...formatCatalogSection(entries),
    GEN_UI_CALL_TOOL_LINE,
  ].join('\n')
}

/**
 * 跨模型安全、零递归 `$ref` 的标准 MCP 工具定义描述与 JSON Schema。
 * 任意集成 `@yitom/chat-ui` 的 MCP 服务端均可直接复用注册 `render_ui` / `montree_render_ui`。
 */
export const GEN_UI_TOOL_DESCRIPTION = buildGenUiToolDescription()

const GEN_UI_FORGIVING_CHILDREN_SCHEMA = {
  anyOf: [
    {
      type: 'array',
      items: {
        anyOf: [{ type: 'string', maxLength: 80 }, { type: 'object' }],
      },
    },
    { type: 'object' },
  ],
  description: '子元素 ID 字符串数组（也兼容嵌套子组件对象或对象数组，自动拍平）',
} as const

export const GEN_UI_TOOL_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    sharedScope: {
      type: 'string', pattern: GEN_UI_SHARED_SCOPE_RE.source, maxLength: 40,
      description: '可选：在同一个共享域内跨卡片联动状态',
    },
    targetId: { type: 'string', maxLength: 160, description: '可选：传入已有卡片 ID 进行整卡替换/复用同一卡位' },
    title: { type: 'string', maxLength: 200, description: '卡片标题' },
    summary: { type: 'string', maxLength: 1000, description: '可选副标题或一句话摘要' },
    chrome: { type: 'string', enum: ['card', 'minimal', 'bare'], description: '可选外壳样式：minimal 轻壳、bare 无框嵌入、card 完整标题栏' },
    root: { type: 'string', maxLength: 80, description: '可选根元素 ID（缺省时自动推断首个或 root 节点）' },
    elements: {
      type: 'object',
      description: '扁平元素映射表：{ [id]: { type, props?, children?, visibleWhen? } }',
      additionalProperties: {
        type: 'object',
        properties: {
          type: { type: 'string', maxLength: 80 },
          props: { type: 'object' },
          children: GEN_UI_FORGIVING_CHILDREN_SCHEMA,
          visibleWhen: { type: 'string', maxLength: GEN_UI_MAX_EXPR_CHARS, description: '可选本地条件显隐表达式（如 "p95 > threshold"）' },
        },
        required: ['type'],
      },
    },
    spec: { type: 'object', description: '可选：直接传入完整 GenUiSpec 对象' },
    type: { type: 'string', maxLength: 80, description: '可选：单根嵌套模式下的根组件类型' },
    props: { type: 'object', description: '可选：单根嵌套模式下的根组件属性' },
    children: GEN_UI_FORGIVING_CHILDREN_SCHEMA,
    visibleWhen: { type: 'string', maxLength: GEN_UI_MAX_EXPR_CHARS, description: '可选：单根嵌套模式下的根元素条件显隐表达式' },
    state: { type: 'object', description: '可选初始交互状态（按控件 id 映射）' },
    computed: {
      type: 'object',
      description: '可选本地 0ms 实时衍生计算映射：{ [key]: "expr" }，支持算术/比较/逻辑/三元及 has/count/sum/min/max/clamp/round/abs/if；各 computed 键可按任意顺序互相引用（复杂公式建议拆成多个中间键，单条 ≤ 1200 字符）',
      additionalProperties: { type: 'string', maxLength: GEN_UI_MAX_EXPR_CHARS },
    },
    submitLabel: { type: 'string', maxLength: 120, description: '可选默认提交按钮文案' },
  },
  required: ['title'],
} as const

export const GEN_UI_PATCH_TOOL_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    targetId: { type: 'string', maxLength: 160, description: '目标卡片的 resultId（如 present-gen-ui-xxx 或 inline-gen-ui-xxx）' },
    title: { type: 'string', maxLength: 200, description: '可选：更新卡片标题' },
    summary: { type: ['string', 'null'], maxLength: 1000, description: '可选：更新或清空摘要' },
    chrome: { type: ['string', 'null'], enum: ['card', 'minimal', 'bare', null], description: '可选：切换外壳样式或恢复默认（传 null）' },
    root: { type: 'string', maxLength: 80, description: '可选：切换根元素 ID' },
    state: { type: 'object', description: '可选：浅合并到 spec.state 的状态键值对' },
    computed: {
      type: 'object',
      description: '可选：更新或删除（传 null）computed 表达式',
      additionalProperties: { type: ['string', 'null'], maxLength: GEN_UI_MAX_EXPR_CHARS },
    },
    upsertElements: {
      type: 'object',
      description: '可选：新增或覆盖 elements 节点映射表',
      additionalProperties: {
        type: 'object',
        properties: {
          type: { type: 'string', maxLength: 80 },
          props: { type: 'object' },
          children: GEN_UI_FORGIVING_CHILDREN_SCHEMA,
          visibleWhen: { type: 'string', maxLength: GEN_UI_MAX_EXPR_CHARS },
        },
        required: ['type'],
      },
    },
    removeElements: {
      type: 'array',
      items: { type: 'string', maxLength: 80 },
      description: '可选：要删除的元素 ID 列表',
    },
    submitLabel: { type: ['string', 'null'], maxLength: 120, description: '可选：更新或清空提交按钮兜底文案' },
  },
  required: ['targetId'],
} as const
