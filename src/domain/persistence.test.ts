import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, decodeShare, deserializeState, encodeShare, serializeState, type AppState } from './persistence'

const state: AppState = {
  selections: [
    { id: 'D-12', priority: 'top', dwellMinutes: 3 },
    { id: 'E-01', priority: 'normal', dwellMinutes: 10 },
    { id: 'A-07', priority: 'high', dwellMinutes: 0.5 },
  ],
  visited: ['D-12'],
  settings: { lambda: 1.5, walkingSpeed: 0.8, defaultDwellMinutes: 5 },
}
const known = new Set(['D-12', 'E-01', 'A-07'])

describe('serializeState / deserializeState', () => {
  it('往復で同じ状態に戻る', () => {
    expect(deserializeState(serializeState(state), known)).toEqual({ ok: true, value: state })
  })

  it('滞在時間の既定値がない古い保存データは、既定値 (3 分) で補う', () => {
    const old = JSON.stringify({ version: 1, ...state, settings: { lambda: 1.5, walkingSpeed: 0.8 } })
    expect(deserializeState(old, known)).toEqual({
      ok: true,
      value: { ...state, settings: { ...state.settings, defaultDwellMinutes: 3 } },
    })
  })

  it('保存データがなければ既定値', () => {
    expect(deserializeState(null, known)).toEqual({ ok: true, value: DEFAULT_STATE })
  })

  it('壊れた JSON は理由付きで失敗', () => {
    const r = deserializeState('{oops', known)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/JSON/)
  })

  it('形式が違えば理由付きで失敗', () => {
    const r = deserializeState(JSON.stringify({ version: 1, selections: 'x' }), known)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/selections/)
  })

  it('会場に存在しないブースは除外する (配置変更への備え)', () => {
    const r = deserializeState(serializeState(state), new Set(['E-01']))
    expect(r).toEqual({
      ok: true,
      value: { ...state, selections: [state.selections[1]], visited: [] },
    })
  })
})

describe('encodeShare / decodeShare', () => {
  it('選択と設定を URL クエリ文字列に変換し、元に戻せる (訪問済みは含めない)', () => {
    const query = encodeShare(state)
    expect(query).toBe('r=D-12.t.3_E-01.n.10_A-07.h.0.5&l=1.5&v=0.8&d=5')
    expect(decodeShare(query, known)).toEqual({ ok: true, value: { ...state, visited: [] } })
  })

  it('共有パラメータがなければ null', () => {
    expect(decodeShare('', known)).toEqual({ ok: true, value: null })
    expect(decodeShare('foo=1', known)).toEqual({ ok: true, value: null })
  })

  it('不正な要素は理由付きで失敗', () => {
    const r = decodeShare('r=D-12.x.3', known)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/D-12\.x\.3/)
  })

  it('未知のブースは理由付きで失敗', () => {
    const r = decodeShare('r=Z-99.t.3', known)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/Z-99/)
  })

  it('滞在時間の既定値 d が不正なら理由付きで失敗', () => {
    const r = decodeShare('r=E-01.n.3&d=-2', known)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/設定 d/)
  })

  it('設定が省略されたら既定値を使う', () => {
    const r = decodeShare('r=E-01.n.3', known)
    expect(r).toEqual({
      ok: true,
      value: { selections: [{ id: 'E-01', priority: 'normal', dwellMinutes: 3 }], visited: [], settings: DEFAULT_STATE.settings },
    })
  })
})
