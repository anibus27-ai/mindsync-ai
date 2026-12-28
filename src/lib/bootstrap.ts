import { PRESETS } from '../data/presets'
import type { ParsedPlan, PersistedState } from '../types'
import { parseRegimen } from './parser'
import { EMPTY_STATE, hasSavedState, loadState, saveState } from './storage'

export const DEFAULT_PRESET = PRESETS[0]

export function planFromState(state: PersistedState): ParsedPlan | null {
  if (!state.items.length) return null
  return {
    routine: state.routine ?? parseRegimen(state.sourceText || DEFAULT_PRESET.text).routine,
    items: state.items,
    callouts: state.callouts,
    sourceText: state.sourceText,
  }
}

export function seedExecutiveStack(): PersistedState {
  const parsed = parseRegimen(DEFAULT_PRESET.text)
  return {
    ...EMPTY_STATE,
    sourceText: parsed.sourceText,
    routine: parsed.routine,
    items: parsed.items,
    callouts: parsed.callouts,
    savedAt: new Date().toISOString(),
  }
}

export function bootstrapState(): PersistedState {
  if (hasSavedState()) return loadState()
  const seeded = seedExecutiveStack()
  saveState(seeded)
  return seeded
}
