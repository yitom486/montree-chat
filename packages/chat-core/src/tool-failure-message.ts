/**
 * 将工具失败的原始文案译成聊天气泡内可读的业务说明。
 * 原始报错默认不直接当正文甩给用户，而是提取脱敏单行摘要供按需展开。
 */

export interface ToolFailureExplanation {
  /** 标题行短后缀（折叠可见） */
  headline: string
  /** 展开区正文 */
  body: string
  /** 脱敏/截断后的单行原始技术原因（供折叠明细查看） */
  rawSummary?: string
  /** 是否需要用户介入（如先打开文档、重建索引、重连工作目录等）；false 表示中间可自愈或自动重试类失败 */
  actionable?: boolean
}

interface Rule {
  test: (raw: string, title: string, toolKind: string) => boolean
  headline: string
  body: string
  actionable: boolean
}

function isMontreeTool(raw: string, title: string): boolean {
  return /\bmontree[_:.]/i.test(title) || /mcp[._-]+montree/i.test(title) || /montree_(?:read|present|render_ui|patch_ui|propose_mark|suggest_chapters|generate_diagram|cross_reference|inspect_content)/i.test(raw) || /快照桥|罗盘索引|生成式 UI/.test(raw)
}

function isWebSearchTool(title: string, toolKind: string): boolean {
  if (isMontreeTool('', title)) return false
  if (toolKind === 'search') return true
  return /\bon\s+Web$/i.test(title) || /\b(?:web_?search|search_web|google_?search|bing_?search)\b/i.test(title)
}

function isWebFetchTool(title: string, toolKind: string): boolean {
  if (isMontreeTool('', title)) return false
  if (toolKind === 'fetch') return true
  return /\b(?:web_?fetch|fetch_?url|fetch_?web|http_?get|curl)\b/i.test(title)
}

/** 提取适合排障查看的脱敏单行失败原因，剥离堆栈帧。 */
export function extractSafeRawFailureSummary(raw: string): string | undefined {
  if (!raw) return undefined
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^at\s+\S+/.test(line))
  const picked = (lines[0] ?? raw).replace(/\s+/g, ' ').trim()
  if (!picked) return undefined
  return picked.length > 160 ? `${picked.slice(0, 159)}…` : picked
}

