import type { GenUiSpec } from './gen-ui.js'

export type GenUiState = Record<string, unknown>

export function collectInitialGenUiState(spec: GenUiSpec): GenUiState {
  const next: GenUiState = { ...(spec.state ?? {}) }
  for (const el of Object.values(spec.elements)) {
    const p = el.props ?? {}
    if (el.type === 'ActionChips') {
      const stateKey = typeof p.stateKey === 'string' && p.stateKey.trim() ? p.stateKey.trim() : ''
      if (stateKey && !(stateKey in next) && typeof p.defaultValue === 'string') {
        next[stateKey] = p.defaultValue
      }
      continue
    }
    const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : ''
    if (!id || id in next) continue
    if (el.type === 'Select') {
      const multi = p.multi === true
      if (multi) {
        next[id] = Array.isArray(p.defaultValue) ? p.defaultValue.map(String) : []
      } else {
        next[id] = typeof p.defaultValue === 'string' ? p.defaultValue : ''
      }
    } else if (el.type === 'Segmented') {
      if (typeof p.defaultValue === 'string') {
        next[id] = p.defaultValue
      } else if (Array.isArray(p.options) && p.options.length > 0) {
        const first = p.options[0]
        next[id] = typeof first === 'string'
          ? first
          : first && typeof first === 'object' && typeof (first as Record<string, unknown>).value === 'string'
            ? String((first as Record<string, unknown>).value)
            : ''
      }
    } else if (el.type === 'Slider') {
      const min = typeof p.min === 'number' && Number.isFinite(p.min) ? p.min : 0
      const def = typeof p.defaultValue === 'number' && Number.isFinite(p.defaultValue) ? p.defaultValue : min
      next[id] = def
    } else if (el.type === 'Input') {
      next[id] = typeof p.defaultValue === 'string' ? p.defaultValue : ''
    } else if (el.type === 'Switch') {
      next[id] = p.defaultValue === true
    } else if (el.type === 'Stepper') {
      const steps = Array.isArray(p.steps) ? p.steps : []
      const rawDef = typeof p.defaultStep === 'number' && Number.isFinite(p.defaultStep) ? Math.trunc(p.defaultStep) : 0
      next[id] = steps.length > 0 ? Math.min(Math.max(0, rawDef), steps.length - 1) : Math.max(0, rawDef)
    } else if (el.type === 'Checklist' && Array.isArray(p.items)) {
      const checked: string[] = []
      for (const item of p.items) {
        if (item && typeof item === 'object' && (item as Record<string, unknown>).checked === true) {
          const itemId = String((item as Record<string, unknown>).id ?? (item as Record<string, unknown>).label ?? '')
          if (itemId) checked.push(itemId)
        }
      }
      next[id] = checked
    }
  }
  return next
}
