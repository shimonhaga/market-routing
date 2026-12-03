import { describe, expect, it } from 'vitest'
import { rect } from './geometry'
import { planRoute, PRIORITY_WEIGHT, type PlanInput } from './planner'
import type { Venue } from './venue'
import { createVenueModel } from './venueModel'

// 横一列に A-01, A-02, A-03 が並ぶ会場。始点は左下、終点は右下。
const venue: Venue = {
  name: 'test',
  source: 'test',
  bounds: { x: 0, y: 0, width: 60, height: 20 },
  metersPerUnit: 1,
  start: { x: 1, y: 19, label: 'start' },
  end: { x: 59, y: 19, label: 'end' },
  labels: [],
  walls: [],
  obstacles: [],
  booths: [
    { id: 'A-01', name: 'a', group: 'A', polygon: rect(10, 4, 4, 4) },
    { id: 'A-02', name: 'b', group: 'A', polygon: rect(28, 4, 4, 4) },
    { id: 'A-03', name: 'c', group: 'A', polygon: rect(46, 4, 4, 4) },
  ],
}
const model = createVenueModel(venue, { cellSize: 1, maxSlit: 0 })

const input = (overrides: Partial<PlanInput> = {}): PlanInput => ({
  selections: [
    { id: 'A-03', priority: 'normal', dwellMinutes: 3 },
    { id: 'A-01', priority: 'normal', dwellMinutes: 3 },
    { id: 'A-02', priority: 'normal', dwellMinutes: 3 },
  ],
  visited: [],
  settings: { lambda: 0, walkingSpeed: 1 },
  ...overrides,
})

describe('PRIORITY_WEIGHT', () => {
  it('最優先 5 / 優先 2 / 通常 0', () => {
    expect(PRIORITY_WEIGHT).toEqual({ top: 5, high: 2, normal: 0 })
  })
})

describe('planRoute', () => {
  it('距離最小なら左から順に回る', () => {
    const plan = planRoute(model, input())
    expect(plan.from).toBe('start')
    expect(plan.stops.map((s) => s.id)).toEqual(['A-01', 'A-02', 'A-03'])
  })

  it('到着予定は移動時間 (距離 × m/単位 ÷ 歩行速度) と滞在の累積', () => {
    const plan = planRoute(model, input({ settings: { lambda: 0, walkingSpeed: 2 } }))
    const [first, second] = plan.stops
    expect(first!.arrivalSeconds).toBeGreaterThan(0)
    // A-01 → A-02 の立ち寄り点間の距離は 13 単位 (x=14.5 → 27.5、= 13 m)、2 m/s で 6.5 秒
    expect(second!.arrivalSeconds - first!.arrivalSeconds).toBeCloseTo(180 + 6.5)
    expect(plan.totalSeconds).toBeGreaterThan(plan.stops.at(-1)!.arrivalSeconds + 180)
    expect(plan.totalMeters).toBeGreaterThan(0)
  })

  it('最優先を大きな λ で指定すると先に回る', () => {
    const plan = planRoute(
      model,
      input({
        selections: [
          { id: 'A-01', priority: 'normal', dwellMinutes: 3 },
          { id: 'A-03', priority: 'top', dwellMinutes: 3 },
        ],
        settings: { lambda: 10, walkingSpeed: 1 },
      }),
    )
    expect(plan.stops.map((s) => s.id)).toEqual(['A-03', 'A-01'])
  })

  it('訪問済みのブースは除き、最後に訪問したブースから再計算する', () => {
    const plan = planRoute(model, input({ visited: ['A-01', 'A-03'] }))
    expect(plan.from).toBe('A-03')
    expect(plan.stops.map((s) => s.id)).toEqual(['A-02'])
  })

  it('選択が空なら始点から終点へ直行する', () => {
    const plan = planRoute(model, input({ selections: [] }))
    expect(plan.stops).toEqual([])
    expect(plan.totalMeters).toBeGreaterThan(50)
  })

  it('存在しないブース ID はエラー', () => {
    expect(() => planRoute(model, input({ selections: [{ id: 'Z-01', priority: 'normal', dwellMinutes: 1 }] }))).toThrow(
      /unknown node: Z-01/,
    )
  })

  it('歩行速度が 0 以下ならエラー', () => {
    expect(() => planRoute(model, input({ settings: { lambda: 0, walkingSpeed: 0 } }))).toThrow(/walkingSpeed/)
  })
})
