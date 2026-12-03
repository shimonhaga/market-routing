import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, DEFAULT_STATE, type AppState } from './persistence'
import { reduce } from './reducer'

const DEFAULT_DWELL_MINUTES = DEFAULT_SETTINGS.defaultDwellMinutes

const withBooths = (...ids: string[]): AppState =>
  ids.reduce((s, id) => reduce(s, { type: 'toggleBooth', id }), DEFAULT_STATE)

describe('reduce', () => {
  it('toggleBooth: 未選択なら通常・標準滞在時間で追加、選択済みなら外す', () => {
    const s1 = reduce(DEFAULT_STATE, { type: 'toggleBooth', id: 'D-01' })
    expect(s1.selections).toEqual([{ id: 'D-01', priority: 'normal', dwellMinutes: DEFAULT_DWELL_MINUTES }])
    const s2 = reduce(s1, { type: 'toggleBooth', id: 'D-01' })
    expect(s2.selections).toEqual([])
  })

  it('toggleBooth: 設定の滞在時間の既定値で追加する', () => {
    const s = reduce(DEFAULT_STATE, { type: 'setSettings', settings: { defaultDwellMinutes: 7 } })
    expect(reduce(s, { type: 'toggleBooth', id: 'D-01' }).selections).toEqual([
      { id: 'D-01', priority: 'normal', dwellMinutes: 7 },
    ])
  })

  it('既定値を変えても、選択済みのブースの滞在時間は変わらない', () => {
    const s = reduce(withBooths('D-01'), { type: 'setSettings', settings: { defaultDwellMinutes: 10 } })
    expect(s.selections).toEqual([{ id: 'D-01', priority: 'normal', dwellMinutes: DEFAULT_DWELL_MINUTES }])
  })

  it('setSettings は不正な値 (負・非有限、歩行速度 0 以下) をエラーにする', () => {
    expect(() => reduce(DEFAULT_STATE, { type: 'setSettings', settings: { defaultDwellMinutes: -1 } })).toThrow(
      /defaultDwellMinutes/,
    )
    expect(() => reduce(DEFAULT_STATE, { type: 'setSettings', settings: { lambda: NaN } })).toThrow(/lambda/)
    expect(() => reduce(DEFAULT_STATE, { type: 'setSettings', settings: { walkingSpeed: 0 } })).toThrow(/walkingSpeed/)
  })

  it('toggleBooth で外したブースは訪問済みからも消える', () => {
    const s = reduce(withBooths('D-01'), { type: 'markVisited', id: 'D-01' })
    expect(reduce(s, { type: 'toggleBooth', id: 'D-01' }).visited).toEqual([])
  })

  it('setPriority / setDwell は対象ブースだけ変える', () => {
    const s = reduce(reduce(withBooths('D-01', 'D-02'), { type: 'setPriority', id: 'D-02', priority: 'top' }), {
      type: 'setDwell',
      id: 'D-01',
      minutes: 10,
    })
    expect(s.selections).toEqual([
      { id: 'D-01', priority: 'normal', dwellMinutes: 10 },
      { id: 'D-02', priority: 'top', dwellMinutes: DEFAULT_DWELL_MINUTES },
    ])
  })

  it('setDwell は負や非有限の値をエラーにする', () => {
    expect(() => reduce(withBooths('D-01'), { type: 'setDwell', id: 'D-01', minutes: -1 })).toThrow(/dwell/)
    expect(() => reduce(withBooths('D-01'), { type: 'setDwell', id: 'D-01', minutes: NaN })).toThrow(/dwell/)
  })

  it('markVisited は選択済みのブースを訪問順に記録する (重複・未選択は無視)', () => {
    let s = withBooths('D-01', 'D-02')
    s = reduce(s, { type: 'markVisited', id: 'D-02' })
    s = reduce(s, { type: 'markVisited', id: 'D-01' })
    s = reduce(s, { type: 'markVisited', id: 'D-02' })
    s = reduce(s, { type: 'markVisited', id: 'D-99' })
    expect(s.visited).toEqual(['D-02', 'D-01'])
  })

  it('unmarkVisited / resetVisited', () => {
    let s = withBooths('D-01', 'D-02')
    s = reduce(reduce(s, { type: 'markVisited', id: 'D-01' }), { type: 'markVisited', id: 'D-02' })
    expect(reduce(s, { type: 'unmarkVisited', id: 'D-01' }).visited).toEqual(['D-02'])
    expect(reduce(s, { type: 'resetVisited' }).visited).toEqual([])
  })

  it('setSettings は一部だけ更新できる', () => {
    expect(reduce(DEFAULT_STATE, { type: 'setSettings', settings: { lambda: 3 } }).settings).toEqual({
      ...DEFAULT_STATE.settings,
      lambda: 3,
    })
  })

  it('clearAll は選択と訪問済みを消し、設定は残す', () => {
    const s = reduce(reduce(withBooths('D-01'), { type: 'setSettings', settings: { lambda: 3 } }), { type: 'clearAll' })
    expect(s.selections).toEqual([])
    expect(s.visited).toEqual([])
    expect(s.settings.lambda).toBe(3)
  })

  it('replace は状態を丸ごと置き換える', () => {
    const next = withBooths('E-01')
    expect(reduce(DEFAULT_STATE, { type: 'replace', state: next })).toBe(next)
  })
})
