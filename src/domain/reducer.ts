import type { AppSettings, AppState } from './persistence'
import type { Priority, Selection } from './planner'

export type Action =
  | { readonly type: 'toggleBooth'; readonly id: string }
  | { readonly type: 'setPriority'; readonly id: string; readonly priority: Priority }
  | { readonly type: 'setDwell'; readonly id: string; readonly minutes: number }
  | { readonly type: 'markVisited'; readonly id: string }
  | { readonly type: 'unmarkVisited'; readonly id: string }
  | { readonly type: 'resetVisited' }
  | { readonly type: 'setSettings'; readonly settings: Partial<AppSettings> }
  | { readonly type: 'clearAll' }
  | { readonly type: 'replace'; readonly state: AppState }

const isNonNegative = (v: number): boolean => Number.isFinite(v) && v >= 0

const assertValidSettings = (s: AppSettings): void => {
  if (!isNonNegative(s.lambda)) throw new Error(`lambda must be a finite non-negative number: ${s.lambda}`)
  if (!(Number.isFinite(s.walkingSpeed) && s.walkingSpeed > 0)) {
    throw new Error(`walkingSpeed must be a positive number: ${s.walkingSpeed}`)
  }
  if (!isNonNegative(s.defaultDwellMinutes)) {
    throw new Error(`defaultDwellMinutes must be a finite non-negative number: ${s.defaultDwellMinutes}`)
  }
}

const updateSelection = (state: AppState, id: string, fn: (s: Selection) => Selection): AppState => ({
  ...state,
  selections: state.selections.map((s) => (s.id === id ? fn(s) : s)),
})

export const reduce = (state: AppState, action: Action): AppState => {
  switch (action.type) {
    case 'toggleBooth': {
      const selected = state.selections.some((s) => s.id === action.id)
      return selected
        ? {
            ...state,
            selections: state.selections.filter((s) => s.id !== action.id),
            visited: state.visited.filter((id) => id !== action.id),
          }
        : {
            ...state,
            selections: [
              ...state.selections,
              { id: action.id, priority: 'normal', dwellMinutes: state.settings.defaultDwellMinutes },
            ],
          }
    }
    case 'setPriority':
      return updateSelection(state, action.id, (s) => ({ ...s, priority: action.priority }))
    case 'setDwell':
      if (!(Number.isFinite(action.minutes) && action.minutes >= 0)) {
        throw new Error(`dwell minutes must be a finite non-negative number: ${action.minutes}`)
      }
      return updateSelection(state, action.id, (s) => ({ ...s, dwellMinutes: action.minutes }))
    case 'markVisited':
      return state.visited.includes(action.id) || !state.selections.some((s) => s.id === action.id)
        ? state
        : { ...state, visited: [...state.visited, action.id] }
    case 'unmarkVisited':
      return { ...state, visited: state.visited.filter((id) => id !== action.id) }
    case 'resetVisited':
      return { ...state, visited: [] }
    case 'setSettings': {
      const settings = { ...state.settings, ...action.settings }
      assertValidSettings(settings)
      return { ...state, settings }
    }
    case 'clearAll':
      return { ...state, selections: [], visited: [] }
    case 'replace':
      return action.state
  }
}
