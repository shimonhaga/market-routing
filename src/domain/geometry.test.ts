import { describe, expect, it } from 'vitest'
import { boundingBox, gapFillers, pointInPolygon, rect } from './geometry'

describe('pointInPolygon', () => {
  const square = rect(0, 0, 10, 10)

  it('内側の点は true', () => {
    expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true)
  })

  it('外側の点は false', () => {
    expect(pointInPolygon({ x: 11, y: 5 }, square)).toBe(false)
    expect(pointInPolygon({ x: 5, y: -1 }, square)).toBe(false)
  })

  it('L 字型の凹部は外側', () => {
    const lShape = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 4 },
      { x: 4, y: 4 },
      { x: 4, y: 10 },
      { x: 0, y: 10 },
    ]
    expect(pointInPolygon({ x: 2, y: 8 }, lShape)).toBe(true)
    expect(pointInPolygon({ x: 8, y: 8 }, lShape)).toBe(false)
  })
})

describe('boundingBox', () => {
  it('頂点の最小・最大を返す', () => {
    expect(boundingBox(rect(1, 2, 3, 4))).toEqual({ minX: 1, minY: 2, maxX: 4, maxY: 6 })
  })
})

describe('gapFillers', () => {
  it('左右に向かい合う狭い隙間を、重なる範囲で埋める', () => {
    const a = rect(0, 0, 10, 10)
    const b = rect(12, 4, 10, 10)
    const fillers = gapFillers([a, b], 5)
    expect(fillers).toHaveLength(1)
    expect(boundingBox(fillers[0]!)).toEqual({ minX: 10, minY: 4, maxX: 12, maxY: 10 })
  })

  it('上下に向かい合う狭い隙間を埋める', () => {
    const a = rect(0, 0, 10, 10)
    const b = rect(2, 13, 10, 10)
    const fillers = gapFillers([a, b], 5)
    expect(fillers).toHaveLength(1)
    expect(boundingBox(fillers[0]!)).toEqual({ minX: 2, minY: 10, maxX: 10, maxY: 13 })
  })

  it('閾値より広い隙間 (通路) は埋めない', () => {
    expect(gapFillers([rect(0, 0, 10, 10), rect(16, 0, 10, 10)], 5)).toEqual([])
  })

  it('向かい合っていない (斜めの位置関係の) 図形は埋めない', () => {
    expect(gapFillers([rect(0, 0, 10, 10), rect(12, 12, 10, 10)], 5)).toEqual([])
  })

  // L 字型: x 0-30, y 0-30 から右上 (x 10-30, y 0-20) を欠いた形
  const lShape = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 20 },
    { x: 30, y: 20 },
    { x: 30, y: 30 },
    { x: 0, y: 30 },
  ]

  it('L 字型の切り欠きに置いた図形との隙間を、辺ごとに埋める', () => {
    // 切り欠きの中の矩形 (左に 2、下に 3 の隙間)
    const inner = rect(12, 0, 18, 17)
    const boxes = gapFillers([lShape, inner], 5).map(boundingBox)
    expect(boxes).toContainEqual({ minX: 10, minY: 0, maxX: 12, maxY: 17 })
    expect(boxes).toContainEqual({ minX: 12, minY: 17, maxX: 30, maxY: 20 })
    expect(boxes).toHaveLength(2)
  })

  it('bbox が重なっていても、向かい合う辺の隙間は埋める', () => {
    // L 字の縦の腕 (x 0-10) の右に、bbox の内側に入り込む矩形
    const boxes = gapFillers([lShape, rect(13, 5, 17, 8)], 5).map(boundingBox)
    expect(boxes).toEqual([{ minX: 10, minY: 5, maxX: 13, maxY: 13 }])
  })

  it('壁 (両面の線分) と図形の狭い隙間も埋める', () => {
    const wall = [{ x: 0, y: 40 }, { x: 50, y: 40 }]
    const boxes = gapFillers([rect(5, 20, 10, 14)], 8, [wall]).map(boundingBox)
    expect(boxes).toEqual([{ minX: 5, minY: 34, maxX: 15, maxY: 40 }])
  })

  it('接している・重なっている図形は埋めない', () => {
    expect(gapFillers([rect(0, 0, 10, 10), rect(10, 0, 10, 10)], 5)).toEqual([])
    expect(gapFillers([rect(0, 0, 10, 10), rect(5, 5, 10, 10)], 5)).toEqual([])
  })
})
