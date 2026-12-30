/** Each release group is in dependency order. Chat consumes published GenUI. */
export const GENUI_PACKAGES = ['genui-core', 'genui-react'] as const
export const CHAT_PACKAGES = ['contracts', 'chat-core', 'chat-ui', 'chat-session', 'chat'] as const
export const PACKAGE_ORDER = [...GENUI_PACKAGES, ...CHAT_PACKAGES] as const

export function releasePlan(ref: string, versions: Record<string, string>) {
  function groupVersion(group: readonly string[]) {
    const version = versions[group[0]]
    if (!version || group.some((name) => versions[name] !== version)) {
      throw new Error(`lockstep version mismatch: ${group.join(', ')}`)
    }
    return version
  }
  const chat = groupVersion(CHAT_PACKAGES)
  const genui = groupVersion(GENUI_PACKAGES)
  const chatTag = `pkg-v${chat}`
  const genuiTag = `pkg-v${genui}-genui`
  if (ref.startsWith('pkg-v') && ref !== chatTag && ref !== genuiTag) {
    throw new Error(`tag version mismatch: ${ref}, expected ${chatTag} or ${genuiTag}`)
  }
  return { chatTag, genuiTag, packages: ref === genuiTag ? GENUI_PACKAGES : CHAT_PACKAGES }
}
