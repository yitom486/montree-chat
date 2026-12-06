import { describe, expect, it } from 'vitest'
import { assembleSandboxDocument, splitSandboxHtmlDocument, stripHostileHtmlHead } from './sandbox-html.js'

describe('sandbox-html', () => {
  it('strips base and meta tags from raw html', () => {
    const raw = '<base href="https://evil.example"><meta http-equiv="refresh" content="0"><div>ok</div>'
    expect(stripHostileHtmlHead(raw)).toBe('<div>ok</div>')
  })

  it('extracts pre-html and head style/script assets in order while preserving body scripts', () => {
    const raw =
      '<style>.pre{}</style><html><head><meta charset="gbk"><script>window.a=1</script><style>.h{}</style></head>' +
      '<body><p>hi</p><script>window.b=2</script></body></html>'
    const { headAssets, bodyContent } = splitSandboxHtmlDocument(raw)
    expect(headAssets).toEqual(['<style>.pre{}</style>', '<script>window.a=1</script>', '<style>.h{}</style>'])
    expect(bodyContent).toBe('<p>hi</p><script>window.b=2</script>')
  })

  it('places host CSP before headPrefix and extracted head assets', () => {
    const doc = assembleSandboxDocument({
      source: '<html><head><style>.user{}</style></head><body><div>body</div></body></html>',
      csp: "default-src 'none';",
      htmlAttrs: 'data-theme="dark"',
      headPrefix: '<style data-host="1"></style>',
      bodySuffix: '<script>/* tail */</script>',
    })
    expect(doc).toBe(
      '<!DOCTYPE html><html data-theme="dark"><head><meta charset="utf-8">' +
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';">' +
        '<style data-host="1"></style><style>.user{}</style></head>' +
        '<body><div>body</div><script>/* tail */</script></body></html>',
    )
  })
})
