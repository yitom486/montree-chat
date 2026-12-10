// 自 `apps/desktop/src/components/agent/tools/ArtifactFrame.tsx` 整搬（M3d present 批，pure）：
// 隔离语义逐字（sandbox 仅 allow-scripts、宿主 CSP、来源+挂载 ID+2KiB 白名单、高度钳制/限频/微差忽略）。
// 解耦仅三处：`stripHostileHtmlHead` 内联包内复刻（宿主 `present-result-builder` 逐字）、
// `registerThemeParticipant/ThemeTransitionTarget` 内联包内复刻（宿主 `theme-transition` 逐字），
// 但注册表按包隔离后须由宿主回填通知：宿主 `applyThemeWithViewTransition` 经导出的
// `notifyArtifactThemeParticipants` 同步本集合（M4 主题回执修复；此前包内集合无人通知，
// 带 requestId 的回执路径成死代码，E2E 主题回执数为 0）。基础主题经 `colorScheme` postMessage 照常同步）、
// `useArtifactZoom` 改引同包相对 `./artifact-zoom-surface`；其余逐字。
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  GEN_UI_CHROME_MODES,
  parseReactArtifactHostAction,
  parseReactArtifactModelContext,
  parseReactArtifactOpenLink,
  parseReactArtifactRequest,
  parseReactArtifactToolCall,
  REACT_ARTIFACT_REQUEST_MAX_BYTES,
  type GenUiChrome,
} from '@yitom/contracts'
import { useArtifactZoom } from './artifact-zoom-surface.js'

import { assembleSandboxDocument } from './sandbox-html.js'

/** 宿主 `theme-transition.ThemeTransitionTarget` 逐字复刻（包内私有）。 */
export type ThemeTransitionTarget = 'light' | 'dark' | 'sepia'

const themeParticipants = new Set<(theme: ThemeTransitionTarget) => Promise<void>>()

/** 宿主 `theme-transition.registerThemeParticipant` 对等实现（包内集合；由宿主过渡函数经 `notifyArtifactThemeParticipants` 统一驱动）。 */
export function registerArtifactThemeParticipant(apply: (theme: ThemeTransitionTarget) => Promise<void>): () => void {
  themeParticipants.add(apply)
  return () => { themeParticipants.delete(apply) }
}

/**
 * 通知包内全部主题参与者（宿主 `applyThemeWithViewTransition` 在 160ms race 内调用；
 * 单个参与者异常不牵连其他，与宿主 `syncThemeParticipants` 同语义）。
 */
export async function notifyArtifactThemeParticipants(theme: ThemeTransitionTarget): Promise<void> {
  await Promise.all(
    [...themeParticipants].map((apply) => Promise.resolve().then(() => apply(theme)).catch(() => {})),
  )
}

/**
 * 隔离 iframe 共享宿主（I1）：内联 React 预览与 HTML 对话框共用同一套
 * srcDoc 构建、来源校验、挂载 ID、错误与高度处理。不复制安全逻辑，
 * 不另建 HtmlViewer，不开 allow-same-origin。
 */
export const ARTIFACT_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
  'img-src data:; font-src data:; connect-src \'none\'; object-src \'none\'; ' +
  "base-uri 'none'; form-action 'none'; frame-src 'none';"

/** 桥接消息上限（JSON 字节）：超限忽略，不带函数/IPC 名/路径 */
export const ARTIFACT_MESSAGE_MAX_BYTES = 2048
/** 高度钳制与上报限频 */
export const ARTIFACT_HEIGHT_MIN = 64
export const ARTIFACT_HEIGHT_MAX = 1200
export const ARTIFACT_HEIGHT_MIN_INTERVAL_MS = 300
/** 高度微差忽略阈值（px）：防 ResizeObserver 与 style.height 反馈循环抖动 */
export const ARTIFACT_HEIGHT_EPSILON_PX = 2
/** 来自不信任沙箱的轻上下文同步限频间隔（ms）与并发工具调用上限 */
export const ARTIFACT_MODEL_CONTEXT_MIN_INTERVAL_MS = 150
export const ARTIFACT_MAX_CONCURRENT_TOOL_CALLS = 4

