import type { Point } from './geometry'
import { accessCells, buildGrid, cellAt, cellCenter, type Grid, type GridOptions } from './grid'
import { distanceField, tracePath } from './pathfinding'
import type { Venue } from './venue'

/**
 * 文具女子博2026 の会場MAP に合わせたグリッド設定。
 * - 固まり (島) の中の幅 10 以下の隙間は通れない。通路は 11.3 以上 (ADR 0005, 0008)
 */
export const GRID_OPTIONS: GridOptions = { cellSize: 2, maxSlit: 10 }

/** ルート上の地点: 'start' | 'end' | ブース ID */
export type NodeKey = string

export type VenueModel = {
  readonly venue: Venue
  readonly grid: Grid
  readonly nodeKeys: readonly NodeKey[]
  /** ノード → 立ち寄りセル */
  readonly sources: ReadonlyMap<NodeKey, readonly number[]>
  /** distanceRow のメモ (距離場の計算は 1 ノードあたり数十 ms かかるため) */
  readonly rowCache: Map<NodeKey, ReadonlyMap<NodeKey, number>>
}

export const createVenueModel = (venue: Venue, options: GridOptions = GRID_OPTIONS): VenueModel => {
  const grid = buildGrid(venue, options)
  const sources = new Map<NodeKey, readonly number[]>([
    ['start', [cellAt(grid, venue.start)]],
    ['end', [cellAt(grid, venue.end)]],
  ])
  venue.booths.forEach((b, i) => sources.set(b.id, accessCells(grid, i)))
  for (const [key, cells] of sources) {
    if (cells.length === 0 || cells.some((c) => grid.reachable[c] !== 1)) {
      throw new Error(`node ${key} is not reachable from the start point`)
    }
  }
  return { venue, grid, nodeKeys: [...sources.keys()], sources, rowCache: new Map() }
}

const sourcesOf = (model: VenueModel, key: NodeKey): readonly number[] => {
  const cells = model.sources.get(key)
  if (!cells) throw new Error(`unknown node: ${key}`)
  return cells
}

/** key から全ノードへの歩行距離 (会場座標の単位) */
export const distanceRow = (model: VenueModel, key: NodeKey): ReadonlyMap<NodeKey, number> => {
  const cached = model.rowCache.get(key)
  if (cached) return cached
  const field = distanceField(model.grid, sourcesOf(model, key))
  const row = new Map<NodeKey, number>()
  for (const [other, cells] of model.sources) {
    const d = Math.min(...cells.map((c) => field.dist[c]!))
    if (!Number.isFinite(d)) throw new Error(`no walking path between ${key} and ${other}`)
    row.set(other, d)
  }
  model.rowCache.set(key, row)
  return row
}

/** 折れ線から、進行方向が変わらない中間点を取り除く */
const simplify = (points: readonly Point[]): Point[] =>
  points.filter((p, i) => {
    const a = points[i - 1]
    const b = points[i + 1]
    if (!a || !b) return true
    return Math.sign(p.x - a.x) !== Math.sign(b.x - p.x) || Math.sign(p.y - a.y) !== Math.sign(b.y - p.y)
  })

/** from から to の立ち寄り点までの歩行経路 (セル中心を結ぶ折れ線) */
export const legPath = (model: VenueModel, from: NodeKey, to: NodeKey): Point[] => {
  const field = distanceField(model.grid, sourcesOf(model, from), sourcesOf(model, to))
  const target = sourcesOf(model, to).reduce((best, c) => (field.dist[c]! < field.dist[best]! ? c : best))
  return simplify(tracePath(field, target).map((c) => cellCenter(model.grid, c)))
}
