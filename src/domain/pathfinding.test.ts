import { describe, expect, it } from 'vitest'
import { rect } from './geometry'
import { buildGrid, cellAt } from './grid'
import { distanceField, tracePath } from './pathfinding'
import type { Venue } from './venue'

const venue = (overrides: Partial<Venue> = {}): Venue => ({
  name: 'test',
  source: 'test',
  bounds: { x: 0, y: 0, width: 20, height: 20 },
  metersPerUnit: 1,
  start: { x: 0.5, y: 0.5, label: 'start' },
  end: { x: 19.5, y: 19.5, label: 'end' },
  labels: [],
  walls: [],
  obstacles: [],
  booths: [],
  ...overrides,
})

const opts = { cellSize: 1, maxSlit: 0 }

describe('distanceField', () => {
  it('直線方向の距離はセル数 × セルサイズ', () => {
    const g = buildGrid(venue(), { cellSize: 2, maxSlit: 0 })
    const f = distanceField(g, [cellAt(g, { x: 1, y: 1 })])
    expect(f.dist[cellAt(g, { x: 11, y: 1 })]).toBeCloseTo(10)
  })

  it('斜め移動は √2 倍', () => {
    const g = buildGrid(venue(), opts)
    const f = distanceField(g, [cellAt(g, { x: 0.5, y: 0.5 })])
    expect(f.dist[cellAt(g, { x: 3.5, y: 3.5 })]).toBeCloseTo(3 * Math.SQRT2)
  })

  it('障害物を迂回する', () => {
    // x=5 の縦の障害物 (y: 0-15) を下から回り込む
    const g = buildGrid(venue({ obstacles: [{ label: 'w', polygon: rect(5, 0, 1, 15), center: { x: 5.5, y: 7 } }] }), opts)
    const f = distanceField(g, [cellAt(g, { x: 3.5, y: 0.5 })])
    const target = cellAt(g, { x: 7.5, y: 0.5 })
    expect(f.dist[target]).toBeGreaterThan(28)
    const path = tracePath(f, target)
    expect(path[0]).toBe(cellAt(g, { x: 3.5, y: 0.5 }))
    expect(path.at(-1)).toBe(target)
    expect(path.every((c) => g.blocked[c] === 0)).toBe(true)
  })

  it('複数の始点からは最も近い始点の距離になる', () => {
    const g = buildGrid(venue(), opts)
    const f = distanceField(g, [cellAt(g, { x: 0.5, y: 0.5 }), cellAt(g, { x: 19.5, y: 0.5 })])
    expect(f.dist[cellAt(g, { x: 17.5, y: 0.5 })]).toBeCloseTo(2)
  })

  it('targets を渡すと、最初に到達した target で探索を打ち切る (その target の距離は正しい)', () => {
    const g = buildGrid(venue({ obstacles: [{ label: 'w', polygon: rect(5, 0, 1, 15), center: { x: 5.5, y: 7 } }] }), opts)
    const source = cellAt(g, { x: 3.5, y: 0.5 })
    const target = cellAt(g, { x: 7.5, y: 0.5 })
    const full = distanceField(g, [source])
    const early = distanceField(g, [source], [target])
    expect(early.dist[target]).toBeCloseTo(full.dist[target]!)
    expect(tracePath(early, target)).toEqual(tracePath(full, target))
    // target より遠いセルは計算しない
    const reached = (f: typeof full) => f.dist.filter(Number.isFinite).length
    expect(reached(early)).toBeLessThan(reached(full))
  })

  it('到達不能なセルは Infinity', () => {
    const g = buildGrid(venue({ walls: [[{ x: 10.5, y: 0 }, { x: 10.5, y: 20 }]] }), opts)
    const f = distanceField(g, [cellAt(g, { x: 0.5, y: 0.5 })])
    expect(f.dist[cellAt(g, { x: 15.5, y: 0.5 })]).toBe(Infinity)
  })
})