export function newArtifactMountId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function hostScript(mountId: string, allowRequests: boolean): string {
  const requestApi = allowRequests
    ? `var seq=0;var pending={};window.addEventListener("message",function(e){var d=e.data;if(e.source!==parent||!d||d.mountId!==m||d.type!=="artifact-tool-result")return;var cb=pending[d.callId];if(!cb)return;delete pending[d.callId];if(d.ok)cb[0](d.result);else cb[1](new Error(typeof d.error==="string"?d.error:"tool call failed"))});var api=Object.freeze({requestAnalysis:function(text){if(typeof text!=="string"||!text.trim()||new TextEncoder().encode(text.trim()).byteLength>${REACT_ARTIFACT_REQUEST_MAX_BYTES})return false;return send("artifact-request-analysis",text.trim())},hostAction:function(action,payload){if(typeof action!=="string"||!action.trim())return false;return send("artifact-host-action",{action:action.trim(),payload:payload&&typeof payload==="object"?payload:undefined})},updateModelContext:function(ctx){if(!ctx||typeof ctx!=="object")return false;return send("artifact-model-context",ctx)},openLink:function(url){if(typeof url!=="string"||!url.trim())return false;return send("artifact-open-link",url.trim())},callTool:function(toolName,args){if(typeof toolName!=="string"||!toolName.trim())return Promise.reject(new Error("invalid toolName"));var id="c"+(++seq);return new Promise(function(resolve,reject){pending[id]=[resolve,reject];if(!send("artifact-call-tool",{callId:id,toolName:toolName.trim(),args:args&&typeof args==="object"&&!Array.isArray(args)?args:{}})){delete pending[id];reject(new Error("payload too large"))}else{setTimeout(function(){if(pending[id]){var p=pending[id];delete pending[id];p[1](new Error("tool call timeout"))}},30000)}})}});window.montreeArtifact=api;window.montreeHost=api;`
    : ''
  return `<script>(function(){var m=${JSON.stringify(mountId)};document.documentElement.dataset.artifactMountId=m;window.addEventListener("message",function(e){var d=e.data;if(e.source!==parent||!d||d.type!=="artifact-theme"||d.mountId!==m||["light","dark","sepia"].indexOf(d.value)<0)return;document.documentElement.dataset.theme=d.value;if(Number.isSafeInteger(d.requestId)){var id=d.requestId;requestAnimationFrame(function(){requestAnimationFrame(function(){parent.postMessage({type:"artifact-theme-applied",mountId:m,requestId:id},"*")})})}});document.addEventListener("keydown",function(e){if(e.key==="Escape")send("artifact-preview-close",1)},true);function send(t,v){try{var o={mountId:m,type:t,value:v};if(new TextEncoder().encode(JSON.stringify(o)).byteLength>${ARTIFACT_MESSAGE_MAX_BYTES})return false;parent.postMessage(o,"*");return true}catch(e){return false}}${requestApi}try{send("artifact-ready",1)}catch(e){}var last=0;function report(){try{var now=Date.now();if(now-last<${ARTIFACT_HEIGHT_MIN_INTERVAL_MS})return;last=now;var h=document.documentElement?document.documentElement.scrollHeight:0;send("artifact-height",h||0)}catch(e){}}try{if("ResizeObserver" in window&&document.documentElement){new ResizeObserver(report).observe(document.documentElement)}window.addEventListener("load",report);setTimeout(report,500)}catch(e){}window.addEventListener("error",function(e){try{send("artifact-error",String((e&&e.message)||"error").slice(0,200))}catch(_){}});window.addEventListener("unhandledrejection",function(e){try{var r=e&&e.reason;var msg=(r&&typeof r==="object"&&r.message)?r.message:r;send("artifact-error",String(msg||"unhandledrejection").slice(0,200))}catch(_){}});})();</script>`
}

/**
 * 宿主组装预览文档（纯函数，可单测）：把模型来源规范化并重新组装为
 * 受控完整文档，保证宿主 CSP 永远在任何主动内容之前生效。
 *
 * - 只搬运 `<html>` 之前的前置资源与 head 内联资源到 head（CSP 之后，
 *   保持原文相对顺序）；body 内脚本/样式原地保留（依赖解析顺序）；
 * - base 与全部 meta 丢弃（宿主重加 charset+CSP），模型策略不得覆盖；
 * - 未闭合 script/style 按浏览器语义原样保留（CSP 已先生效，安全不受影响）；
 * - host 桥接脚本对片段/完整/缺 head/异常 HTML 唯一追加。
 */
export function buildArtifactDocument(
  source: string,
  mountId: string,
  allowRequests = false,
  chrome?: GenUiChrome,
): string {
  const host = hostScript(mountId, allowRequests)
  const safeChrome =
    chrome && (GEN_UI_CHROME_MODES as readonly string[]).includes(chrome) ? chrome : undefined
  return assembleSandboxDocument({
    source,
    csp: ARTIFACT_CSP,
    ...(safeChrome ? { htmlAttrs: `data-chrome="${safeChrome}"` } : {}),
    headPrefix: allowRequests ? host : '',
    bodySuffix: allowRequests ? '' : host,
  })
}

