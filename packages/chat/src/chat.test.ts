import { describe, expect, it } from 'vitest'
import {
  ChatMessageList,
  ChatComposer,
  ChatPanel,
  ok,
  err,
  DEFAULT_ACP_RUNTIME_ID,
} from './index.js'
import * as contracts from './contracts.js'
import * as chatCore from './chat-core.js'
import * as chatUi from './chat-ui.js'
import * as chatUiCore from './chat-ui-core.js'
import * as markdown from './markdown.js'
import * as chatSession from './chat-session.js'
import * as genUi from './gen-ui.js'
import * as artifacts from './artifacts.js'
import * as mcpApp from './mcp-app.js'
import * as openUi from './open-ui.js'

describe('@yitom/chat umbrella package', () => {
  it('exports core UI components and helpers from main entry', () => {
    expect(ChatMessageList).toBeDefined()
    expect(ChatComposer).toBeDefined()
    expect(ChatPanel).toBeDefined()
    expect(ok(123)).toEqual({ ok: true, value: 123 })
    expect(err({ code: 'ERR', message: 'fail' })).toEqual({
      ok: false,
      error: { code: 'ERR', message: 'fail' },
    })
    expect(DEFAULT_ACP_RUNTIME_ID).toBeDefined()
  })

  it('exports submodules properly', () => {
    expect(contracts.CONTRACTS_SCAFFOLD).toBe('contracts')
    expect(chatCore.CHAT_CORE_SCAFFOLD).toBe('chat-core')
    expect(chatUi.CHAT_UI_SCAFFOLD).toBe('chat-ui')
    expect(chatUiCore.ChatMessageList).toBeDefined()
    expect(chatUiCore.ChatComposer).toBeDefined()
    expect(markdown.ChatMarkdown).toBeDefined()
    expect(markdown.parseMarkdownIntoStableBlocks).toBeDefined()
    expect(chatSession.createChatSessionStore).toBeDefined()
    expect(genUi.GenUiCard).toBeDefined()
    expect(genUi.DEFAULT_GEN_UI_CATALOG).toBeDefined()
    expect(artifacts.ArtifactFrame).toBeDefined()
    expect(artifacts.HtmlArtifactCard).toBeDefined()
    expect(mcpApp.McpAppCard).toBeDefined()
    expect(mcpApp.buildMcpAppDocument).toBeDefined()
    expect(openUi.ChatOpenUICard).toBeDefined()
    expect(openUi.createOpenUIAssistantBody).toBeDefined()
  })
})
