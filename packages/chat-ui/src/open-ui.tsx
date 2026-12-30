import { Renderer, type Library, type LibraryActionEvent, type ParseResult } from '@openuidev/react-lang'
import type { ChatMessage } from '@yitom/chat-core'
import { useState, type ComponentProps, type ReactNode } from 'react'
import type { ChatMessageListProps } from './chat/chat-message-list.js'
import { cn } from './primitives/cn.js'

export interface ChatOpenUICardProps<L extends Library> {
  library: L
  program: string
  streaming?: boolean
  className?: string
  fallback?: ReactNode
  /** Opt in only with host-authorized tools. Query can run on mount, including history. */
  toolProvider?: ComponentProps<typeof Renderer>['toolProvider']
  initialState?: Record<string, unknown>
  onStateUpdate?: (state: Record<string, unknown>) => void
  onAction?: (event: LibraryActionEvent<L>) => void
}

/** Render OpenUI Lang using the host's component library and action handler. */
export function ChatOpenUICard<L extends Library>({
  library,
  program,
  streaming = false,
  className,
  fallback = <p role="status" className="text-sm text-muted-foreground">暂时无法显示交互卡片。</p>,
  initialState,
  onStateUpdate,
  onAction,
  toolProvider,
}: ChatOpenUICardProps<L>) {
  const [failed, setFailed] = useState<{ library: L; program: string }>()
  // The input is OpenUI Lang. Transport message envelopes belong to the host.
  if (program.includes(']]>openui:') || (
    !streaming && failed?.library === library && failed.program === program
  )) return fallback

  if (!program.trim()) {
    return streaming
      ? <p role="status" className="text-sm text-muted-foreground">正在生成交互卡片…</p>
      : fallback
  }

  function handleParse(result: ParseResult | null) {
    if (!streaming && (!result || (!result.root && !result.rootExpression) || result.meta.incomplete)) {
      setFailed({ library, program })
    }
  }

  return (
    <div
      className={cn('min-w-0', className)}
      inert={streaming}
      aria-busy={streaming}
      data-chat-open-ui=""
    >
      <Renderer
        library={library}
        response={program}
        isStreaming={streaming}
        toolProvider={streaming ? undefined : toolProvider}
        initialState={initialState}
        onStateUpdate={onStateUpdate}
        onAction={streaming ? undefined : onAction}
        onParseResult={handleParse}
        onError={(errors) => {
          if (!streaming && errors.some((error) => error.severity !== 'warning')) {
            setFailed({ library, program })
          }
        }}
        publishObservability={false}
      />
    </div>
  )
}

function readProgram(text: string, streaming: boolean): string | undefined {
  const source = text.trimStart()
  const opening = /^```openui(?:-lang)?[ \t]*\r?\n/u.exec(source)
  if (!opening) return undefined
  const body = source.slice(opening[0].length)
  const closing = /^```[ \t]*(?:\r?\n|$)/mu.exec(body)
  if (!closing) return streaming ? body : undefined
  return body.slice(closing.index + closing[0].length).trim()
    ? undefined
    : body.slice(0, closing.index)
}

type OpenUIAssistantBodyOptions<L extends Library> = Pick<
  ChatOpenUICardProps<L>, 'library' | 'className' | 'fallback' | 'toolProvider'
> & {
  onAction?: (event: LibraryActionEvent<L>, message: ChatMessage) => void
}

/** Opt in to rendering replies made entirely of one OpenUI Lang block. */
export function createOpenUIAssistantBody<L extends Library>({
  library,
  className,
  fallback,
  onAction,
  toolProvider,
}: OpenUIAssistantBodyOptions<L>): NonNullable<ChatMessageListProps['renderAssistantBody']> {
  return (message, { streaming }) => {
    if (message.role !== 'agent') return null
    const program = readProgram(message.text, streaming)
    if (program === undefined) return null
    return (
      <ChatOpenUICard
        key={message.id}
        library={library}
        program={program}
        streaming={streaming}
        className={className}
        fallback={fallback}
        toolProvider={toolProvider}
        onAction={onAction && ((event) => onAction(event, message))}
      />
    )
  }
}
