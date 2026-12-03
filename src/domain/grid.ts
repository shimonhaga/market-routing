import { boundingBox, gapFillers, pointInPolygon, type Point, type Polygon } from './geometry'
import type { Venue } from './venue'

export type GridOptions = {
  /** セル 1 辺の長さ (会場座標の単位) */
  readonly cellSize: number
  /** これ以下の幅の、図形同士の隙間は通行不可として埋める */
  readonly maxSlit: number
}

export type Grid = {
  readonly cols: number
  readonly rows: number
  readonly cellSize: number
  readonly originX: number
  readonly originY: number
  /** 1 = 通行不可 */
  readonly blocked: Uint8Array
  /** セルが属するブースの index (venue.booths の添字)。ブース外は -1 */
  readonly owner: Int32Array
  /** 1 = 始点から到達可能な通行可能セル */
  readonly reachable: Uint8Array
  /** ブース index → そのブースに属するセル */
  readonly boothCells: readonly (readonly number[])[]
}

export const cellAt = (g: Pick<Grid, 'cols' | 'rows' | 'cellSize' | 'originX' | 'originY'>, p: Point): number => {
  const col = Math.min(g.cols - 1, Math.max(0, Math.floor((p.x - g.originX) / g.cellSize)))
  const row = Math.min(g.rows - 1, Math.max(0, Math.floor((p.y - g.originY) / g.cellSize)))
  return row * g.cols + col
}

export const cellCenter = (g: Pick<Grid, 'cols' | 'cellSize' | 'originX' | 'originY'>, cell: number): Point => ({
  x: g.originX + ((cell % g.cols) + 0.5) * g.cellSize,
  y: g.originY + (Math.floor(cell / g.cols) + 0.5) * g.cellSize,
})

type Neighbor = { readonly cell: number; readonly cost: number }
const DIAGONAL = Math.SQRT2

/**
 * 8 近傍の移動先 (コストはセル数単位)。斜め移動は、角をすり抜けないよう
 * 両側の直交セルが通行可能なときのみ許す。
 */
export const neighbors = (g: Pick<Grid, 'cols' | 'rows' | 'blocked'>, cell: number): Neighbor[] => {
  const col = cell % g.cols
  const row = Math.floor(cell / g.cols)
  const free = (c: number, r: number) => c >= 0 && r >= 0 && c < g.cols && r < g.rows && g.blocked[r * g.cols + c] === 0
  const result: Neighbor[] = []
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (free(col + dc, row + dr)) result.push({ cell: (row + dr) * g.cols + col + dc, cost: 1 })
  }
  for (const [dc, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    if (free(col + dc, row + dr) && free(col + dc, row) && free(col, row + dr)) {
      result.push({ cell: (row + dr) * g.cols + col + dc, cost: DIAGONAL })
    }
  }
  return result
}

type GridShape = Pick<Grid, 'cols' | 'rows' | 'cellSize' | 'originX' | 'originY'>

const forEachCellInPolygon = (g: GridShape, poly: Polygon, fn: (cell: number) => void): void => {
  const b = boundingBox(poly)
  const c0 = Math.max(0, Math.floor((b.minX - g.originX) / g.cellSize))
  const c1 = Math.min(g.cols - 1, Math.floor((b.maxX - g.originX) / g.cellSize))
  const r0 = Math.max(0, Math.floor((b.minY - g.originY) / g.cellSize))
  const r1 = Math.min(g.rows - 1, Math.floor((b.maxY - g.originY) / g.cellSize))
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cell = r * g.cols + c
      if (pointInPolygon(cellCenter(g, cell), poly)) fn(cell)
    }
  }
}

const forEachCellOnPolyline = (g: GridShape, line: Polygon, fn: (cell: number) => void): void => {
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!
    const b = line[i + 1]!
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (g.cellSize / 4)))
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      fn(cellAt(g, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }))
    }
  }
}

const floodFill = (g: Pick<Grid, 'cols' | 'rows' | 'blocked'>, start: number): Uint8Array => {
  const seen = new Uint8Array(g.cols * g.rows)
  const queue = [start]
  seen[start] = 1
  for (let head = 0; head < queue.length; head++) {
    for (const n of neighbors(g, queue[head]!)) {
      if (seen[n.cell] === 0) {
        seen[n.cell] = 1
        queue.push(n.cell)
      }
    }
  }
  return seen
}

/** 会場をグリッドに変換する。始点が通行不可なら例外。 */
export const buildGrid = (venue: Venue, options: GridOptions): Grid => {
  const { cellSize, maxSlit } = options
  const shape: GridShape = {
    cols: Math.ceil(venue.bounds.width / cellSize),
    rows: Math.ceil(venue.bounds.height / cellSize),
    cellSize,
    originX: venue.bounds.x,
    originY: venue.bounds.y,
  }
  const size = shape.cols * shape.rows
  const blocked = new Uint8Array(size)
  const owner = new Int32Array(size).fill(-1)
  const boothCells: number[][] = venue.booths.map(() => [])

  venue.booths.forEach((booth, index) =>
    forEachCellInPolygon(shape, booth.polygon, (cell) => {
      blocked[cell] = 1
      owner[cell] = index
      boothCells[index]!.push(cell)
    }),
  )
  const solids = [...venue.booths.map((b) => b.polygon), ...venue.obstacles.map((o) => o.polygon)]
  for (const poly of [...venue.obstacles.map((o) => o.polygon), ...gapFillers(solids, maxSlit, venue.walls)]) {
    forEachCellInPolygon(shape, poly, (cell) => {
      blocked[cell] = 1
    })
  }
  for (const wall of venue.walls) {
    forEachCellOnPolyline(shape, wall, (cell) => {
      blocked[cell] = 1
    })
  }

  const startCell = cellAt(shape, venue.start)
  if (blocked[startCell] === 1) {
    throw new Error(`start point (${venue.start.label}) is on a blocked cell`)
  }
  const reachable = floodFill({ ...shape, blocked }, startCell)
  return { ...shape, blocked, owner, reachable, boothCells }
}

/** ブースに 4 近傍で隣接し、始点から到達可能なセル (= そのブースへの立ち寄り点) */
export const accessCells = (g: Grid, boothIndex: number): number[] => {
  const result = new Set<number>()
  for (const cell of g.boothCells[boothIndex] ?? []) {
    const col = cell % g.cols
    const row = Math.floor(cell / g.cols)
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const c = col + dc
      const r = row + dr
      if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) continue
      const n = r * g.cols + c
      if (g.reachable[n] === 1) result.add(n)
    }
  }
  return [...result]
}
