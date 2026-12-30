import { expect, it } from 'vitest'
import { buildGenUiToolDescription, createGenUiScopeStore, parseGenUiStream, evaluateGenUiComputed } from './index.js'

it('parses and evaluates a document without any host-specific framing', () => {
  const { spec } = parseGenUiStream(
    '{"computed":{"total":"episodes * 24"},"state":{"episodes":2}}\n{"type":"Text","props":{"content":"{{total}}"}}',
    { closed: true },
  )
  expect(evaluateGenUiComputed(spec?.computed, spec?.state ?? {}).total).toBe(48)
  expect(buildGenUiToolDescription()).not.toContain('montree-present')
})

it('scopes are instance-local and only notify subscribers to the changed scope', () => {
  const store = createGenUiScopeStore()
  const other = createGenUiScopeStore()
  let notifications = 0
  const stop = store.subscribe('watch', () => { notifications++ })
  store.seedDefaults('watch', { episode: 1 })
  store.patchScope('watch', { episode: 3 })
  store.seedDefaults('watch', { episode: 1 })
  store.patchScope('other', { episode: 7 })
  expect(store.getSnapshot('watch')).toEqual({ episode: 3 })
  expect(other.getSnapshot('watch')).toEqual({})
  stop()
  store.resetScope('watch', {})
  expect(notifications).toBe(2)
})
