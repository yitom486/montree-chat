import { describe, expect, it } from 'vitest'
import {
  buildMcpAppPresentResult,
  extractMcpAppResourceUri,
  isValidMcpAppUri,
  sanitizeMcpAppCsp,
} from './mcp-app.js'
import { parsePresentResult } from './present-result.js'

describe('mcp-app contracts', () => {
  it('validates ui:// URIs and extracts from _meta.ui.resourceUri and legacy _meta["ui/resourceUri"]', () => {
    expect(isValidMcpAppUri('ui://montree/inspector')).toBe(true)
    expect(isValidMcpAppUri('https://example.com')).toBe(false)
    expect(isValidMcpAppUri('javascript:alert(1)')).toBe(false)

    expect(extractMcpAppResourceUri({ ui: { resourceUri: 'ui://demo/chart-app' } })).toBe('ui://demo/chart-app')
    expect(extractMcpAppResourceUri({ 'ui/resourceUri': 'ui://legacy/app' })).toBe('ui://legacy/app')
    expect(extractMcpAppResourceUri({ ui: { resourceUri: 'http://evil.com' } })).toBeNull()
  })

  it('sanitizes CSP domains to https origins only', () => {
    expect(
      sanitizeMcpAppCsp({
        connectDomains: ['https://api.example.com', 'http://insecure.com', 'javascript:alert(1)'],
        resourceDomains: ['https://cdn.example.com:8443'],
      }),
    ).toEqual({
      connectDomains: ['https://api.example.com'],
      resourceDomains: ['https://cdn.example.com:8443'],
    })
  })

  it('builds and round-trips PresentMcpApp through parsePresentResult', () => {
    const built = buildMcpAppPresentResult({
      title: 'SQL 浏览器',
      summary: 'MCP Apps 交互面板',
      resourceUri: 'ui://db/explorer',
      html: '<div>hello</div>',
      toolName: 'query_db',
      toolInput: { sql: 'SELECT 1' },
      toolResult: { structuredContent: { rows: 1 } },
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.value.kind).toBe('mcp-app')
    expect(built.value.id).toMatch(/^present-mcp-app-/)

    const parsed = parsePresentResult(JSON.stringify(built.value))
    expect(parsed).not.toBeNull()
    expect(parsed?.kind).toBe('mcp-app')
    if (parsed?.kind === 'mcp-app') {
      expect(parsed.resourceUri).toBe('ui://db/explorer')
      expect(parsed.toolName).toBe('query_db')
      expect(parsed.toolResult?.structuredContent).toEqual({ rows: 1 })
    }
  })

  it('rejects invalid uri or oversized html', () => {
    expect(buildMcpAppPresentResult({ title: 'Bad', resourceUri: 'https://foo' }).ok).toBe(false)
    expect(
      buildMcpAppPresentResult({ title: 'Huge', resourceUri: 'ui://a/b', html: 'x'.repeat(200 * 1024) }).ok,
    ).toBe(false)
  })
})
