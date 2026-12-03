import { useMemo, useState } from 'react'
import { BoothPicker } from './components/BoothPicker'
import { MapView } from './components/MapView'
import { RoutePanel } from './components/RoutePanel'
import { SettingsPanel } from './components/SettingsPanel'
import { VENUE } from './data/venue'
import type { PlanInput } from './domain/planner'
import { useAppState } from './hooks/useAppState'
import { useRoutePlan } from './hooks/useRoutePlan'

type Tab = 'route' | 'booths' | 'settings'
type Mode = 'plan' | 'day'

const KNOWN_IDS: ReadonlySet<string> = new Set(VENUE.booths.map((b) => b.id))
const BOOTH_BY_ID = new Map(VENUE.booths.map((b) => [b.id, b]))

const App = () => {
  const { state, dispatch, notice, dismissNotice, pendingShare, resolvePendingShare } = useAppState(KNOWN_IDS)
  const [tab, setTab] = useState<Tab>(state.selections.length === 0 ? 'booths' : 'route')
  const [mode, setMode] = useState<Mode>(state.visited.length > 0 ? 'day' : 'plan')
  const [focusId, setFocusId] = useState<string | null>(null)

  const input: PlanInput = useMemo(
    () => ({ selections: state.selections, visited: state.visited, settings: state.settings }),
    [state.selections, state.visited, state.settings],
  )
  const { plan, legs, computing, error } = useRoutePlan(input)

  const selectionMap = useMemo(() => new Map(state.selections.map((s) => [s.id, s])), [state.selections])
  const visitedSet = useMemo(() => new Set(state.visited), [state.visited])
  const stopNumbers = useMemo(() => new Map(plan?.stops.map((s, i) => [s.id, i + 1]) ?? []), [plan])

  const onBoothTap = (id: string) => {
    if (mode === 'day' && selectionMap.has(id)) {
      dispatch({ type: visitedSet.has(id) ? 'unmarkVisited' : 'markVisited', id })
    } else {
      dispatch({ type: 'toggleBooth', id })
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>
          {VENUE.name} <span>巡回ルート</span>
        </h1>
        <div className="mode-toggle segmented" role="group" aria-label="モード">
          <button type="button" className={`seg${mode === 'plan' ? ' active' : ''}`} aria-pressed={mode === 'plan'} onClick={() => setMode('plan')}>
            計画
          </button>
          <button type="button" className={`seg${mode === 'day' ? ' active' : ''}`} aria-pressed={mode === 'day'} onClick={() => setMode('day')}>
            当日
          </button>
        </div>
      </header>

      {notice && (
        <div className="banner" role="status">
          <span>{notice}</span>
          <button type="button" onClick={dismissNotice} aria-label="閉じる">
            ×
          </button>
        </div>
      )}
      {pendingShare && (
        <div className="banner warn" role="alert">
          <span>共有URLの内容（{pendingShare.selections.length} ブース）で、この端末の選択を置き換えますか？</span>
          <button type="button" onClick={() => resolvePendingShare(true)}>
            置き換える
          </button>
          <button type="button" onClick={() => resolvePendingShare(false)}>
            そのまま
          </button>
        </div>
      )}

      <main className="app-main">
        <MapView
          venue={VENUE}
          selections={selectionMap}
          visited={visitedSet}
          stopNumbers={stopNumbers}
          legs={legs}
          from={plan?.from ?? 'start'}
          highlightId={focusId}
          onBoothTap={onBoothTap}
        />
        <section className="panel">
          <nav className="tabs" role="tablist">
            {(
              [
                ['route', `ルート${state.selections.length > 0 ? `（${state.selections.length - state.visited.length}）` : ''}`],
                ['booths', 'ブース'],
                ['settings', '設定'],
              ] as const
            ).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} className={`tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="panel-body">
            {tab === 'route' && (
              <RoutePanel
                mode={mode}
                selections={state.selections}
                visited={state.visited}
                plan={plan}
                computing={computing}
                error={error}
                boothById={BOOTH_BY_ID}
                dispatch={dispatch}
                onFocus={setFocusId}
              />
            )}
            {tab === 'booths' && <BoothPicker booths={VENUE.booths} selections={selectionMap} dispatch={dispatch} onFocus={setFocusId} />}
            {tab === 'settings' && <SettingsPanel state={state} venue={VENUE} dispatch={dispatch} />}
          </div>
        </section>
      </main>
    </div>
  )
}

export default App