export type ArtifactBridgeMessage =
  | { kind: 'ready' }
  | { kind: 'react-ready' }
  | { kind: 'error'; message: string }
  | { kind: 'analysis-request'; text: string }
  | { kind: 'host-action'; action: string; payload?: Record<string, unknown> }
  | { kind: 'model-context'; state?: Record<string, unknown>; summary?: string }
  | { kind: 'open-link'; url: string }
  | { kind: 'call-tool'; callId: string; toolName: string; args: Record<string, unknown> }

export interface ArtifactFrameProps {
  title: string
  /** 模型/编译后的 HTML 源码（内部套壳，不在此执行） */
  html: string
  /** 本次挂载 ID：调用方拥有，源码变化或用户重跑时才更新 */
  mountId: string
  /** 初始高度 px（内容区预留，避免零高跳变） */
  initialHeight?: number
  /** 高度钳制上/下限 px */
  minHeight?: number
  maxHeight?: number
  frameTestId?: string
  className?: string
  onBridgeMessage?: (message: ArtifactBridgeMessage) => void
  onToolCall?: (req: {
    callId: string
    toolName: string
    args: Record<string, unknown>
  }) => Promise<unknown> | unknown
  allowRequests?: boolean
  colorScheme?: ThemeTransitionTarget
  /** 可选外壳模式：经首帧 `<html>` 注入 `data-chrome`，便于沙箱内无壳零边距/透明背景样式生效 */
  chrome?: GenUiChrome
}

/**
 * 隔离 iframe：sandbox 仅 allow-scripts，无 preload/Node/electronAPI/父 DOM；
 * 只认当前挂载 frame 自身来源 + 本次 mountId + 2KiB 上限 + 白名单消息。
 * 高度通知限频并忽略微差；调用方 key 必须按 result.id + mountId 稳定，
 * 源码展开/宿主更新不得重建。
 */