const RULES: Rule[] = [
  {
    test: (raw, title) => /mcp.*startup/i.test(title) && /os error 267|目录名称无效|invalid.*directory/i.test(raw),
    headline: '工具启动目录无效',
    body: 'Montree 工具未能启动：会话的工作目录无效。请重新连接助手；也可以重新打开有效的工作区后连接。',
    actionable: true,
  },
  {
    test: (raw, title) => /mcp.*startup/i.test(title) || /MCP server.*failed to start|MCP startup failed/i.test(raw),
    headline: '工具服务启动失败',
    body: '助手已连接，但 Montree 工具服务未能启动。请重新连接助手；若仍失败，请检查工具启动日志。',
    actionable: true,
  },
  {
    test: (raw) => /快照桥未就绪|稍后重试/.test(raw),
    headline: '阅读上下文未就绪',
    body: '暂时还连不上当前阅读内容，请稍等片刻后再问，或重新打开一下文档。',
    actionable: true,
  },
  {
    test: (raw, title) => /没有可用窗口|快照请求超时/.test(raw) || (/超时：|timeout/i.test(raw) && isMontreeTool(raw, title)),
    headline: '未能取到当前页内容',
    body: '没能及时从当前窗口读到正文。请确认已打开电子书或在线文档，并让阅读区保持在前台后再试。',
    actionable: true,
  },
  {
    test: (raw) => /scope=chapter|flatIndex 或 title|需要 flatIndex/.test(raw),
    headline: '未指定要读的章节',
    body: '这次读取需要明确章节（目录序号或标题）。可先打开目录所在章节，或换种方式提问。',
    actionable: false,
  },
  {
    test: (raw) => /先建立罗盘索引|手动单页识别/.test(raw),
    headline: '全书检索需要罗盘索引',
    body: '这本书还没有建立罗盘索引，全书检索不会擅自整书识别。可先建立罗盘索引，或在工具栏点「识别本页」逐页识别后再问。',
    actionable: true,
  },
  {
    test: (raw) => /scope=search|需要非空的 query|query 参数/.test(raw),
    headline: '缺少搜索关键词',
    body: '全文检索需要具体关键词。请换一句带关键词的问题，或先划选原文再提问。',
    actionable: false,
  },
  {
    test: (raw) => /需要 scope:|scope: toc/.test(raw),
    headline: '读取方式不完整',
    body: '这次没有说明要读目录、当前页还是某一章。直接描述你想了解的部分即可，助手会再试一次。',
    actionable: false,
  },
  {
    test: (raw) => /suggest_chapters|需要非空 chapters/.test(raw),
    headline: '章节建议参数不完整',
    body: '批量划重点需要先给出候选章节列表。可先让助手浏览目录，再指定章节。',
    actionable: false,
  },
  {
    test: (raw) => /propose_mark|需要 excerpt|marks 之一|仅传 note/.test(raw),
    headline: '标记提议缺少原文',
    body: '添加批注或高亮需要对应的原文摘录，或先在书中划选一段文字。',
    actionable: true,
  },
  {
    test: (raw) => /未就绪|未打开|没有打开|请先打开/.test(raw),
    headline: '还没有打开可读文档',
    body: '当前没有可供助手读取的电子书或在线文档。请先打开文件或网页，再继续提问。',
    actionable: true,
  },
  {
    test: (raw) => /未知工具/.test(raw),
    headline: '工具不可用',
    body: '助手调用了当前版本不支持的能力。可换一种问法，或更新到新版本后再试。',
    actionable: true,
  },
  {
    test: (raw) => /ENOENT|spawn/i.test(raw),
    headline: '本机运行环境有问题',
    body: '启动或访问本机组件失败。请确认 Agent 相关依赖已安装，然后重新连接后再试。',
    actionable: true,
  },
  {
    test: (raw) => /未在阅读器中加载的在线网页|在线文档外部章节|Web Fetch 或 Web Search/i.test(raw),
    headline: '在线章节建议联网读取',
    body: '目标章节为未在阅读区打开的外部网页。助手已获取对应链接，可直接使用联网检索或网页抓取工具读取该内容。',
    actionable: false,
  },
  {
    test: (raw) => /关闭「生成式 UI」/.test(raw),
    headline: '已关闭生成式 UI',
    body: '当前在 Agent 设置中关闭了「生成式 UI」，如需使用交互卡片，可在设置中开启后再试。',
    actionable: true,
  },
  {
    test: (raw, title) => /montree_render_ui|montree_patch_ui/i.test(title) || /montree_render_ui|montree_patch_ui|gen-ui/.test(raw),
    headline: '交互卡片校验未通过',
    body: '这次交互界面参数未通过格式校验，助手通常会自动修正并重新生成；若未自动恢复，可再发一次请求。',
    actionable: false,
  },
  {
    test: (raw) => /工具参数无效|invalid.?params|schema validation|maxLength|must NOT have|validation failed/i.test(raw),
    headline: '工具参数校验未通过',
    body: '本次工具调用的参数不符合格式要求，助手通常会自动调整参数后重试。',
    actionable: false,
  },
  {
    test: (raw, title) => /montree_read|mcp\.montree\.montree_read/i.test(title) || /montree_read/.test(raw),
    headline: '未能读取阅读内容',
    body: '这次没能从当前阅读内容取到数据。请确认文档已打开且页面已加载完成，然后再问一次。',
    actionable: true,
  },
  {
    test: (raw, title, kind) => isWebSearchTool(title, kind) && /429|rate.?limit|too many requests|quota/i.test(raw),
    headline: '联网检索受限',
    body: '这次联网检索触发了频次限制或配额上限；若助手已基于其余检索结果继续回答，通常无需处理。',
    actionable: false,
  },
  {
    test: (raw, title, kind) => isWebSearchTool(title, kind) && /timeout|timed out|ETIMEDOUT|deadline|超时/i.test(raw),
    headline: '联网检索超时',
    body: '这次联网检索响应超时，可能受网络波动影响；若助手已基于其余检索结果继续回答，通常无需处理。',
    actionable: false,
  },
  {
    test: (raw, title, kind) => isWebSearchTool(title, kind) && /abort|cancel/i.test(raw),
    headline: '联网检索已中止',
    body: '这次联网检索在完成前被取消或并发中止；若助手已基于其余结果继续回答，通常无需处理。',
    actionable: false,
  },
  {
    test: (_raw, title, kind) => isWebSearchTool(title, kind),
    headline: '联网检索未成功',
    body: '这次联网检索未能拿到结果，可能受网络波动或上游限制影响；若助手已基于其余结果继续回答，通常无需处理。',
    actionable: false,
  },
  {
    test: (raw, title, kind) => isWebFetchTool(title, kind) && /timeout|timed out|ETIMEDOUT|deadline|超时/i.test(raw),
    headline: '网页读取超时',
    body: '目标网页未能及时响应；若助手已基于其它来源继续回答，通常无需处理。',
    actionable: false,
  },
  {
    test: (raw, title, kind) => isWebFetchTool(title, kind) && /403|404|429|forbidden|blocked|cloudflare|captcha/i.test(raw),
    headline: '网页访问受限',
    body: '目标网页拒绝或限制了直接抓取；如需深度查看，可尝试改用其它公开来源或手动打开页面。',
    actionable: false,
  },
  {
    test: (_raw, title, kind) => isWebFetchTool(title, kind),
    headline: '网页读取未成功',
    body: '未能顺利获取该网页内容，可能受网络或站点限制影响。',
    actionable: false,
  },
  {
    test: (raw, title) => !isMontreeTool(raw, title) && /ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|socket hang up|network error|tls|ssl|50[0234]|429|rate.?limit|too many requests/i.test(raw),
    headline: '网络请求未成功',
    body: '这次外部网络请求受到连接波动或上游服务限制影响；若助手已基于其余步骤继续回答，通常无需处理。',
    actionable: false,
  },
  {
    test: (raw, title) => !isMontreeTool(raw, title) && /timeout|timed out|ETIMEDOUT|deadline|超时/i.test(raw),
    headline: '请求超时',
    body: '这次外部步骤响应超时；若助手已基于其余步骤继续回答，通常无需处理。',
    actionable: false,
  },
]

