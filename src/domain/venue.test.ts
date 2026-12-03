import { describe, expect, it } from 'vitest'
import rawVenue from '../data/venue.json'
import { parseVenue } from './venue'

const minimal = {
  version: 1,
  name: 'テスト会場',
  source: 'test',
  bounds: { x: 0, y: 0, width: 100, height: 50 },
  metersPerUnit: 0.1,
  start: { x: 5, y: 45, label: '入口' },
  end: { x: 95, y: 45, label: 'レジ' },
  labels: [{ text: '入口', x: 5, y: 48 }],
  walls: [[[0, 0], [100, 0]]],
  obstacles: [{ label: '柱', polygon: [[40, 40], [45, 40], [45, 45]], center: [43, 42] }],
  booths: [{ id: 'A-01', name: '店', group: 'A', polygon: [[10, 10], [20, 10], [20, 20], [10, 20]] }],
}

describe('parseVenue', () => {
  it('座標配列を Point に変換する', () => {
    const v = parseVenue(minimal)
    expect(v.booths[0]!.polygon[1]).toEqual({ x: 20, y: 10 })
    expect(v.walls[0]).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }])
    expect(v.obstacles[0]!.label).toBe('柱')
    expect(v.start).toEqual({ x: 5, y: 45, label: '入口' })
  })

  it('ブース ID の重複はエラー', () => {
    const dup = { ...minimal, booths: [minimal.booths[0], minimal.booths[0]] }
    expect(() => parseVenue(dup)).toThrow(/duplicate booth id: A-01/)
  })

  it('頂点が 3 未満の多角形はエラー', () => {
    const bad = { ...minimal, booths: [{ ...minimal.booths[0], polygon: [[0, 0], [1, 1]] }] }
    expect(() => parseVenue(bad)).toThrow(/booths\[0\]\.polygon/)
  })

  it('必須フィールド欠落はパス付きでエラー', () => {
    const { metersPerUnit: _omit, ...rest } = minimal
    expect(() => parseVenue(rest)).toThrow(/metersPerUnit/)
  })
})

describe('venue.json (文具女子博2026)', () => {
  const venue = parseVenue(rawVenue)

  it('211 ブースを含み、ID は一意', () => {
    expect(venue.booths).toHaveLength(211)
    expect(new Set(venue.booths.map((b) => b.id)).size).toBe(211)
  })

  it('全ブースに名前がある', () => {
    expect(venue.booths.filter((b) => b.name.trim() === '').map((b) => b.id)).toEqual([])
  })

  it('全ブースが会場の範囲内にある', () => {
    const { x, y, width, height } = venue.bounds
    const outside = venue.booths.filter((b) =>
      b.polygon.some((p) => p.x < x || p.y < y || p.x > x + width || p.y > y + height),
    )
    expect(outside.map((b) => b.id)).toEqual([])
  })
})
