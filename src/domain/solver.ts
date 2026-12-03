import { createRng } from './rng'

/**
 * 経路問題 (ADR 0002, 0006)。
 * travel は (n+2)×(n+2) の移動時間 [秒]。index 0 = 始点、1..n = 立ち寄り先、n+1 = 終点。
 * dwell / weight は立ち寄り先 0..n-1 の滞在時間 [秒] と優先度の重み。
 */
export type RouteProblem = {
  readonly travel: readonly (readonly number[])[]
  readonly dwell: readonly number[]
  readonly weight: readonly number[]
  readonly lambda: number
}

/** 立ち寄り先 (0..n-1) の訪問順 */
export type Order = readonly number[]

export type Evaluation = {
  /** 始点出発から終点到着までの秒数 */
  readonly totalTime: number
  /** 立ち寄り先ごとの到着時刻 (立ち寄り先 index 順) */
  readonly arrivals: readonly number[]
  readonly objective: number
}

const assertPermutation = (n: number, order: Order): void => {
  const seen = new Set(order)
  if (order.length !== n || seen.size !== n || order.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) {
    throw new Error(`order must be a permutation of 0..${n - 1}: [${order.join(',')}]`)
  }
}

const totalWeight = (p: RouteProblem): number => p.weight.reduce((s, w) => s + w, 0)

/** 優先度項の係数 λ / Σw (Σw = 0 なら 0) */
const priorityFactor = (p: RouteProblem): number => {
  const w = totalWeight(p)
  return w > 0 ? p.lambda / w : 0
}

export const evaluate = (p: RouteProblem, order: Order): Evaluation => {
  const n = p.dwell.length
  assertPermutation(n, order)
  const arrivals = new Array<number>(n).fill(0)
  let time = 0
  let prev = 0
  let weighted = 0
  for (const stop of order) {
    time += p.travel[prev]![stop + 1]!
    arrivals[stop] = time
    weighted += p.weight[stop]! * time
    time += p.dwell[stop]!
    prev = stop + 1
  }
  time += p.travel[prev]![n + 1]!
  return { totalTime: time, arrivals, objective: time + priorityFactor(p) * weighted }
}

/** evaluate の目的関数値だけを、検証・配列確保なしで計算する (探索の内側で使う) */
const objectiveOf = (p: RouteProblem, order: Order, factor: number): number => {
  const n = p.dwell.length
  let time = 0
  let prev = 0
  let weighted = 0
  for (let k = 0; k < order.length; k++) {
    const stop = order[k]!
    time += p.travel[prev]![stop + 1]!
    weighted += p.weight[stop]! * time
    time += p.dwell[stop]!
    prev = stop + 1
  }
  return time + p.travel[prev]![n + 1]! + factor * weighted
}

/**
 * Held-Karp による厳密解。
 * 区間 (滞在 + 移動) の所要時間 d は「まだ到着していない立ち寄り先」全員の到着を遅らせるので、
 * その区間のコストは d × (1 + λ/W × 未到着の重み合計) となり、(訪問済み集合, 現在地) の DP で解ける。
 */
export const solveExact = (p: RouteProblem): number[] => {
  const n = p.dwell.length
  if (n === 0) return []
  const factor = priorityFactor(p)
  const W = totalWeight(p)
  const full = (1 << n) - 1
  const maskWeight = new Float64Array(1 << n)
  for (let m = 1; m <= full; m++) {
    const low = 31 - Math.clz32(m & -m)
    maskWeight[m] = maskWeight[m & (m - 1)]! + p.weight[low]!
  }
  const dp = new Float64Array((1 << n) * n).fill(Infinity)
  const parent = new Int8Array((1 << n) * n).fill(-1)
  for (let j = 0; j < n; j++) {
    dp[(1 << j) * n + j] = p.travel[0]![j + 1]! * (1 + factor * W)
  }
  for (let mask = 1; mask <= full; mask++) {
    const remaining = W - maskWeight[mask]!
    const scale = 1 + factor * remaining
    for (let j = 0; j < n; j++) {
      const cur = dp[mask * n + j]!
      if (cur === Infinity) continue
      const leave = p.dwell[j]!
      for (let k = 0; k < n; k++) {
        if (mask & (1 << k)) continue
        const next = mask | (1 << k)
        const cost = cur + (leave + p.travel[j + 1]![k + 1]!) * scale
        if (cost < dp[next * n + k]!) {
          dp[next * n + k] = cost
          parent[next * n + k] = j
        }
      }
    }
  }
  let best = Infinity
  let last = -1
  for (let j = 0; j < n; j++) {
    const cost = dp[full * n + j]! + p.dwell[j]! + p.travel[j + 1]![n + 1]!
    if (cost < best) {
      best = cost
      last = j
    }
  }
  const order: number[] = []
  for (let mask = full, j = last; j !== -1; ) {
    order.push(j)
    const pj = parent[mask * n + j]!
    mask &= ~(1 << j)
    j = pj
  }
  return order.reverse()
}

/** 最近傍法。候補を絞る順序 (groups) ごとに、残りのうち最も近い立ち寄り先へ進む */
const nearestNeighbor = (p: RouteProblem, groups: readonly (readonly number[])[]): number[] => {
  const order: number[] = []
  let prev = 0
  for (const group of groups) {
    const left = new Set(group)
    while (left.size > 0) {
      let best = -1
      for (const s of left) {
        if (best === -1 || p.travel[prev]![s + 1]! < p.travel[prev]![best + 1]!) best = s
      }
      order.push(best)
      left.delete(best)
      prev = best + 1
    }
  }
  return order
}

