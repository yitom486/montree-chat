/**
 * 通用声明式 Generative UI 契约（扁平元素表，对齐 json-render 范式）。
 *
 * 设计要点：
 * 1. 扁平 `{ root, elements, state? }` 结构：零递归 `$ref`，全模型（Codex / Claude / Gemini / DeepSeek）兼容。
 * 2. 容错解析：校验结构与安全边界（防循环/超深/原型污染/超体积），但对未知组件类型与多余属性宽容保留，
 *    交由渲染层优雅降级，不因单个小字段整单拒收。
 * 3. 与任何领域业务（如阅读器章节）零绑定；同时导出标准 MCP 工具 schema 与构造器供任意宿主复用。
 */

export const GEN_UI_MAX_BYTES = 64 * 1024
export const GEN_UI_MAX_ELEMENTS = 250
export const GEN_UI_MAX_DEPTH = 14
export const GEN_UI_MAX_ID_CHARS = 80
export const GEN_UI_MAX_TEXT_CHARS = 8000
export const GEN_UI_MAX_SUBMIT_BYTES = 8 * 1024
export const GEN_UI_MAX_COMPUTED = 32
export const GEN_UI_MAX_EXPR_CHARS = 400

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
  'Table',
  'Chart',
  'Diagram',
  'Timeline',
  'CodeBlock',
  'Select',
  'Switch',
  'Slider',
  'Input',
  'Checklist',
  'Button',
] as const

export type GenUiBuiltinType = (typeof GEN_UI_BUILTIN_TYPES)[number]

export interface GenUiElement {
  /** 组件类型名（内置 19 种或宿主 catalog 注册的自定义类型；未知类型渲染降级提示） */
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
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 递归清洗纯 JSON 数据：去除原型污染键与非法值，限制深度防畸形载荷。 */
function sanitizeJsonValue(value: unknown, depth = 0): unknown {
  if (depth > 16) return undefined
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string') {
    return value.length > GEN_UI_MAX_TEXT_CHARS ? value.slice(0, GEN_UI_MAX_TEXT_CHARS) : value
  }
  if (Array.isArray(value)) {
    const out: unknown[] = []
    for (let i = 0; i < value.length && out.length < 500; i += 1) {
      const cleaned = sanitizeJsonValue(value[i], depth + 1)
      if (cleaned !== undefined) out.push(cleaned)
    }
    return out
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    let count = 0
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k) || count >= 200) continue
      const cleaned = sanitizeJsonValue(v, depth + 1)
      if (cleaned !== undefined) {
        out[k] = cleaned
        count += 1
      }
    }
    return out
  }
  return undefined
}

function sanitizeRecord(value: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(value)) return undefined
  const cleaned = sanitizeJsonValue(value, 0)
  return isPlainObject(cleaned) ? cleaned : undefined
}

/**
 * 容错归一化与安全校验：返回干净的 `GenUiSpec` 或明确错误文案。
 * 拒绝场景仅限真正不可渲染或危险的结构（缺 root、空表、环、超深、超 64KiB）。
 */
