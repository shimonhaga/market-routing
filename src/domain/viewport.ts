import type { Point } from './geometry'

export type ViewBox = { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** 最大拡大率 */
export const MAX_ZOOM = 8

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** 表示範囲を会場全体の内側に収める (全体より大きければ全体にする) */
export const clampViewBox = (v: ViewBox, bounds: ViewBox): ViewBox => {
  if (v.width >= bounds.width || v.height >= bounds.height) return bounds
  return {
    x: clamp(v.x, bounds.x, bounds.x + bounds.width - v.width),
    y: clamp(v.y, bounds.y, bounds.y + bounds.height - v.height),
    width: v.width,
    height: v.height,
  }
}

/** 点 p (会場座標) を画面上で固定したまま factor 倍に拡大する */
export const zoomAt = (v: ViewBox, p: Point, factor: number, bounds: ViewBox): ViewBox => {
  const width = clamp(v.width / factor, bounds.width / MAX_ZOOM, bounds.width)
  const r = width / v.width
  return clampViewBox(
    { x: p.x - (p.x - v.x) * r, y: p.y - (p.y - v.y) * r, width, height: v.height * r },
    bounds,
  )
}

/** 表示範囲を delta (会場座標) だけ動かす */
export const panBy = (v: ViewBox, delta: Point, bounds: ViewBox): ViewBox =>
  clampViewBox({ ...v, x: v.x + delta.x, y: v.y + delta.y }, bounds)