export function ArtifactFrame({
  title,
  html,
  mountId,
  initialHeight = 320,
  minHeight = ARTIFACT_HEIGHT_MIN,
  maxHeight = ARTIFACT_HEIGHT_MAX,
  frameTestId = 'artifact-frame',
  className,
  onBridgeMessage,
  onToolCall,
  allowRequests = false,
  colorScheme,
  chrome,
}: ArtifactFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const themeRequest = useRef(0)
  const pendingTheme = useRef<{ requestId: number; resolve: () => void } | null>(null)
  const zoom = useArtifactZoom()
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const sendTheme = () => {
    if (colorScheme) frameRef.current?.contentWindow?.postMessage({ type: 'artifact-theme', mountId, value: colorScheme }, '*')
  }
  useLayoutEffect(sendTheme, [colorScheme, mountId])
  const followsTheme = colorScheme !== undefined
  useLayoutEffect(() => {
    if (!followsTheme) return
    const unregister = registerArtifactThemeParticipant((theme) => {
      pendingTheme.current?.resolve()
      if (!frameRef.current?.contentWindow) return Promise.resolve()
      const requestId = ++themeRequest.current
      return new Promise<void>((resolve) => {
        pendingTheme.current = { requestId, resolve }
        frameRef.current!.contentWindow!.postMessage({ type: 'artifact-theme', mountId, value: theme, requestId }, '*')
      })
    })
    return () => { unregister(); pendingTheme.current?.resolve(); pendingTheme.current = null }
  }, [mountId, followsTheme])
  const lastHeight = useRef(initialHeight)
  const lastHeightAt = useRef(0)
  const lastModelContextAt = useRef(0)
  const inFlightToolCalls = useRef(0)
  const sinkRef = useRef(onBridgeMessage)
  sinkRef.current = onBridgeMessage
  const onToolCallRef = useRef(onToolCall)
  onToolCallRef.current = onToolCall

  useEffect(() => {
    lastHeight.current = initialHeight
    lastHeightAt.current = 0
    lastModelContextAt.current = 0
    inFlightToolCalls.current = 0
  }, [mountId, initialHeight])

  const srcDoc = useMemo(
    () => buildArtifactDocument(html, mountId, allowRequests, chrome),
    [html, mountId, allowRequests, chrome],
  )

  useLayoutEffect(() => {
    const expectedMountId = mountId
    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current
      // 只认当前挂载 frame 自身来源；opaque origin 常为 null，不只凭 origin 判断
      if (!frame || event.source !== frame.contentWindow) return
      const data = event.data
      if (!data || typeof data !== 'object') return
      const message = data as { mountId?: unknown; type?: unknown; value?: unknown; requestId?: unknown }
      if (message.mountId !== expectedMountId) return
      let size = 0
      try {
        size = new TextEncoder().encode(JSON.stringify(data)).byteLength
      } catch {
        return
      }
      if (size > ARTIFACT_MESSAGE_MAX_BYTES) return
      if (message.type === 'artifact-theme-applied' && message.requestId === pendingTheme.current?.requestId) {
        pendingTheme.current?.resolve()
        pendingTheme.current = null
        return
      }
      if (message.type === 'artifact-preview-close') {
        zoomRef.current?.close()
        return
      }
      if (allowRequests && message.type === 'artifact-request-analysis') {
        const text = parseReactArtifactRequest(message.value)
        if (text) sinkRef.current?.({ kind: 'analysis-request', text })
        return
      }
      if (allowRequests && message.type === 'artifact-host-action') {
        const parsed = parseReactArtifactHostAction(message.value)
        if (parsed) sinkRef.current?.({ kind: 'host-action', action: parsed.action, ...(parsed.payload ? { payload: parsed.payload } : {}) })
        return
      }
      if (allowRequests && message.type === 'artifact-model-context') {
        const now = Date.now()
        if (lastModelContextAt.current > 0 && now - lastModelContextAt.current < ARTIFACT_MODEL_CONTEXT_MIN_INTERVAL_MS) {
          return
        }
        const parsed = parseReactArtifactModelContext(message.value)
        if (parsed) {
          lastModelContextAt.current = now
          sinkRef.current?.({ kind: 'model-context', ...parsed })
        }
        return
      }
      if (allowRequests && message.type === 'artifact-open-link') {
        const url = parseReactArtifactOpenLink(message.value)
        if (url) sinkRef.current?.({ kind: 'open-link', url })
        return
      }
      if (allowRequests && message.type === 'artifact-call-tool') {
        const parsed = parseReactArtifactToolCall(message.value)
        if (!parsed) return
        sinkRef.current?.({ kind: 'call-tool', ...parsed })
        const handler = onToolCallRef.current
        if (!handler) {
          frame.contentWindow?.postMessage(
            { type: 'artifact-tool-result', mountId: expectedMountId, callId: parsed.callId, ok: false, error: '工具调用未配置' },
            '*',
          )
          return
        }
        if (inFlightToolCalls.current >= ARTIFACT_MAX_CONCURRENT_TOOL_CALLS) {
          frame.contentWindow?.postMessage(
            {
              type: 'artifact-tool-result',
              mountId: expectedMountId,
              callId: parsed.callId,
              ok: false,
              error: '并发工具调用过多，请稍后重试',
            },
            '*',
          )
          return
        }
        inFlightToolCalls.current += 1
        void Promise.resolve(handler(parsed))
          .then((result) => {
            if (frameRef.current !== frame) return
            frame.contentWindow?.postMessage(
              { type: 'artifact-tool-result', mountId: expectedMountId, callId: parsed.callId, ok: true, result },
              '*',
            )
          })
          .catch((error) => {
            if (frameRef.current !== frame) return
            frame.contentWindow?.postMessage(
              {
                type: 'artifact-tool-result',
                mountId: expectedMountId,
                callId: parsed.callId,
                ok: false,
                error: error instanceof Error && error.message ? error.message : '工具调用失败',
              },
              '*',
            )
          })
          .finally(() => {
            inFlightToolCalls.current = Math.max(0, inFlightToolCalls.current - 1)
          })
        return
      }
      // 白名单消息；不带函数、IPC 方法名或路径
      if (message.type === 'artifact-ready') {
        sinkRef.current?.({ kind: 'ready' })
        return
      }
      // React 首次 commit 确认：只有生成包装层会发出，普通 HTML 保持原语义
      if (message.type === 'artifact-react-ready') {
        sinkRef.current?.({ kind: 'react-ready' })
        return
      }
      if (message.type === 'artifact-height' && typeof message.value === 'number' && Number.isFinite(message.value)) {
        const now = Date.now()
        if (now - lastHeightAt.current < ARTIFACT_HEIGHT_MIN_INTERVAL_MS) return
        const height = Math.max(minHeight, Math.min(maxHeight, Math.round(message.value)))
        // 忽略微差：防 ResizeObserver 与 style.height 反馈循环导致气泡抖动
        if (Math.abs(height - lastHeight.current) < ARTIFACT_HEIGHT_EPSILON_PX) return
        lastHeightAt.current = now
        lastHeight.current = height
        if (frameRef.current) frameRef.current.style.height = `${height}px`
        return
      }
      if (message.type === 'artifact-error' && typeof message.value === 'string') {
        sinkRef.current?.({ kind: 'error', message: message.value.slice(0, 500) })
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [mountId, minHeight, maxHeight, allowRequests])

  return (
    <iframe
      ref={frameRef}
      title={title}
      name={`montree-artifact-${mountId}`}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      onLoad={sendTheme}
      data-testid={frameTestId}
      className={className ?? 'h-full min-h-[320px] w-full border-0 bg-transparent'}
      style={className ? { height: initialHeight } : undefined}
    />
  )
}
