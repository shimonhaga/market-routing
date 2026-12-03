import { describe, expect, it } from 'vitest'
import rawVenue from '../data/venue.json'
import { boundingBox, gapFillers, type BBox } from './geometry'
import { accessCells, buildGrid, cellAt } from './grid'
import { distanceField } from './pathfinding'
import { parseVenue } from './venue'
import { createVenueModel, distanceRow, GRID_OPTIONS } from './venueModel'

const venue = parseVenue(rawVenue)
const grid = buildGrid(venue, GRID_OPTIONS)

const unionBox = (ids: readonly string[]): BBox => {
  const boxes = venue.booths.filter((b) => ids.includes(b.id)).map((b) => boundingBox(b.polygon))
  return {
    minX: Math.min(...boxes.map((b) => b.minX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  }
}

const walk = (from: { x: number; y: number }, to: { x: number; y: number }): number =>
  distanceField(grid, [cellAt(grid, from)]).dist[cellAt(grid, to)]!

describe('文具女子博2026 会場グリッド', () => {
  it('全ブースに、入口から到達できる立ち寄り点がある', () => {
    const unreachable = venue.booths.filter((_, i) => accessCells(grid, i).length === 0).map((b) => b.id)
    expect(unreachable).toEqual([])
  })

  it('総合レジ入口に到達できる', () => {
    expect(grid.reachable[cellAt(grid, venue.end)]).toBe(1)
  })

  it('ブースの島 (D-01〜D-08) の中を横切れない', () => {
    const island = unionBox(['D-01', 'D-02', 'D-03', 'D-04', 'D-05', 'D-06', 'D-07', 'D-08'])
    const midY = (island.minY + island.maxY) / 2
    const d = walk({ x: island.minX - 5, y: midY }, { x: island.maxX + 5, y: midY })
    // 島の上下どちらかを回り込む必要がある
    expect(d).toBeGreaterThan(island.maxY - midY + (island.maxX - island.minX))
  })

  it('E-19〜E-21 と E-23〜E-25 の固まりの中は通れない (間の隙間 6.4〜7.9)', () => {
    const cluster = unionBox(['E-19', 'E-20', 'E-21', 'E-23', 'E-24', 'E-25'])
    const e20 = unionBox(['E-20'])
    const y = (e20.minY + e20.maxY) / 2
    const d = walk({ x: cluster.minX - 5, y }, { x: cluster.maxX + 5, y })
    // 固まりの上下どちらかを回り込む必要がある
    const detour = Math.min(y - cluster.minY, cluster.maxY - y) + (cluster.maxX - cluster.minX)
    expect(d).toBeGreaterThan(detour)
  })

  it('E-19〜E-25 の固まりの内側 (外形の bbox 内) には入口から到達できない', () => {
    const cluster = unionBox(['E-19', 'E-20', 'E-21', 'E-23', 'E-24', 'E-25'])
    const leaks: { x: number; y: number }[] = []
    for (let y = cluster.minY + 1; y < cluster.maxY; y += GRID_OPTIONS.cellSize) {
      for (let x = cluster.minX + 1; x < cluster.maxX; x += GRID_OPTIONS.cellSize) {
        if (grid.reachable[cellAt(grid, { x, y })] === 1) leaks.push({ x, y })
      }
    }
    expect(leaks).toEqual([])
  })

  it('通れるセルは、両側を通行不可に挟まれた幅 3 セル以下の帯の中にない (隙間の判定とは独立した検査)', () => {
    const blocked = (c: number, r: number) =>
      c < 0 || r < 0 || c >= grid.cols || r >= grid.rows || grid.blocked[r * grid.cols + c] === 1
    const runIsNarrow = (c: number, r: number, dc: number, dr: number): boolean => {
      // c, r を含む連続した通行可能セルの数 (4 を超えたら打ち切り)
      const countFree = (sign: number): number => {
        let k = 0
        while (k <= 3 && !blocked(c + sign * dc * (k + 1), r + sign * dr * (k + 1))) k++
        return k
      }
      return 1 + countFree(-1) + countFree(1) <= 3
    }
    const narrow: string[] = []
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        if (grid.reachable[r * grid.cols + c] !== 1) continue
        if (runIsNarrow(c, r, 1, 0) || runIsNarrow(c, r, 0, 1)) {
          narrow.push(`(${grid.originX + (c + 0.5) * grid.cellSize}, ${grid.originY + (r + 0.5) * grid.cellSize})`)
        }
      }
    }
    expect(narrow).toEqual([])
  })

  it('幅が maxSlit 以下の隙間は、すべて入口から到達できない', () => {
    const solids = [...venue.booths.map((b) => b.polygon), ...venue.obstacles.map((o) => o.polygon)]
    const leaks = gapFillers(solids, GRID_OPTIONS.maxSlit, venue.walls)
      .map((f) => boundingBox(f))
      .filter((b) => grid.reachable[cellAt(grid, { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 })] === 1)
    expect(leaks).toEqual([])
  })

  it('島の間の通路 (D-19 と D-27 の間) は通り抜けられる', () => {
    const left = unionBox(['D-19'])
    const right = unionBox(['D-27'])
    const x = (left.maxX + right.minX) / 2
    const d = walk({ x, y: left.maxY + 30 }, { x, y: left.minY - 6 })
    expect(d).toBeLessThan(left.maxY - left.minY + 30 + 10)
  })

  it('グリッド構築は 1 秒以内', () => {
    const t0 = performance.now()
    buildGrid(venue, GRID_OPTIONS)
    expect(performance.now() - t0).toBeLessThan(1000)
  })

  it('全ブースが互いに歩いて行ける (1 ノード分の距離計算は 100ms 以内)', () => {
    const model = createVenueModel(venue)
    const t0 = performance.now()
    const row = distanceRow(model, 'D-40')
    const elapsed = performance.now() - t0
    expect(row.size).toBe(213)
    expect([...row.values()].every(Number.isFinite)).toBe(true)
    expect(elapsed).toBeLessThan(100)
  })
})
