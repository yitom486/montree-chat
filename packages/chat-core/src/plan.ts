import type { ChatMessage } from './chat-message.js'

export type AcpPlanEntryStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'blocked'
  | 'skipped'
  | (string & {})

export interface AcpPlanEntry {
  content: string
  priority?: string
  status?: AcpPlanEntryStatus
  /** 任务节点稳定 ID（供依赖引用与人工干预定位） */
  id?: string
  /** 前置依赖任务 ID 列表 */
  dependsOn?: string[]
  /** 该任务步骤关联的工具调用 ID 列表 */
  toolCallIds?: string[]
  /** 该任务步骤关联的呈现产物 ID 列表 */
  presentResultIds?: string[]
  /** 该任务步骤挂起的人工审批请求 ID */
  approvalRequestId?: string | number
  /** 任务步骤补充说明/失败原因摘要 */
  detail?: string
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed ? trimmed : undefined
}

function asStringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const out = value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
  return out.length > 0 ? out : undefined
}

function asRequestId(value: unknown): string | number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return asNonEmptyString(value)
}

/** 解析 ACP `plan` / `plan_update` / `plan_removed` 中的 planId、title 与 markdown 计划字段。 */
export function parseAcpPlanMeta(update: Record<string, unknown>): {
  planId?: string
  title?: string
  markdown?: string
  filePath?: string
} {
  const nested =
    update.plan && typeof update.plan === 'object' && !Array.isArray(update.plan)
      ? (update.plan as Record<string, unknown>)
      : null
  const planId = asNonEmptyString(nested?.planId ?? nested?.id ?? update.planId)
  const title = asNonEmptyString(nested?.title ?? update.title)
  const source = nested ?? update
  const isMarkdownShape =
    source.type === 'markdown' ||
    (!Array.isArray(source.entries) && typeof source.content === 'string' && source.content.trim().length > 0)
  const markdown =
    isMarkdownShape && typeof source.content === 'string' && source.content.trim()
      ? source.content
      : undefined
  const filePath = isMarkdownShape ? asNonEmptyString(source.path) : undefined
  return {
    ...(planId ? { planId } : {}),
    ...(title ? { title } : {}),
    ...(markdown ? { markdown } : {}),
    ...(filePath ? { filePath } : {}),
  }
}

/** 解析 ACP v1 `plan` / v2 `plan_update` 中的 entries */
export function parseAcpPlanEntries(update: Record<string, unknown>): AcpPlanEntry[] {
  let raw: unknown = update.entries

  if (!Array.isArray(raw) && update.plan && typeof update.plan === 'object') {
    const plan = update.plan as Record<string, unknown>
    raw = plan.entries
  }

  if (!Array.isArray(raw)) return []

  const entries: AcpPlanEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    if (typeof row.content !== 'string' || !row.content.trim()) continue

    const id = asNonEmptyString(row.id ?? row.stepId ?? row.step_id)
    const dependsOn = asStringList(row.dependsOn ?? row.depends_on)
    const toolCallIds = asStringList(row.toolCallIds ?? row.tool_call_ids)
    const presentResultIds = asStringList(row.presentResultIds ?? row.present_result_ids)
    const approvalRequestId = asRequestId(row.approvalRequestId ?? row.approval_request_id)
    const detail = asNonEmptyString(row.detail ?? row.summary)

    entries.push({
      content: row.content.trim(),
      priority: typeof row.priority === 'string' ? row.priority : undefined,
      status: typeof row.status === 'string' ? row.status : 'pending',
      ...(id ? { id } : {}),
      ...(dependsOn ? { dependsOn } : {}),
      ...(toolCallIds ? { toolCallIds } : {}),
      ...(presentResultIds ? { presentResultIds } : {}),
      ...(approvalRequestId !== undefined ? { approvalRequestId } : {}),
      ...(detail ? { detail } : {}),
    })
  }
  return entries
}

export function summarizePlanProgress(entries: AcpPlanEntry[]): {
  total: number
  completed: number
  inProgress: number
  active: boolean
} {
  const total = entries.length
  const completed = entries.filter((e) => e.status === 'completed').length
  const inProgress = entries.filter((e) => e.status === 'in_progress').length
  const active = entries.some((e) => e.status === 'pending' || e.status === 'in_progress')
  return { total, completed, inProgress, active }
}

export interface PlanProgressDetails {
  total: number
  completed: number
  inProgress: number
  pending: number
  failed: number
  blocked: number
  skipped: number
  active: boolean
}

export function summarizePlanDetails(entries: AcpPlanEntry[]): PlanProgressDetails {
  let completed = 0
  let inProgress = 0
  let pending = 0
  let failed = 0
  let blocked = 0
  let skipped = 0
  for (const e of entries) {
    const s = e.status ?? 'pending'
    if (s === 'completed') completed += 1
    else if (s === 'in_progress') inProgress += 1
    else if (s === 'failed') failed += 1
    else if (s === 'blocked') blocked += 1
    else if (s === 'skipped') skipped += 1
    else pending += 1
  }
  return {
    total: entries.length,
    completed,
    inProgress,
    pending,
    failed,
    blocked,
    skipped,
    active: pending > 0 || inProgress > 0,
  }
}

export interface LinkedPlanEntry {
  key: string
  entry: AcpPlanEntry
  linkedTools: ChatMessage[]
  linkedArtifacts: ChatMessage[]
  /** 尚未达到 completed 的前置依赖 ID */
  blockedBy: string[]
}

/**
 * 将计划条目与会话消息中的工具调用、呈现产物及前置依赖状态关联。
 */
export function linkPlanEntriesToMessages(
  entries: AcpPlanEntry[],
  messages: ChatMessage[],
): LinkedPlanEntry[] {
  const statusById = new Map<string, AcpPlanEntryStatus>()
  for (const entry of entries) {
    if (entry.id) {
      statusById.set(entry.id, entry.status ?? 'pending')
    }
  }

  const toolByCallId = new Map<string, ChatMessage>()
  const artifactByResultId = new Map<string, ChatMessage>()
  for (const msg of messages) {
    if (msg.role === 'tool' && msg.toolCallId) {
      toolByCallId.set(msg.toolCallId, msg)
    }
    if (msg.presentResult?.id) {
      artifactByResultId.set(msg.presentResult.id, msg)
    }
  }

  return entries.map((entry, index) => {
    const linkedTools: ChatMessage[] = []
    if (entry.toolCallIds) {
      for (const id of entry.toolCallIds) {
        const found = toolByCallId.get(id)
        if (found) linkedTools.push(found)
      }
    }
    const linkedArtifacts: ChatMessage[] = []
    if (entry.presentResultIds) {
      for (const id of entry.presentResultIds) {
        const found = artifactByResultId.get(id)
        if (found) linkedArtifacts.push(found)
      }
    }
    const blockedBy: string[] = []
    if (entry.dependsOn) {
      for (const depId of entry.dependsOn) {
        const depStatus = statusById.get(depId)
        if (depStatus !== 'completed') {
          blockedBy.push(depId)
        }
      }
    }
    return {
      key: entry.id ?? String(index),
      entry,
      linkedTools,
      linkedArtifacts,
      blockedBy,
    }
  })
}
