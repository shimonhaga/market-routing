import type { Point } from './geometry'
import { evaluate, solveRoute, type RouteProblem } from './solver'
import { distanceRow, legPath, type NodeKey, type VenueModel } from './venueModel'

export type Priority = 'top' | 'high' | 'normal'

/** 優先度 → 目的関数の重み (ADR 0002) */
export const PRIORITY_WEIGHT: Readonly<Record<Priority, number>> = { top: 5, high: 2, normal: 0 }

export type Selection = { readonly id: string; readonly priority: Priority; readonly dwellMinutes: number }

export type PlanSettings = {
  /** 優先度重視の度合い (ADR 0002 の λ) */
  readonly lambda: number
  /** 歩行速度 [m/s] */
  readonly walkingSpeed: number
}

export type PlanInput = {
  readonly selections: readonly Selection[]
  /** 訪問済みのブース ID (訪問した順) */
  readonly visited: readonly string[]
  readonly settings: PlanSettings
}

export type PlannedStop = {
  readonly id: string
  /** 出発地点を出てからの到着予定 [秒] */
  readonly arrivalSeconds: number
  readonly dwellSeconds: number
  /** 直前の地点からの歩行距離 [m] */
  readonly legMeters: number
}

export type Plan = {
  /** 出発地点: 'start' または最後に訪問したブース ID */
  readonly from: NodeKey
  readonly stops: readonly PlannedStop[]
  readonly totalSeconds: number
  readonly totalMeters: number
  /** from → 各立ち寄り先 → 'end' */
  readonly sequence: readonly NodeKey[]
}

const distance = (model: VenueModel, a: NodeKey, b: NodeKey): number => {
  const d = distanceRow(model, a).get(b)
  if (d === undefined) throw new Error(`unknown node: ${b}`)
  return d
}

/** 選択内容から、訪問済みを除いた残りの最適な訪問順と到着予定を求める */
export const planRoute = (model: VenueModel, input: PlanInput, seed = 1): Plan => {
  const { walkingSpeed, lambda } = input.settings
  if (!(Number.isFinite(walkingSpeed) && walkingSpeed > 0)) {
    throw new Error(`walkingSpeed must be a positive number: ${walkingSpeed}`)
  }
  const visited = new Set(input.visited)
  const from = input.visited.at(-1) ?? 'start'
  const remaining = input.selections.filter((s) => !visited.has(s.id))
  const keys = [from, ...remaining.map((s) => s.id), 'end']

  const meters = keys.map((a) => keys.map((b) => distance(model, a, b) * model.venue.metersPerUnit))
  const problem: RouteProblem = {
    travel: meters.map((row) => row.map((m) => m / walkingSpeed)),
    dwell: remaining.map((s) => s.dwellMinutes * 60),
    weight: remaining.map((s) => PRIORITY_WEIGHT[s.priority]),
    lambda,
  }
  const order = solveRoute(problem, { seed })
  const { arrivals, totalTime } = evaluate(problem, order)

  const matrixIndex = [0, ...order.map((i) => i + 1), keys.length - 1]
  const legMeters = matrixIndex.slice(1).map((to, k) => meters[matrixIndex[k]!]![to]!)
  return {
    from,
    stops: order.map((i, k) => ({
      id: remaining[i]!.id,
      arrivalSeconds: arrivals[i]!,
      dwellSeconds: problem.dwell[i]!,
      legMeters: legMeters[k]!,
    })),
    totalSeconds: totalTime,
    totalMeters: legMeters.reduce((s, m) => s + m, 0),
    sequence: matrixIndex.map((i) => keys[i]!),
  }
}

/** 計画の各区間の歩行経路 (地図描画用) */
export const routeLegs = (model: VenueModel, sequence: readonly NodeKey[]): Point[][] =>
  sequence.slice(1).map((to, k) => legPath(model, sequence[k]!, to))
