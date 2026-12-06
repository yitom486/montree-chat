import { describe, expect, it } from 'vitest'
import {
  parseReactArtifactHostAction,
  parseReactArtifactModelContext,
  parseReactArtifactOpenLink,
  parseReactArtifactRequest,
  parseReactArtifactToolCall,
} from '../index.js'

describe('react-artifact-actions bridge parsers', () => {
  it('validates analysis text within byte limit', () => {
    expect(parseReactArtifactRequest('  分析这里  ')).toBe('分析这里')
    expect(parseReactArtifactRequest('')).toBeNull()
    expect(parseReactArtifactRequest('x'.repeat(1600))).toBeNull()
  })

  it('validates hostAction and strips prototype pollution keys', () => {
    const polluted = JSON.parse(
      '{"action":"jumpToChapter","payload":{"chapter":"c2","__proto__":{"bad":1},"constructor":"evil"}}',
    )
    const parsed = parseReactArtifactHostAction(polluted)
    expect(parsed).toEqual({ action: 'jumpToChapter', payload: { chapter: 'c2' } })
    expect(Object.prototype.hasOwnProperty.call(parsed!.payload!, '__proto__')).toBe(false)
    expect(parseReactArtifactHostAction({ action: '' })).toBeNull()
    expect(parseReactArtifactHostAction({ action: '__proto__' })).toBeNull()
    expect(parseReactArtifactHostAction({ action: 'big', payload: { text: 'a'.repeat(1600) } })).toBeNull()
  })

  it('validates modelContext snapshots', () => {
    expect(parseReactArtifactModelContext({ state: { step: 3 }, summary: '第 3 步' })).toEqual({
      state: { step: 3 },
      summary: '第 3 步',
    })
    expect(parseReactArtifactModelContext({})).toBeNull()
    expect(parseReactArtifactModelContext({ state: { big: 'x'.repeat(1600) } })).toBeNull()
  })

  it('validates callTool payloads', () => {
    expect(
      parseReactArtifactToolCall({ callId: 'c1', toolName: 'docs.search', args: { q: 'abc' } }),
    ).toEqual({ callId: 'c1', toolName: 'docs.search', args: { q: 'abc' } })
    expect(parseReactArtifactToolCall({ callId: 'c1', toolName: '' })).toBeNull()
    expect(parseReactArtifactToolCall({ callId: 'constructor', toolName: 'ok' })).toBeNull()
    expect(
      parseReactArtifactToolCall({ callId: 'c1', toolName: 't', args: { huge: 'x'.repeat(1600) } }),
    ).toBeNull()
  })

  it('allows http/https links only and rejects javascript or oversize urls', () => {
    expect(parseReactArtifactOpenLink('https://example.com/path?a=1')).toBe('https://example.com/path?a=1')
    expect(parseReactArtifactOpenLink('http://localhost:3000')).toBe('http://localhost:3000/')
    expect(parseReactArtifactOpenLink('javascript:alert(1)')).toBeNull()
    expect(parseReactArtifactOpenLink(`https://example.com/${'a'.repeat(1100)}`)).toBeNull()
  })
})
