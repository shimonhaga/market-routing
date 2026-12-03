import { useMemo, useState, type Dispatch } from 'react'
import type { Selection } from '../domain/planner'
import type { Action } from '../domain/reducer'
import { searchBooths } from '../domain/search'
import type { Booth } from '../domain/venue'

type Props = {
  readonly booths: readonly Booth[]
  readonly selections: ReadonlyMap<string, Selection>
  readonly dispatch: Dispatch<Action>
  readonly onFocus: (id: string | null) => void
}

const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F'] as const

export const BoothPicker = ({ booths, selections, dispatch, onFocus }: Props) => {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [onlySelected, setOnlySelected] = useState(false)

  const results = useMemo(
    () =>
      searchBooths(booths, query).filter(
        (b) => (group === null || b.group === group) && (!onlySelected || selections.has(b.id)),
      ),
    [booths, query, group, onlySelected, selections],
  )

  return (
    <div className="booth-picker">
      <input
        type="search"
        className="search"
        placeholder="ブース番号・名前で検索（例: D-12, ミドリ）"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="ブース検索"
      />
      <div className="chips" role="group" aria-label="エリア">
        <button type="button" className={`chip${group === null ? ' active' : ''}`} onClick={() => setGroup(null)}>
          すべて
        </button>
        {GROUPS.map((g) => (
          <button key={g} type="button" className={`chip group-${g}${group === g ? ' active' : ''}`} onClick={() => setGroup(group === g ? null : g)}>
            {g}
          </button>
        ))}
        <label className="only-selected">
          <input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} />
          選択中のみ
        </label>
      </div>
      <p className="result-count">
        {results.length} 件（選択中 {selections.size} 件）
      </p>
      <ul className="booth-list">
        {results.map((b) => {
          const selected = selections.has(b.id)
          return (
            <li key={b.id}>
              <button
                type="button"
                className={`booth-row${selected ? ' selected' : ''}`}
                aria-pressed={selected}
                onClick={() => dispatch({ type: 'toggleBooth', id: b.id })}
                onPointerEnter={() => onFocus(b.id)}
                onPointerLeave={() => onFocus(null)}
              >
                <span className={`check group-${b.group}`}>{selected ? '✓' : ''}</span>
                <span className="stop-id">{b.id}</span>
                <span className="booth-row-name">{b.name}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
