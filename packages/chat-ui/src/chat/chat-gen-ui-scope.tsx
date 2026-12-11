import { createContext, useContext, useRef, type ReactNode } from 'react'

export interface MessageGenUiScopeStore {
  getSnapshot: (scope: string) => Record<string, unknown>
  seedDefaults: (scope: string, defaults: Record<string, unknown>) => void
  patchScope: (scope: string, patch: Record<string, unknown>) => void
  resetScope: (scope: string, nextState: Record<string, unknown>) => void
  subscribe: (scope: string, listener: () => void) => () => void
}

const EMPTY_RECORD: Record<string, unknown> = Object.freeze({})

function createMessageGenUiScopeStore(): MessageGenUiScopeStore {
  const states = new Map<string, Record<string, unknown>>()
  const listeners = new Map<string, Set<() => void>>()

  const emit = (scope: string) => {
    const subs = listeners.get(scope)
    if (!subs) return
    for (const fn of subs) {
      fn()
    }
  }

  return {
    getSnapshot: (scope) => states.get(scope) ?? EMPTY_RECORD,

    seedDefaults: (scope, defaults) => {
      const entries = Object.entries(defaults)
      if (entries.length === 0) return
      const prev = states.get(scope)
      let changed = false
      const next: Record<string, unknown> = prev ? { ...prev } : {}
      for (const [k, v] of entries) {
        if (!Object.prototype.hasOwnProperty.call(next, k)) {
          next[k] = v
          changed = true
        }
      }
      if (!changed && prev) return
      states.set(scope, next)
      emit(scope)
    },

    patchScope: (scope, patch) => {
      const entries = Object.entries(patch)
      if (entries.length === 0) return
      const prev = states.get(scope) ?? EMPTY_RECORD
      let changed = false
      const next: Record<string, unknown> = { ...prev }
      for (const [k, v] of entries) {
        if (!Object.is(prev[k], v)) {
          next[k] = v
          changed = true
        }
      }
      if (!changed) return
      states.set(scope, next)
      emit(scope)
    },

    resetScope: (scope, nextState) => {
      states.set(scope, { ...nextState })
      emit(scope)
    },

    subscribe: (scope, listener) => {
      let subs = listeners.get(scope)
      if (!subs) {
        subs = new Set()
        listeners.set(scope, subs)
      }
      subs.add(listener)
      return () => {
        subs?.delete(listener)
        if (subs && subs.size === 0) {
          listeners.delete(scope)
        }
      }
    },
  }
}

const MessageGenUiScopeContext = createContext<MessageGenUiScopeStore | null>(null)

/** 为单条助手消息内的多张内联 `gen-ui` 卡片提供按 `sharedScope` 隔离的 0ms 共享状态域。 */
export function MessageGenUiScopeProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<MessageGenUiScopeStore | null>(null)
  if (!storeRef.current) {
    storeRef.current = createMessageGenUiScopeStore()
  }
  return (
    <MessageGenUiScopeContext.Provider value={storeRef.current}>
      {children}
    </MessageGenUiScopeContext.Provider>
  )
}

export function useMessageGenUiScope(): MessageGenUiScopeStore | null {
  return useContext(MessageGenUiScopeContext)
}
