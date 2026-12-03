import { describe, expect, it } from 'vitest'
import { rect } from './geometry'
import { accessCells, buildGrid, cellAt, cellCenter } from './grid'
import type { Venue } from './venue'

const baseVenue = (overrides: Partial<Venue> = {}): Venue => ({
  name: 'test',
  source: 'test',
  bounds: { x: 0, y: 0, width: 40, height: 20 },
  metersPerUnit: 1,
  start: { x: 1, y: 1, label: 'start' },
  end: { x: 39, y: 19, label: 'end' },
  labels: [],
  walls: [],
  obstacles: [],
  booths: [],
  ...overrides,
})

describe('buildGrid', () => {
  it('会場範囲をセルに分割する', () => {
    const g = buildGrid(baseVenue(), { cellSize: 2, maxSlit: 0 })
    expect(g.cols).toBe(20)
    expect(g.rows).toBe(10)
    expect(cellAt(g, { x: 3, y: 5 })).toBe(2 * 20 + 1)
    expect(cellCenter(g, 2 * 20 + 1)).toEqual({ x: 3, y: 5 })
  })

  it('ブース内のセルは通行不可で、そのブースに帰属する', () => {
    const venue = baseVenue({ booths: [{ id: 'A-01', name: 'a', group: 'A', polygon: rect(10, 4, 6, 6) }] })
    const g = buildGrid(venue, { cellSize: 2, maxSlit: 0 })
    const inside = cellAt(g, { x: 13, y: 7 })
    expect(g.blocked[inside]).toBe(1)
    expect(g.owner[inside]).toBe(0)
    const outside = cellAt(g, { x: 5, y: 7 })
    expect(g.blocked[outside]).toBe(0)
    expect(g.owner[outside]).toBe(-1)
  })

  it('壁を横切るセルは通行不可になり、壁の向こうは到達不能になる', () => {
    const venue = baseVenue({ walls: [[{ x: 20, y: 0 }, { x: 20, y: 20 }]] })
    const g = buildGrid(venue, { cellSize: 2, maxSlit: 0 })
    expect(g.reachable[cellAt(g, { x: 5, y: 5 })]).toBe(1)
    expect(g.reachable[cellAt(g, { x: 35, y: 5 })]).toBe(0)
  })

  it('ブース同士の狭い隙間は通行不可として埋める', () => {
    const booths = [
      { id: 'A-01', name: 'a', group: 'A', polygon: rect(10, 2, 6, 16) },
      { id: 'A-02', name: 'b', group: 'A', polygon: rect(19, 2, 6, 16) },
    ]
    const closed = buildGrid(baseVenue({ booths }), { cellSize: 1, maxSlit: 5 })
    expect(closed.blocked[cellAt(closed, { x: 17.5, y: 10 })]).toBe(1)
    const open = buildGrid(baseVenue({ booths }), { cellSize: 1, maxSlit: 2 })
    expect(open.blocked[cellAt(open, { x: 17.5, y: 10 })]).toBe(0)
  })

  it('始点が通行不可のセルならエラー', () => {
    const venue = baseVenue({ obstacles: [{ label: 'x', polygon: rect(0, 0, 4, 4), center: { x: 2, y: 2 } }] })
    expect(() => buildGrid(venue, { cellSize: 2, maxSlit: 0 })).toThrow(/start/)
  })
})

describe('accessCells', () => {
  it('ブースに隣接する通行可能セルを返す', () => {
    const venue = baseVenue({ booths: [{ id: 'A-01', name: 'a', group: 'A', polygon: rect(10, 4, 4, 4) }] })
    const g = buildGrid(venue, { cellSize: 2, maxSlit: 0 })
    const cells = accessCells(g, 0).map((c) => cellCenter(g, c))
    // ブースは x:10-14, y:4-8 → セル (5..6, 2..3)。4 近傍で隣接する 8 セル
    expect(cells).toHaveLength(8)
    expect(cells).toContainEqual({ x: 9, y: 5 })
    expect(cells).toContainEqual({ x: 15, y: 7 })
    expect(cells).toContainEqual({ x: 11, y: 3 })
    expect(cells).toContainEqual({ x: 13, y: 9 })
  })

  it('到達不能な領域に面したセルは含めない', () => {
    // 壁で右半分を閉じ、ブースは壁をまたいで置く
    const venue = baseVenue({
      walls: [[{ x: 20.5, y: 0 }, { x: 20.5, y: 20 }]],
      booths: [{ id: 'A-01', name: 'a', group: 'A', polygon: rect(16, 8, 8, 4) }],
    })
    const g = buildGrid(venue, { cellSize: 1, maxSlit: 0 })
    const xs = accessCells(g, 0).map((c) => cellCenter(g, c).x)
    expect(xs.length).toBeGreaterThan(0)
    expect(xs.every((x) => x < 20)).toBe(true)
  })
})
