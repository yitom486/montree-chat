export const PACKAGE_ORDER = ['contracts', 'chat-core', 'chat-ui', 'chat-session', 'chat'] as const

export function releaseTag(versions: Record<string, string>) {
  const version = versions[PACKAGE_ORDER[0]]
  if (!version || PACKAGE_ORDER.some((name) => versions[name] !== version)) {
    throw new Error('Chat SDK packages must use the same version')
  }
  return 'pkg-v' + version
}
