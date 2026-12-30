import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { PACKAGE_ORDER, published, releaseTag } from './packages.js'

afterEach(() => { vi.unstubAllGlobals() })

it('only treats a 404 as an unpublished version and validates the repository', async () => {
  const name = '@yitom/genui-core'
  const version = '0.1.0'
  const repository = { url: 'git+https://github.com/yitom486/genui.git' }
  const lookup = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ name, version, repository }))
    .mockResolvedValueOnce(Response.json({ name, version, repository }))
  vi.stubGlobal('fetch', lookup)
  await expect(published(name, version, 'genui')).resolves.toBe(false)
  await expect(published(name, version, 'genui')).rejects.toThrow('503')
  await expect(published(name, version, 'genui')).resolves.toBe(true)
  await expect(published(name, version, 'montree-chat')).rejects.toThrow('identity')
})

it('only releases the five Chat packages in dependency order', () => {
  expect(PACKAGE_ORDER).toEqual(['contracts', 'chat-core', 'chat-ui', 'chat-session', 'chat'])
  const versions = Object.fromEntries(PACKAGE_ORDER.map((key) => [key, '0.6.0']))
  expect(releaseTag(versions)).toBe('pkg-v0.6.0')
  expect(() => releaseTag({ ...versions, 'chat-core': '0.5.0' })).toThrow()
})

it('uses published GenUI packages without workspace aliases', () => {
  const root = join(import.meta.dirname, '..')
  for (const pkg of PACKAGE_ORDER) {
    const data = JSON.parse(readFileSync(join(root, 'packages', pkg, 'package.json'), 'utf8'))
    expect(data.repository.url).toBe('git+https://github.com/yitom486/montree-chat.git')
    expect(data.repository.directory).toBe('packages/' + pkg)
  }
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
