import { useState } from 'react'
import { Check, Copy, ExternalLink, FileCode2, FileText, Image as ImageIcon, Volume2 } from 'lucide-react'
import type { ChatRichBlock } from '@yitom/chat-core'
import { cn } from '../primitives/cn.js'
import { useChatUiContext } from './chat-ui-context.js'

const SAFE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/avif',
])

const SAFE_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/webm',
  'audio/aac',
  'audio/mp4',
  'audio/flac',
])

function fileUriToLocalPath(uri: string): string | null {
  if (!/^file:\/\//i.test(uri)) return null
  try {
    const parsed = new URL(uri)
    const decoded = decodeURIComponent(parsed.pathname)
    // Windows `/C:/foo` → `C:/foo`
    if (/^\/[a-zA-Z]:\//.test(decoded)) return decoded.slice(1)
    return decoded
  } catch {
    return null
  }
}

function shortLabelFromUri(uri: string): string {
  const cleaned = uri.replace(/[?#].*$/, '')
  const parts = cleaned.split('/').filter(Boolean)
  return parts[parts.length - 1] || uri
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function ImageRichBlock({ block }: { block: Extract<ChatRichBlock, { kind: 'image' }> }) {
  const [expanded, setExpanded] = useState(false)
  const safeMime = SAFE_IMAGE_MIMES.has(block.mimeType.toLowerCase()) ? block.mimeType : null
  if (!safeMime) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/30 px-2.5 py-1.5 text-[11px] text-muted-foreground">
        <ImageIcon className="size-3.5 shrink-0" />
        <span>不支持预览的图片格式（{block.mimeType}）</span>
      </div>
    )
  }
  const src = `data:${safeMime};base64,${block.data}`
  return (
    <figure className="min-w-0 max-w-full space-y-1">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        title={expanded ? '点击收起图片' : '点击放大图片'}
        className="block max-w-full cursor-pointer overflow-hidden rounded-lg border border-border/60 bg-muted/20 text-left transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <img
          src={src}
          alt={block.uri ? shortLabelFromUri(block.uri) : 'Agent 返回图片'}
          className={cn(
            'block h-auto max-w-full object-contain',
            expanded ? 'max-h-[70vh]' : 'max-h-72',
          )}
        />
      </button>
      {block.uri ? (
        <figcaption className="truncate font-mono text-[10px] text-muted-foreground" title={block.uri}>
          {shortLabelFromUri(block.uri)}
        </figcaption>
      ) : null}
    </figure>
  )
}

function EmbeddedResourceBlock({ block }: { block: Extract<ChatRichBlock, { kind: 'resource' }> }) {
  const [copied, setCopied] = useState(false)
  const { onOpenLocation, onLinkClick } = useChatUiContext()
  const localPath = fileUriToLocalPath(block.uri)
  const label = shortLabelFromUri(block.uri)

  const handleOpen = () => {
    if (localPath && onOpenLocation) {
      onOpenLocation({ path: localPath })
      return
    }
    if (/^https?:\/\//i.test(block.uri) && onLinkClick) {
      onLinkClick(block.uri)
    }
  }

  return (
    <details
      data-testid="chat-rich-resource"
      className="min-w-0 rounded-lg border border-border/60 bg-muted/25 text-xs"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-2.5 py-1.5 select-none hover:bg-muted/40">
        <span className="flex min-w-0 items-center gap-1.5">
          <FileCode2 className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate font-mono text-[11px] font-medium text-foreground/90" title={block.uri}>
            {label}
          </span>
          {block.mimeType ? (
            <span className="shrink-0 rounded bg-muted px-1 py-px font-mono text-[9.5px] text-muted-foreground">
              {block.mimeType}
            </span>
          ) : null}
          {block.blobBytes !== undefined ? (
            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
              {formatByteSize(block.blobBytes)}
            </span>
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {block.text ? (
            <button
              type="button"
              aria-label="复制资源正文"
              title="复制资源正文"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                void navigator.clipboard?.writeText(block.text ?? '').then(() => {
                  setCopied(true)
                  window.setTimeout(() => setCopied(false), 1500)
                }).catch(() => undefined)
              }}
              className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
            </button>
          ) : null}
          {(localPath && onOpenLocation) || (/^https?:\/\//i.test(block.uri) && onLinkClick) ? (
            <button
              type="button"
              aria-label="打开资源"
              title={`打开 ${block.uri}`}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                handleOpen()
              }}
              className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ExternalLink className="size-3" />
            </button>
          ) : null}
        </span>
      </summary>
      {block.text ? (
        <pre className="max-h-56 overflow-auto border-t border-border/50 bg-background/70 p-2 font-mono text-[10.5px] leading-relaxed text-foreground/90 whitespace-pre-wrap break-words">
          {block.text}
        </pre>
      ) : (
        <p className="border-t border-border/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
          二进制资源（{block.blobBytes !== undefined ? formatByteSize(block.blobBytes) : '不可文本预览'}）
        </p>
      )}
    </details>
  )
}

/** 渲染标准 ACP 非文本 ContentBlock（图片 / 音频 / 资源链接 / 内嵌资源）。 */
export function ChatRichBlocks({
  blocks,
  className,
}: {
  blocks: readonly ChatRichBlock[]
  className?: string
}) {
  const { onLinkClick, onOpenLocation } = useChatUiContext()
  if (!blocks.length) return null

  return (
    <div data-testid="chat-rich-blocks" className={cn('mt-2 flex min-w-0 flex-col gap-2', className)}>
      {blocks.map((block, idx) => {
        if (block.kind === 'image') {
          return <ImageRichBlock key={`img-${idx}`} block={block} />
        }
        if (block.kind === 'audio') {
          const safeMime = SAFE_AUDIO_MIMES.has(block.mimeType.toLowerCase()) ? block.mimeType : null
          return (
            <div
              key={`aud-${idx}`}
              data-testid="chat-rich-audio"
              className="flex min-w-0 items-center gap-2 rounded-lg border border-border/60 bg-muted/25 px-2.5 py-1.5"
            >
              <Volume2 className="size-3.5 shrink-0 text-muted-foreground" />
              {safeMime ? (
                <audio
                  controls
                  preload="metadata"
                  src={`data:${safeMime};base64,${block.data}`}
                  className="h-8 min-w-0 flex-1"
                />
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  不支持播放的音频格式（{block.mimeType}）
                </span>
              )}
            </div>
          )
        }
        if (block.kind === 'resource_link') {
          const localPath = fileUriToLocalPath(block.uri)
          const label = block.title || block.name || shortLabelFromUri(block.uri)
          const clickable = Boolean(
            (localPath && onOpenLocation) || (/^https?:\/\//i.test(block.uri) && onLinkClick),
          )
          return (
            <button
              key={`link-${idx}-${block.uri}`}
              type="button"
              data-testid="chat-rich-resource-link"
              disabled={!clickable}
              title={block.description ? `${block.uri}\n${block.description}` : block.uri}
              onClick={() => {
                if (localPath && onOpenLocation) {
                  onOpenLocation({ path: localPath })
                } else if (/^https?:\/\//i.test(block.uri) && onLinkClick) {
                  onLinkClick(block.uri)
                }
              }}
              className={cn(
                'inline-flex max-w-full items-center gap-1.5 self-start rounded-lg border border-border/60 bg-muted/30 px-2.5 py-1 text-left text-[11px] text-foreground/90 transition-colors',
                clickable
                  ? 'cursor-pointer hover:border-primary/40 hover:bg-primary/5 hover:text-primary'
                  : 'cursor-default opacity-85',
              )}
            >
              <FileText className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate font-medium">{label}</span>
              {block.mimeType ? (
                <span className="shrink-0 font-mono text-[9.5px] text-muted-foreground">{block.mimeType}</span>
              ) : null}
              {clickable ? <ExternalLink className="size-3 shrink-0 opacity-60" /> : null}
            </button>
          )
        }
        return <EmbeddedResourceBlock key={`res-${idx}-${block.uri}`} block={block} />
      })}
    </div>
  )
}