const reverseSegment = (order: number[], i: number, j: number): void => {
  for (let a = i, b = j; a < b; a++, b--) [order[a], order[b]] = [order[b]!, order[a]!]
}

/** 区間 [i, i+len) を取り出して、残りの位置 to に挿入する */
const relocate = (order: readonly number[], i: number, len: number, to: number, reversed: boolean): number[] => {
  const seg = order.slice(i, i + len)
  if (reversed) seg.reverse()
  const rest = [...order.slice(0, i), ...order.slice(i + len)]
  return [...rest.slice(0, to), ...seg, ...rest.slice(to)]
}

/** 2-opt と Or-opt (長さ 1〜3、反転あり) による局所探索。改善がなくなるまで繰り返す */
const localSearch = (p: RouteProblem, start: readonly number[], factor: number): number[] => {
  let order = [...start]
  let best = objectiveOf(p, order, factor)
  const n = order.length
  let improved = true
  while (improved) {
    improved = false
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        reverseSegment(order, i, j)
        const c = objectiveOf(p, order, factor)
        if (c < best - 1e-9) {
          best = c
          improved = true
        } else {
          reverseSegment(order, i, j)
        }
      }
    }
    for (let len = 1; len <= Math.min(3, n - 1); len++) {
      for (let i = 0; i + len <= n; i++) {
        for (let to = 0; to <= n - len; to++) {
          if (to === i) continue
          for (const reversed of len > 1 ? [false, true] : [false]) {
            const cand = relocate(order, i, len, to, reversed)
            const c = objectiveOf(p, cand, factor)
            if (c < best - 1e-9) {
              best = c
              order = cand
              improved = true
            }
          }
        }
      }
    }
  }
  return order
}

export type HeuristicOptions = {
  readonly seed: number
  /** 焼きなましの反復回数 (既定: 立ち寄り先数 × 3000) */
  readonly iterations?: number
  /** 焼きなましのやり直し回数 */
  readonly restarts?: number
}

/** 焼きなまし (2-opt / 移動 / 交換の近傍) + 局所探索 */
const anneal = (p: RouteProblem, start: readonly number[], factor: number, rng: () => number, iterations: number): number[] => {
  const n = start.length
  let cur = [...start]
  let curCost = objectiveOf(p, cur, factor)
  let best = [...cur]
  let bestCost = curCost
  const t0 = curCost * 0.02
  const t1 = curCost * 1e-5
  for (let it = 0; it < iterations; it++) {
    const temp = t0 * Math.pow(t1 / t0, it / iterations)
    const i = Math.floor(rng() * n)
    const j = Math.floor(rng() * n)
    if (i === j) continue
    const move = rng()
    let cand: number[]
    if (move < 0.4) {
      cand = [...cur]
      reverseSegment(cand, Math.min(i, j), Math.max(i, j))
    } else if (move < 0.8) {
      cand = relocate(cur, i, 1, j > i ? j - 1 : j, false)
    } else {
      cand = [...cur]
      ;[cand[i], cand[j]] = [cand[j]!, cand[i]!]
    }
    const c = objectiveOf(p, cand, factor)
    if (c < curCost || rng() < Math.exp((curCost - c) / temp)) {
      cur = cand
      curCost = c
      if (c < bestCost) {
        best = [...cand]
        bestCost = c
      }
    }
  }
  return best
}

export const solveHeuristic = (p: RouteProblem, options: HeuristicOptions): number[] => {
  const n = p.dwell.length
  if (n <= 1) return p.dwell.map((_, i) => i)
  const factor = priorityFactor(p)
  const rng = createRng(options.seed)
  const iterations = options.iterations ?? n * 3000
  const restarts = options.restarts ?? 2

  const all = p.dwell.map((_, i) => i)
  const byPriority = [...new Set(p.weight)].sort((a, b) => b - a).map((w) => all.filter((i) => p.weight[i] === w))
  const seeds = [nearestNeighbor(p, [all]), nearestNeighbor(p, byPriority)].map((o) => localSearch(p, o, factor))

  let best = seeds.reduce((a, b) => (objectiveOf(p, a, factor) <= objectiveOf(p, b, factor) ? a : b))
  for (let r = 0; r < restarts; r++) {
    const cand = localSearch(p, anneal(p, best, factor, rng, iterations), factor)
    if (objectiveOf(p, cand, factor) < objectiveOf(p, best, factor) - 1e-9) best = cand
  }
  return best
}

const validate = (p: RouteProblem): void => {
  const n = p.dwell.length
  const finiteNonNegative = (v: number) => Number.isFinite(v) && v >= 0
  if (!finiteNonNegative(p.lambda)) throw new Error(`lambda must be a finite non-negative number: ${p.lambda}`)
  if (!p.dwell.every(finiteNonNegative)) throw new Error('dwell times must be finite non-negative numbers')
  if (p.weight.length !== n || !p.weight.every(finiteNonNegative)) {
    throw new Error(`weight must have ${n} finite non-negative numbers`)
  }
  if (p.travel.length !== n + 2 || p.travel.some((row) => row.length !== n + 2 || !row.every(finiteNonNegative))) {
    throw new Error(`travel must be a ${n + 2}x${n + 2} matrix of finite non-negative numbers`)
  }
}

/** 厳密解で解ける件数の上限 (Held-Karp: 2^n × n^2) */
export const EXACT_LIMIT = 12

/** 入力を検証し、件数に応じて厳密解法かヒューリスティックで解く */
export const solveRoute = (p: RouteProblem, options: HeuristicOptions = { seed: 1 }): number[] => {
  validate(p)
  return p.dwell.length <= EXACT_LIMIT ? solveExact(p) : solveHeuristic(p, options)
}
