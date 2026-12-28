import type { PersistedState } from '../types'

const KEY = 'mindsync.v1'

export const EMPTY_STATE: PersistedState = {
  sourceText: '',
  routine: null,
  items: [],
  callouts: [],
  takenByDate: {},
  remindersEnabled: false,
  savedAt: null,
}

export function hasSavedState(): boolean {
  try {
    return localStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

export function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...EMPTY_STATE }
    const parsed = JSON.parse(raw) as PersistedState
    return {
      ...EMPTY_STATE,
      ...parsed,
      items: parsed.items ?? [],
      callouts: parsed.callouts ?? [],
      takenByDate: parsed.takenByDate ?? {},
    }
  } catch {
    return { ...EMPTY_STATE }
  }
}

export function saveState(state: PersistedState): void {
  localStorage.setItem(KEY, JSON.stringify(state))
}