export function normalizeGenUiSpec(
  raw: unknown,
): { ok: true; value: GenUiSpec } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'gen-ui 缺少合法的 spec 对象（需要 root 与 elements）' }
  }
  const root = typeof raw.root === 'string' ? raw.root.trim() : ''
  if (!root || root.length > GEN_UI_MAX_ID_CHARS || FORBIDDEN_KEYS.has(root)) {
    return { ok: false, error: 'gen-ui 缺少合法的 root 元素 ID' }
  }
  if (!isPlainObject(raw.elements)) {
    return { ok: false, error: 'gen-ui 缺少合法的 elements 元素映射表' }
  }
  const entries = Object.entries(raw.elements)
  if (entries.length === 0) {
    return { ok: false, error: 'gen-ui elements 不能为空' }
  }
  if (entries.length > GEN_UI_MAX_ELEMENTS) {
    return { ok: false, error: `gen-ui 元素数超过上限（最多 ${GEN_UI_MAX_ELEMENTS} 个）` }
  }

  const elements: Record<string, GenUiElement> = {}
  for (const [rawId, rawEl] of entries) {
    const id = rawId.trim()
    if (!id || id.length > GEN_UI_MAX_ID_CHARS || FORBIDDEN_KEYS.has(id)) continue
    if (!isPlainObject(rawEl)) continue
    const type = typeof rawEl.type === 'string' ? rawEl.type.trim() : ''
    if (!type || type.length > GEN_UI_MAX_ID_CHARS || FORBIDDEN_KEYS.has(type)) continue
    const props = sanitizeRecord(rawEl.props)
    const visibleWhen =
      typeof rawEl.visibleWhen === 'string' && rawEl.visibleWhen.trim()
        ? rawEl.visibleWhen.trim().slice(0, GEN_UI_MAX_EXPR_CHARS)
        : undefined
    const children = Array.isArray(rawEl.children)
      ? rawEl.children
          .filter((c): c is string => typeof c === 'string' && c.trim().length > 0 && !FORBIDDEN_KEYS.has(c.trim()))
          .map((c) => c.trim())
      : undefined
    elements[id] = {
      type,
      ...(props && Object.keys(props).length > 0 ? { props } : {}),
      ...(children && children.length > 0 ? { children } : {}),
      ...(visibleWhen ? { visibleWhen } : {}),
    }
  }

  if (!elements[root]) {
    return { ok: false, error: `gen-ui root="${root}" 在 elements 中不存在或类型无效` }
  }

  // 环检测与最大深度校验（只遍历从 root 可达的子树，忽略悬空引用）
  const visiting = new Set<string>()
  const visit = (id: string, depth: number): string | null => {
    if (depth > GEN_UI_MAX_DEPTH) {
      return `gen-ui 嵌套深度超过上限（最多 ${GEN_UI_MAX_DEPTH} 层）`
    }
    if (visiting.has(id)) {
      return `gen-ui 存在循环引用（元素 "${id}"）`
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
  if (treeErr) return { ok: false, error: treeErr }

  const state = sanitizeRecord(raw.state)
  let computed: Record<string, string> | undefined
  if (isPlainObject(raw.computed)) {
    const cleanedComputed: Record<string, string> = {}
    let count = 0
    for (const [rawKey, rawExpr] of Object.entries(raw.computed)) {
      if (count >= GEN_UI_MAX_COMPUTED) break
      const key = rawKey.trim()
      if (!key || key.length > GEN_UI_MAX_ID_CHARS || FORBIDDEN_KEYS.has(key)) continue
      if (typeof rawExpr !== 'string') continue
      const expr = rawExpr.trim()
      if (!expr) continue
      cleanedComputed[key] = expr.slice(0, GEN_UI_MAX_EXPR_CHARS)
      count += 1
    }
    if (Object.keys(cleanedComputed).length > 0) {
      computed = cleanedComputed
    }
  }
  const spec: GenUiSpec = {
    root,
    elements,
    ...(state && Object.keys(state).length > 0 ? { state } : {}),
    ...(computed ? { computed } : {}),
  }

  if (utf8Bytes(JSON.stringify(spec)) > GEN_UI_MAX_BYTES) {
    return { ok: false, error: `gen-ui 超过 ${GEN_UI_MAX_BYTES / 1024}KiB 上限，请精简元素或数据量后重试` }
  }
  return { ok: true, value: spec }
}

/**
 * 跨模型安全、零递归 `$ref` 的标准 MCP 工具定义描述与 JSON Schema。
 * 任意集成 `@yitom/chat-ui` 的 MCP 服务端均可直接复用注册 `render_ui` / `montree_render_ui`。
 */
export const GEN_UI_TOOL_DESCRIPTION = [
  '在聊天中直接渲染原生主题的交互式声明式 UI 卡片（纯展示、不改文件、不依赖已打开文档）。不限于图表或仪表盘：请围绕当前问题自由设计最清晰的交互形态——如分步原理演进、概念分层深挖、知识翻卡自测、多维方案对照、原生 Mermaid 流程图/时序图/架构图、动态参数推演或混合组件组合。',
  '传入扁平元素表 `{ title, summary?, root, elements, state?, computed? }`，每个 element 为 `{ type, props?, children?, visibleWhen? }`，`children` 为子元素 ID 字符串数组。',
  '本地 0ms 实时联动（控件/步进器/开关变化瞬间重算指标、切换内容或图表参考线，无需请求模型）：',
  '- 在 `computed` 中定义表达式（支持 `+ - * / % < <= > >= == != && || ! ?:` 与 `has(arr,v)/count(arr)/sum/min/max/clamp/round/abs/if`），在 `Text`/`Metric`/`Progress`/`Badge`/`Callout`/`Table.rows`/`Chart.data`/`KeyValue` 中用 `{{expr}}` 插值，在任意元素用 `visibleWhen` 控制条件显隐。',
  '内置 25 种组件与常用 props：',
  '- 布局与导航：Stack({ direction?: "vertical"|"horizontal", gap?: "sm"|"md"|"lg", wrap?: boolean })、Grid({ columns?: 1|2|3|4, gap?: "sm"|"md"|"lg" })、Card({ title?, description? })、Tabs({ id?, tabs: [{ id, label }] }, children 与 tabs 对应)、Accordion({ items: [{ id?, title, subtitle?, badge?, content?, defaultOpen? }], multiple?: boolean }, 可用 children 按顺序嵌入复杂子组件)、Stepper({ id?, steps: [{ id?, title, subtitle?, description?, badge? }], defaultStep?: number }, 可用 children 按步切换子组件，支持绑定 state 联动)、Separator({ label? })',
  '- 展示与学习：Text({ content, variant?: "title"|"subtitle"|"body"|"muted"|"caption" }, 支持 **粗体** / *斜体* / `行内代码`)、Badge({ label, tone?: "neutral"|"primary"|"success"|"warning"|"danger" })、Callout({ title?, content, tone?: "info"|"success"|"warning"|"danger" })、Progress({ label?, value, valueFrom?, max?: 100 })、Metric({ label, value, valueFrom?, delta?, trend?: "up"|"down"|"neutral", hint? })、KeyValue({ items: [{ key, label?, value, hint?, tone? }], columns?: 1|2|3 })、FlipCard({ cards?: [{ id?, front, back, tag?, hint? }], front?, back?, tag?, hint?, columns?: 1|2|3 })',
  '- 数据与图解：Table({ columns: [{ key, label, align?: "left"|"right" }], rows, sortable?: boolean })、Chart({ chartType: "bar"|"line"|"area"|"pie"|"donut", title?, data, xKey?, series, threshold?, thresholdKey?, thresholdLabel?, height? })、Diagram({ code, title?, caption? }, 原生 Mermaid 流程图/时序图/状态机/架构图/ER/思维导图)、Timeline({ items: [{ title, time?, subtitle?, description?, status?: "done"|"active"|"pending" }] })、CodeBlock({ code, language?, title? })',
  '- 交互控件：Select({ id, label?, options: [{ value, label, description? }], multi?: boolean, defaultValue? })、Switch({ id, label, description?, defaultValue?: boolean })、Slider({ id, label?, min, max, step?, defaultValue?, unit? })、Input({ id, label?, placeholder?, defaultValue?, multiline?: boolean })、Checklist({ id, label?, strikethrough?: boolean, items: [{ id, label, checked?, note? }] })、Button({ label, action?: "submit"|"copy"|"reset"|"setState", payload?, variant?: "primary"|"secondary"|"outline"|"ghost" })',
  '成功后请用独立 ```montree-present 围栏（正文只写返回的 id）把卡片直接嵌入回答正文段落之间（即使未写围栏也会自动附着到本回合主回答）。',
].join('\n')

export const GEN_UI_TOOL_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', maxLength: 200, description: '卡片标题' },
    summary: { type: 'string', maxLength: 1000, description: '可选副标题或一句话摘要' },
    root: { type: 'string', maxLength: 80, description: '根元素 ID（必须在 elements 中存在）' },
    elements: {
      type: 'object',
      description: '扁平元素映射表：{ [id]: { type, props?, children?: string[], visibleWhen?: string } }',
      additionalProperties: {
        type: 'object',
        properties: {
          type: { type: 'string', maxLength: 80 },
          props: { type: 'object' },
          children: { type: 'array', items: { type: 'string', maxLength: 80 } },
          visibleWhen: { type: 'string', maxLength: 400, description: '可选本地条件显隐表达式（如 "p95 > threshold"）' },
        },
        required: ['type'],
      },
    },
    state: { type: 'object', description: '可选初始交互状态（按控件 id 映射）' },
    computed: {
      type: 'object',
      description: '可选本地 0ms 实时衍生计算映射：{ [key]: "expr" }，支持算术/比较/逻辑/三元及 has/count/sum/min/max/clamp/round/abs/if',
      additionalProperties: { type: 'string', maxLength: 400 },
    },
    submitLabel: { type: 'string', maxLength: 120, description: '可选默认提交按钮文案' },
  },
  required: ['title', 'root', 'elements'],
} as const
