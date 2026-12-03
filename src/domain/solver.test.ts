import { describe, expect, it } from 'vitest'
import { createRng } from './rng'
import { evaluate, solveExact, solveHeuristic, solveRoute, type RouteProblem } from './solver'

/** n 個の立ち寄り先をランダムな平面上の点として作る (index 0 = 始点, n+1 = 終点) */
const randomProblem = (n: number, seed: number, lambda: number): RouteProblem => {
  const rng = createRng(seed)
  const pts = Array.from({ length: n + 2 }, () => ({ x: rng() * 300, y: rng() * 200 }))
  const travel = pts.map((a) => pts.map((b) => Math.hypot(a.x - b.x, a.y - b.y)))
  return {
    travel,
    dwell: Array.from({ length: n }, () => Math.round(rng() * 4) * 60),
    weight: Array.from({ length: n }, () => [0, 0, 2, 5][Math.floor(rng() * 4)]!),
    lambda,
  }
}

const permutations = (items: number[]): number[][] =>
  items.length <= 1
    ? [items]
    : items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((p) => [x, ...p]))

const bruteForce = (p: RouteProblem): number =>
  Math.min(...permutations(p.dwell.map((_, i) => i)).map((o) => evaluate(p, o).objective))

describe('evaluate', () => {
  // 始点 0, 立ち寄り 1・2, 終点 3 が一直線上 (距離 10 ずつ)
  const line: RouteProblem = {
    travel: [
      [0, 10, 20, 30],
      [10, 0, 10, 20],
      [20, 10, 0, 10],
      [30, 20, 10, 0],
    ],
    dwell: [60, 120],
    weight: [5, 0],
    lambda: 0,
  }

  it('到着時刻は、それまでの移動と滞在の合計 (そのブースの滞在は含まない)', () => {
    const r = evaluate(line, [0, 1])
    expect(r.arrivals).toEqual([10, 80])
    expect(r.totalTime).toBe(10 + 60 + 10 + 120 + 10)
    expect(r.objective).toBe(r.totalTime)
  })

  it('優先度項は Σw·t / Σw に λ を掛けたもの', () => {
    const r = evaluate({ ...line, lambda: 2 }, [1, 0])
    // 立ち寄り 1 (重み 0) → 立ち寄り 0 (重み 5): 0 への到着 = 20 + 120 + 10 = 150
    expect(r.arrivals).toEqual([150, 20])
    expect(r.objective).toBeCloseTo(r.totalTime + 2 * ((5 * 150) / 5))
  })

  it('重みがすべて 0 なら優先度項は 0', () => {
    const r = evaluate({ ...line, weight: [0, 0], lambda: 10 }, [0, 1])
    expect(r.objective).toBe(r.totalTime)
  })

  it('順序が立ち寄り先の順列でなければエラー', () => {
    expect(() => evaluate(line, [0, 0])).toThrow(/permutation/)
    expect(() => evaluate(line, [0])).toThrow(/permutation/)
  })
})

describe('solveExact', () => {
  it.each([
    [1, 0],
    [3, 0],
    [5, 0.5],
    [6, 2],
    [7, 5],
  ])('n=%i, λ=%f で総当たりと同じ目的関数値', (n, lambda) => {
    for (const seed of [1, 2, 3]) {
      const p = randomProblem(n, seed * 100 + n, lambda)
      expect(evaluate(p, solveExact(p)).objective).toBeCloseTo(bruteForce(p), 6)
    }
  })

  it('立ち寄り先が 0 件なら空の順序', () => {
    expect(solveExact({ travel: [[0, 5], [5, 0]], dwell: [], weight: [], lambda: 1 })).toEqual([])
  })
})

describe('solveHeuristic', () => {
  it.each([8, 10, 12])('n=%i で厳密解との差が 1 パーセント以内', (n) => {
    for (const seed of [11, 12, 13, 14]) {
      for (const lambda of [0, 1, 5]) {
        const p = randomProblem(n, seed * 31 + n, lambda)
        const exact = evaluate(p, solveExact(p)).objective
        const heuristic = evaluate(p, solveHeuristic(p, { seed })).objective
        expect(heuristic).toBeLessThanOrEqual(exact * 1.01)
      }
    }
  })

  it('同じシードなら同じ結果 (再現可能)', () => {
    const p = randomProblem(30, 7, 1)
    expect(solveHeuristic(p, { seed: 42 })).toEqual(solveHeuristic(p, { seed: 42 }))
  })

  it('n=60 でも 2 秒以内に解を返す', () => {
    const p = randomProblem(60, 99, 1)
    const t0 = performance.now()
    const order = solveHeuristic(p, { seed: 1 })
    expect(performance.now() - t0).toBeLessThan(2000)
    expect([...order].sort((a, b) => a - b)).toEqual(p.dwell.map((_, i) => i))
  })
})

describe('solveRoute', () => {
  it('λ を大きくすると最優先の立ち寄り先が先頭に来る', () => {
    // 始点の近くに通常 (0)、遠くに最優先 (1)、終点は最優先の先
    const p: RouteProblem = {
      travel: [
        [0, 10, 100, 110],
        [10, 0, 95, 105],
        [100, 95, 0, 10],
        [110, 105, 10, 0],
      ],
      dwell: [180, 180],
      weight: [0, 5],
      lambda: 0,
    }
    expect(solveRoute(p)).toEqual([0, 1])
    expect(solveRoute({ ...p, lambda: 10 })).toEqual([1, 0])
  })

  it('不正な入力 (負・非有限の値、サイズ不一致) はエラー', () => {
    const ok: RouteProblem = { travel: [[0, 1, 1], [1, 0, 1], [1, 1, 0]], dwell: [60], weight: [0], lambda: 0 }
    expect(() => solveRoute({ ...ok, lambda: -1 })).toThrow(/lambda/)
    expect(() => solveRoute({ ...ok, dwell: [NaN] })).toThrow(/dwell/)
    expect(() => solveRoute({ ...ok, weight: [0, 1] })).toThrow(/weight/)
    expect(() => solveRoute({ ...ok, travel: [[0, 1], [1, 0]] })).toThrow(/travel/)
  })
})
