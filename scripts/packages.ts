export const PACKAGE_ORDER = ['contracts', 'chat-core', 'chat-ui', 'chat-session', 'chat'] as const

export async function published(name: string, version: string, repo: 'genui' | 'montree-chat') {
  const url = 'https://registry.npmjs.org/' + name.replace('/', '%2f') + '/' + version
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (response.status === 404) return false
  if (!response.ok) throw new Error('npm registry check failed: ' + response.status)
  const pkg = await response.json() as {name?: string, version?: string, repository?: { url?: string }}
  if (pkg.name !== name || pkg.version !== version ||
      pkg.repository?.url !== 'git+https://github.com/yitom486/' + repo + '.git') {
    throw new Error('Unexpected package identity for ' + name + '@' + version)
  }
  return true
}

export function releaseTag(versions: Record<string, string>) {
  const version = versions[PACKAGE_ORDER[0]]
  if (!version || PACKAGE_ORDER.some((name) => versions[name] !== version)) {
    throw new Error('Chat SDK packages must use the same version')
  }
  return 'pkg-v' + version
}
