import type { GenUiState } from './initial-state.js'

export function normalizeGenUiSelections(state: GenUiState): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {}
  for (const [key, val] of Object.entries(state)) {
    if (Array.isArray(val)) {
      out[key] = val.map((item) => String(item))
    } else if (val === null || val === undefined) {
      out[key] = ''
    } else if (typeof val === 'object') {
      out[key] = JSON.stringify(val)
    } else {
      out[key] = String(val)
    }
  }
  return out
}
