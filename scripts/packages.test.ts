import { describe, expect, it } from 'vitest'
import { CHAT_PACKAGES, GENUI_PACKAGES, releasePlan } from './packages.js'

describe('release groups', () => {
  const versions = Object.fromEntries([
    ...CHAT_PACKAGES.map((name) => [name, '0.6.0']),
    ...GENUI_PACKAGES.map((name) => [name, '0.1.0']),
  ])

  it('selects only the requested packages in dependency order', () => {
    expect(releasePlan('pkg-v0.1.0-genui', versions).packages).toEqual(['genui-core', 'genui-react'])
    expect(releasePlan('pkg-v0.6.0', versions).packages).toEqual(CHAT_PACKAGES)
  })

  it('rejects stale tags or mismatched versions within either group', () => {
    expect(() => releasePlan('pkg-v0.6.0-genui', versions)).toThrow('tag version mismatch')
    for (const name of ['chat-core', 'genui-react']) {
      expect(() => releasePlan('', { ...versions, [name]: '9.0.0' })).toThrow('lockstep')
    }
  })
})
