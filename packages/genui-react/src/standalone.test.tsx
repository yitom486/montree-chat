import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { GenUI, DEFAULT_GEN_UI_CATALOG } from './index.js'
import { GEN_UI_BUILTIN_TYPES } from '@yitom/genui-core'

it('renders JSONL without a browser, chat provider or thread', () => {
  const source = [
    '{"state":{"episodes":3},"computed":{"minutes":"episodes*24"}}',
    '{"type":"Text","props":{"content":"时长 {{minutes}} 分钟"}}',
  ].join('\n')
  const html = renderToStaticMarkup(<GenUI source={source} />)
  expect(html).toContain('时长 72 分钟')
  expect(Object.keys(DEFAULT_GEN_UI_CATALOG).sort()).toEqual([...GEN_UI_BUILTIN_TYPES].sort())
})

it('honors only patches for the requested card and keeps partial previews inert', () => {
  const source = '{"state":{"x":2}}\n{"type":"Text","props":{"content":"Value {{x}}"}}\n'
  const html = renderToStaticMarkup(<GenUI cardId="a" source={source} streaming
    renderHeaderActions={() => <button>Save card</button>}
    onOpenInPane={() => {}}
    patches={[
    { schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'a', patch: { state: { x: 4 } } },
    { schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'other', patch: { state: { x: 9 } } },
  ]} />)
  expect(html).toContain('Value 4')
  expect(html).toContain('inert')
  expect(html).not.toContain('Save card')
  expect(html).not.toContain('展开面板')
})
