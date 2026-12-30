import { FORBIDDEN_GEN_UI_KEYS, isPlainGenUiObject, sanitizeGenUiRecord } from '@yitom/genui-core'

/** iframe 桥接载荷上限（严格控制在 2KiB 消息体预算内，不携带 IPC 方法或执行代码）。 */
export const REACT_ARTIFACT_REQUEST_MAX_BYTES = 1536
export const REACT_ARTIFACT_LINK_MAX_BYTES = 1024

export interface ReactArtifactBuildError {
  phase: 'compile' | 'runtime'
  message: string
  code?: string
  resultId: string
  title: string
  committed: boolean
}

export interface ReactArtifactHostActionPayload {
  action: string
  payload?: Record<string, unknown>
}

export interface ReactArtifactModelContextPayload {
  state?: Record<string, unknown>
  summary?: string
}

export interface ReactArtifactToolCallPayload {
  callId: string
  toolName: string
  args: Record<string, unknown>
}

function withinBytes(value: unknown, maxBytes: number): boolean {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength <= maxBytes
  } catch {
    return false
  }
}

export function parseReactArtifactRequest(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const text = value.trim()
  return new TextEncoder().encode(text).byteLength <= REACT_ARTIFACT_REQUEST_MAX_BYTES ? text : null
}

/** 校验来自 ReactArtifact 沙箱的只读宿主动作。 */
export function parseReactArtifactHostAction(value: unknown): ReactArtifactHostActionPayload | null {
  if (!isPlainGenUiObject(value) || typeof value.action !== 'string') return null
  const action = value.action.trim()
  if (!action || action.length > 80 || FORBIDDEN_GEN_UI_KEYS.has(action)) return null
  const payload = value.payload !== undefined ? sanitizeGenUiRecord(value.payload) : undefined
  const out: ReactArtifactHostActionPayload = {
    action,
    ...(payload && Object.keys(payload).length > 0 ? { payload } : {}),
  }
  return withinBytes(out, REACT_ARTIFACT_REQUEST_MAX_BYTES) ? out : null
}

/** 校验来自 ReactArtifact 沙箱的轻状态上下文上报。 */
export function parseReactArtifactModelContext(value: unknown): ReactArtifactModelContextPayload | null {
  if (!isPlainGenUiObject(value)) return null
  const state = value.state !== undefined ? sanitizeGenUiRecord(value.state) : undefined
  const summary =
    typeof value.summary === 'string' && value.summary.trim()
      ? value.summary.trim().slice(0, 400)
      : undefined
  if (!summary && (!state || Object.keys(state).length === 0)) return null
  const out: ReactArtifactModelContextPayload = {
    ...(state && Object.keys(state).length > 0 ? { state } : {}),
    ...(summary ? { summary } : {}),
  }
  return withinBytes(out, REACT_ARTIFACT_REQUEST_MAX_BYTES) ? out : null
}

/** 校验来自 ReactArtifact 沙箱的结构化工具代理请求。 */
export function parseReactArtifactToolCall(value: unknown): ReactArtifactToolCallPayload | null {
  if (!isPlainGenUiObject(value)) return null
  const callId = typeof value.callId === 'string' ? value.callId.trim() : ''
  const toolName = typeof value.toolName === 'string' ? value.toolName.trim() : ''
  if (
    !callId ||
    callId.length > 80 ||
    FORBIDDEN_GEN_UI_KEYS.has(callId) ||
    !toolName ||
    toolName.length > 120 ||
    FORBIDDEN_GEN_UI_KEYS.has(toolName)
  ) {
    return null
  }
  const args = value.args !== undefined ? sanitizeGenUiRecord(value.args) : {}
  if (!args) return null
  const out: ReactArtifactToolCallPayload = { callId, toolName, args }
  return withinBytes(out, REACT_ARTIFACT_REQUEST_MAX_BYTES) ? out : null
}

/** 校验来自 ReactArtifact 沙箱的外部链接打开请求（仅放行 http / https）。 */
export function parseReactArtifactOpenLink(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw || new TextEncoder().encode(raw).byteLength > REACT_ARTIFACT_LINK_MAX_BYTES) return null
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.toString()
  } catch {
    return null
  }
}
