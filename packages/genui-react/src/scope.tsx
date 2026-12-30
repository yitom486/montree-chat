import { createContext, useContext, useRef, type ReactNode } from 'react'

import { createGenUiScopeStore, type GenUiScopeStore } from '@yitom/genui-core'

const GenUiScopeContext = createContext<GenUiScopeStore | null>(null)

/** 同一 Provider 内的卡片按 sharedScope 共享状态。 */
export function GenUiScopeProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<GenUiScopeStore | null>(null)
  if (!storeRef.current) {
    storeRef.current = createGenUiScopeStore()
  }
  return (
    <GenUiScopeContext.Provider value={storeRef.current}>
      {children}
    </GenUiScopeContext.Provider>
  )
}

export function useGenUiScope(): GenUiScopeStore | null {
  return useContext(GenUiScopeContext)
}
