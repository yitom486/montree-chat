import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { PACKAGE_ORDER, releaseTag } from './packages.js'

it('only releases the five Chat packages in dependency order', () => {
  expect(PACKAGE_ORDER).toEqual(['contracts', 'chat-core', 'chat-ui', 'chat-session', 'chat'])
  const versions = Object.fromEntries(PACKAGE_ORDER.map((key) => [key, '0.6.0']))
  expect(releaseTag(versions)).toBe('pkg-v0.6.0')
  expect(() => releaseTag({ ...versions, 'chat-core': '0.5.0' })).toThrow()
})

it('uses published GenUI packages without workspace aliases', () => {
  const root = join(import.meta.dirname, '..')
  const deps = (pkg: string) => JSON.parse(readFileSync(join(root, 'packages', pkg, 'package.json'), 'utf8')).dependencies
  const ui = deps('chat-ui')
  const core = deps('contracts')['@yitom/genui-core']
  expect(core).toMatch(/^\^\d+\.\d+\.\d+$/)
  expect(ui['@yitom/genui-core']).toBe(core)
  expect(ui['@yitom/genui-react']).toBe(core)
  for (const file of ['tsconfig.base.json', 'vitest.config.ts', 'scripts/build.ts']) {
    expect(readFileSync(join(root, file), 'utf8')).not.toContain('packages/genui-')
  }
})