const FALLBACK: ToolFailureExplanation = {
  headline: '操作未成功',
  body: '这次工具调用没有完成。你可以换个说法再试，或先确认当前打开的是电子书 / 在线文档。',
  actionable: true,
}

/** 去掉过长、过「工程师味」的原文，仅作规则匹配输入。 */
export function normalizeToolFailureRaw(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

/**
 * @param raw 工具返回或 status=failed 时携带的原文（可空）
 * @param toolTitle 气泡标题，如 mcp.montree.montree_read
 * @param toolKind 工具分类，如 read / search / fetch / execute
 */
export function explainToolFailure(raw: string, toolTitle?: string, toolKind?: string): ToolFailureExplanation {
  const text = normalizeToolFailureRaw(raw)
  const title = (toolTitle ?? '').trim()
  const kind = (toolKind ?? '').trim().toLowerCase()
  const rawSummary = extractSafeRawFailureSummary(raw)

  if (!text && !title && !kind) return FALLBACK

  for (const rule of RULES) {
    if (rule.test(text, title, kind)) {
      return {
        headline: rule.headline,
        body: rule.body,
        actionable: rule.actionable,
        ...(rawSummary ? { rawSummary } : {}),
      }
    }
  }

  const montreeScoped = isMontreeTool(text, title)
  if (!montreeScoped) {
    return {
      headline: FALLBACK.headline,
      body: '这次外部步骤未能完成；若助手已继续给出完整回答，通常无需额外处理。',
      actionable: false,
      ...(rawSummary ? { rawSummary } : {}),
    }
  }

  // Montree 工具命中未知报错：保留阅读文档引导且不直接把英文堆栈甩到正文
  if (text) {
    return {
      headline: FALLBACK.headline,
      body: '这次没能完成该步骤。若刚打开文档，可稍等加载后再问；仍不行可换种问法。',
      actionable: true,
      ...(rawSummary ? { rawSummary } : {}),
    }
  }
  return FALLBACK
}
