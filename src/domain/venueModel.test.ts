import { describe, expect, it } from 'vitest'
import { boundingBox, rect } from './geometry'
import { createVenueModel, distanceRow, legPath } from './venueModel'
import type { Venue } from './venue'

const venue: Venue = {
  name: 'test',
  source: 'test',
  bounds: { x: 0, y: 0, width: 40, height: 20 },
  metersPerUnit: 1,
  start: { x: 1, y: 19, label: 'start' },
  end: { x: 39, y: 19, label: 'end' },
  labels: [],
  walls: [],
  obstacles: [],
  booths: [
    { id: 'A-01', name: 'a', group: 'A', polygon: rect(10, 6, 4, 4) },
    { id: 'A-02', name: 'b', group: 'A', polygon: rect(26, 6, 4, 4) },
  ],
}
const model = createVenueModel(venue, { cellSize: 1, maxSlit: 0 })

describe('createVenueModel', () => {
  it('ノードは start / end / 全ブース', () => {
    expect(model.nodeKeys).toEqual(['start', 'end', 'A-01', 'A-02'])
  })
})

describe('distanceRow', () => {
  it('あるノードから全ノードへの歩行距離を返す', () => {
    const row = distanceRow(model, 'A-01')
    expect(row.get('A-01')).toBe(0)
    // A-01 右面 (x=14) から A-02 左面 (x=26) の立ち寄り点まで: 中心間 14.5 → 25.5 で 11
    expect(row.get('A-02')).toBeCloseTo(11)
    expect(row.get('start')).toBeGreaterThan(0)
    expect(row.get('end')).toBeGreaterThan(0)
  })

  it('距離は対称', () => {
    expect(distanceRow(model, 'A-02').get('start')).toBeCloseTo(distanceRow(model, 'start').get('A-02')!)
  })

  it('未知のノードはエラー', () => {
    expect(() => distanceRow(model, 'Z-99')).toThrow(/unknown node: Z-99/)
  })
})

describe('legPath', () => {
  it('始点から目的ブースの立ち寄り点までの折れ線を返す', () => {
    const path = legPath(model, 'start', 'A-01')
    expect(path[0]).toEqual({ x: 1.5, y: 19.5 })
    const last = path.at(-1)!
    const b = boundingBox(venue.booths[0]!.polygon)
    // 終点はブースに接するセルの中心
    expect(last.x).toBeGreaterThanOrEqual(b.minX - 1)
    expect(last.x).toBeLessThanOrEqual(b.maxX + 1)
    expect(last.y).toBeGreaterThanOrEqual(b.minY - 1)
    expect(last.y).toBeLessThanOrEqual(b.maxY + 1)
  })

  it('折れ線は直線区間の頂点だけに間引かれる', () => {
    const straight = createVenueModel({ ...venue, booths: [] }, { cellSize: 1, maxSlit: 0 })
    expect(legPath(straight, 'start', 'end')).toEqual([
      { x: 1.5, y: 19.5 },
      { x: 39.5, y: 19.5 },
    ])
  })
})
