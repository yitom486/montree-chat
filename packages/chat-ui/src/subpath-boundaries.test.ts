import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as rootEntry from './index.js'
import * as coreEntry from './core.js'
import * as markdownEntry from './markdown.js'
import * as genUiEntry from './gen-ui.js'
import * as artifactsEntry from './artifacts.js'
import * as mcpAppEntry from './mcp-app.js'

const SRC_ROOT = import.meta.dirname
const STATIC_IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s+[^;\n]*?\sfrom\s+['"]([^'"]+)['"]/g

function collectStaticImportSpecifiers(filePath: string): string[] {
  const source = readFileSync(filePath, 'utf8')
  const specs: string[] = []
  for (const match of source.matchAll(STATIC_IMPORT_RE)) {
    const spec = match[1]
    if (spec) specs.push(spec)
  }
  return specs
}

describe('chat-ui subpath boundaries', () => {
  it('exposes expected domain APIs from each subpath barrel', () => {
    expect(coreEntry.ChatMessageList).toBeDefined()
    expect(coreEntry.ChatComposer).toBeDefined()
    expect(coreEntry.ChatMarkdownLazy).toBeDefined()
    expect(coreEntry.ChatPlanCard).toBeDefined()
    expect(markdownEntry.ChatMarkdown).toBeDefined()
    expect(markdownEntry.parseMarkdownIntoStableBlocks).toBeDefined()
    expect(genUiEntry.GenUiCard).toBeDefined()
    expect(genUiEntry.InlineGenUiCard).toBeDefined()
    expect(genUiEntry.DEFAULT_GEN_UI_CATALOG).toBeDefined()
    expect(artifactsEntry.ArtifactFrame).toBeDefined()
    expect(artifactsEntry.HtmlArtifactCard).toBeDefined()
    expect(artifactsEntry.assembleSandboxDocument).toBeDefined()
    expect(mcpAppEntry.McpAppCard).toBeDefined()
    expect(mcpAppEntry.buildMcpAppDocument).toBeDefined()
    expect(rootEntry.CHAT_UI_SCAFFOLD).toBe('chat-ui')
    expect(rootEntry.ComponentUiCard).toBeDefined()
  })

  it('keeps core entry and chat/ domain free of runtime coupling to streamdown and heavy card domains', () => {
    const forbiddenPrefixes = [
      'streamdown',
      '../gen-ui/',
      './gen-ui/',
      '../artifacts/',
      './artifacts/',
      '../mcp-app/',
      './mcp-app/',
      '../legacy/',
      './legacy/',
    ]

    const filesToCheck: string[] = [join(SRC_ROOT, 'core.ts')]
    const chatDir = join(SRC_ROOT, 'chat')
    for (const name of readdirSync(chatDir)) {
      if ((name.endsWith('.ts') || name.endsWith('.tsx')) && !name.includes('.test.')) {
        filesToCheck.push(join(chatDir, name))
      }
    }

    for (const filePath of filesToCheck) {
      const specs = collectStaticImportSpecifiers(filePath)
      for (const spec of specs) {
        for (const bad of forbiddenPrefixes) {
          expect(spec.startsWith(bad), `unexpected import "${spec}" in ${filePath}`).toBe(false)
        }
      }
    }
  })
})
