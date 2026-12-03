export type Point = { readonly x: number; readonly y: number }
export type Polygon = readonly Point[]
export type BBox = { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number }

export const rect = (x: number, y: number, width: number, height: number): Polygon => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
]

const bboxToPolygon = (b: BBox): Polygon => rect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY)

/** 偶奇規則による点の多角形内判定 */
export const pointInPolygon = (p: Point, poly: Polygon): boolean => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.y > p.y !== b.y > p.y) {
      const xCross = a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)
      if (p.x < xCross) inside = !inside
    }
  }
  return inside
}

export const boundingBox = (poly: Polygon): BBox => ({
  minX: Math.min(...poly.map((p) => p.x)),
  minY: Math.min(...poly.map((p) => p.y)),
  maxX: Math.max(...poly.map((p) => p.x)),
  maxY: Math.max(...poly.map((p) => p.y)),
})

/**
 * 軸に平行な辺。pos は辺の位置 (縦の辺なら x、横の辺なら y)、[lo, hi] は辺の範囲。
 * normal は外向き法線の向き (+1 / -1)。壁の線分は両面が外側なので 0。
 */
type Edge = { readonly vertical: boolean; readonly pos: number; readonly lo: number; readonly hi: number; readonly normal: -1 | 0 | 1 }

const AXIS_TOLERANCE = 0.05
const PROBE = 0.01

const axisEdge = (a: Point, b: Point): Omit<Edge, 'normal'> | null => {
  if (Math.abs(a.x - b.x) < AXIS_TOLERANCE && Math.abs(a.y - b.y) >= AXIS_TOLERANCE) {
    return { vertical: true, pos: (a.x + b.x) / 2, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) }
  }
  if (Math.abs(a.y - b.y) < AXIS_TOLERANCE && Math.abs(a.x - b.x) >= AXIS_TOLERANCE) {
    return { vertical: false, pos: (a.y + b.y) / 2, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x) }
  }
  return null // 斜めの辺は対象外
}

/** 多角形の軸平行な辺と、その外向き法線 */
const polygonEdges = (poly: Polygon): Edge[] =>
  poly.flatMap((a, i) => {
    const e = axisEdge(a, poly[(i + 1) % poly.length]!)
    if (!e) return []
    const mid = (e.lo + e.hi) / 2
    const probe = e.vertical ? { x: e.pos + PROBE, y: mid } : { x: mid, y: e.pos + PROBE }
    // 正の側が内側なら外向き法線は負
    return [{ ...e, normal: pointInPolygon(probe, poly) ? -1 : 1 } as const]
  })

const wallEdges = (line: Polygon): Edge[] =>
  line.slice(1).flatMap((b, i) => {
    const e = axisEdge(line[i]!, b)
    return e ? [{ ...e, normal: 0 } as const] : []
  })

/** 向かい合う 2 辺の間を埋める矩形 (隙間が (0, maxGap] で、範囲が重なるときのみ) */
const fillerBetween = (p: Edge, q: Edge, maxGap: number): BBox | null => {
  if (p.vertical !== q.vertical || (p.normal === 0 && q.normal === 0)) return null
  const [near, far] = p.pos <= q.pos ? [p, q] : [q, p]
  const gap = far.pos - near.pos
  const lo = Math.max(near.lo, far.lo)
  const hi = Math.min(near.hi, far.hi)
  // near は正の向き、far は負の向きに面している必要がある
  if (near.normal === -1 || far.normal === 1 || gap <= 0 || gap > maxGap || hi - lo <= AXIS_TOLERANCE) return null
  return near.vertical
    ? { minX: near.pos, maxX: far.pos, minY: lo, maxY: hi }
    : { minX: lo, maxX: hi, minY: near.pos, maxY: far.pos }
}

/**
 * 図形同士・図形と壁の狭い隙間 (地図上の描画上の隙間で、人は通れないもの) を埋める矩形を返す。
 * 判定は軸に平行な辺の単位で行い、外向きに向かい合う辺の距離が maxGap 以下なら、その間を埋める。
 * (bbox で判定すると、L 字型の図形の切り欠きにある隙間を見落とすため)
 */
export const gapFillers = (polygons: readonly Polygon[], maxGap: number, walls: readonly Polygon[] = []): Polygon[] => {
  const edges = [...polygons.flatMap(polygonEdges), ...walls.flatMap(wallEdges)]
  const fillers: Polygon[] = []
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const f = fillerBetween(edges[i]!, edges[j]!, maxGap)
      if (f) fillers.push(bboxToPolygon(f))
    }
  }
  return fillers
}
