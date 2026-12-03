import type { Dispatch } from 'react'
import { formatDuration, formatMeters } from '../domain/format'
import type { Plan, Priority, Selection } from '../domain/planner'
import type { Action } from '../domain/reducer'
import type { Booth } from '../domain/venue'

type Props = {
  readonly mode: 'plan' | 'day'
  readonly selections: readonly Selection[]
  readonly visited: readonly string[]
  readonly plan: Plan | null
  readonly computing: boolean
  readonly error: string | null
  readonly boothById: ReadonlyMap<string, Booth>
  readonly dispatch: Dispatch<Action>
  readonly onFocus: (id: string | null) => void
}

const PRIORITY_LABEL: Readonly<Record<Priority, string>> = { top: '最優先', high: '優先', normal: '通常' }
const PRIORITIES: readonly Priority[] = ['top', 'high', 'normal']

const StopControls = ({ selection, dispatch }: { selection: Selection; dispatch: Dispatch<Action> }) => (
  <div className="stop-controls">
    <div className="segmented" role="group" aria-label="優先度">
      {PRIORITIES.map((p) => (
        <button
          key={p}
          type="button"
          className={`seg priority-${p}${selection.priority === p ? ' active' : ''}`}
          aria-pressed={selection.priority === p}
          onClick={() => dispatch({ type: 'setPriority', id: selection.id, priority: p })}
        >
          {PRIORITY_LABEL[p]}
        </button>
      ))}
    </div>
    <label className="dwell">
      滞在
      <button
        type="button"
        aria-label="滞在時間を減らす"
        onClick={() => dispatch({ type: 'setDwell', id: selection.id, minutes: Math.max(0, selection.dwellMinutes - 1) })}
      >
        −
      </button>
      <span className="dwell-value">{selection.dwellMinutes}分</span>
      <button
        type="button"
        aria-label="滞在時間を増やす"
        onClick={() => dispatch({ type: 'setDwell', id: selection.id, minutes: selection.dwellMinutes + 1 })}
      >
        ＋
      </button>
    </label>
  </div>
)

export const RoutePanel = ({ mode, selections, visited, plan, computing, error, boothById, dispatch, onFocus }: Props) => {
  const selectionById = new Map(selections.map((s) => [s.id, s]))
  const visitedSet = new Set(visited)
  // 計算中・失敗時は選択順で表示する
  const ordered = plan ? plan.stops.map((s) => s.id) : selections.filter((s) => !visitedSet.has(s.id)).map((s) => s.id)
  const stopById = new Map(plan?.stops.map((s) => [s.id, s]) ?? [])
  const dwellTotal = plan?.stops.reduce((s, x) => s + x.dwellSeconds, 0) ?? 0

  if (selections.length === 0) {
    return (
      <div className="panel-empty">
        <p>行きたいブースを選んでください。</p>
        <p>地図のブースをタップするか、「ブース」タブで検索して追加できます。</p>
      </div>
    )
  }

  return (
    <div className="route-panel">
      <div className="summary" aria-live="polite">
        {error ? (
          <p className="error">{error}</p>
        ) : plan ? (
          <>
            <p className="summary-main">
              残り {plan.stops.length} ブース・所要 <strong>{formatDuration(plan.totalSeconds)}</strong>
              {computing && <span className="computing">（再計算中…）</span>}
            </p>
            <p className="summary-sub">
              移動 {formatDuration(plan.totalSeconds - dwellTotal)}（{formatMeters(plan.totalMeters)}）・滞在 {formatDuration(dwellTotal)}
              {plan.from !== 'start' && <> ・現在地 {plan.from}</>}
            </p>
          </>
        ) : (
          <p className="summary-main">計算中…</p>
        )}
      </div>

      <ol className="stops">
        {ordered.map((id, i) => {
          const booth = boothById.get(id)
          const sel = selectionById.get(id)
          const stop = stopById.get(id)
          if (!booth || !sel) return null
          return (
            <li key={id} className={`stop priority-${sel.priority}`} onPointerEnter={() => onFocus(id)} onPointerLeave={() => onFocus(null)}>
              <div className="stop-head">
                <span className="stop-number">{i + 1}</span>
                <span className="stop-title">
                  <span className="stop-id">{id}</span> {booth.name}
                </span>
                {stop && <span className="stop-eta">+{formatDuration(stop.arrivalSeconds)}</span>}
                {mode === 'day' ? (
                  <button type="button" className="visit-button" onClick={() => dispatch({ type: 'markVisited', id })}>
                    訪問済み
                  </button>
                ) : (
                  <button type="button" className="remove-button" aria-label={`${id} を外す`} onClick={() => dispatch({ type: 'toggleBooth', id })}>
                    ×
                  </button>
                )}
              </div>
              <StopControls selection={sel} dispatch={dispatch} />
            </li>
          )
        })}
      </ol>
      <p className="route-end">→ 総合レジ入口</p>

      {visited.length > 0 && (
        <details className="visited" open={mode === 'day'}>
          <summary>訪問済み {visited.length} 件</summary>
          <ul>
            {visited.map((id) => (
              <li key={id}>
                <span className="stop-id">{id}</span> {boothById.get(id)?.name}
                <button type="button" onClick={() => dispatch({ type: 'unmarkVisited', id })}>
                  取り消し
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
