import { neighbors, type Grid } from './grid'

export type DistanceField = {
  /** 各セルまでの最短距離 (会場座標の単位)。到達不能は Infinity */
  readonly dist: Float64Array
  /** 最短経路木の親セル。始点・未到達は -1 */
  readonly prev: Int32Array
}

/** (優先度, 値) の二分ヒープ */
class MinHeap {
  private readonly keys: number[] = []
  private readonly values: number[] = []

  get size(): number {
    return this.keys.length
  }

  push(key: number, value: number): void {
    this.keys.push(key)
    this.values.push(value)
    let i = this.keys.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (this.keys[parent]! <= this.keys[i]!) break
      this.swap(i, parent)
      i = parent
    }
  }

  pop(): { key: number; value: number } {
    const top = { key: this.keys[0]!, value: this.values[0]! }
    const lastKey = this.keys.pop()!
    const lastValue = this.values.pop()!
    if (this.keys.length > 0) {
      this.keys[0] = lastKey
      this.values[0] = lastValue
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < this.keys.length && this.keys[l]! < this.keys[m]!) m = l
        if (r < this.keys.length && this.keys[r]! < this.keys[m]!) m = r
        if (m === i) break
        this.swap(i, m)
        i = m
      }
    }
    return top
  }

  private swap(a: number, b: number): void {
    ;[this.keys[a], this.keys[b]] = [this.keys[b]!, this.keys[a]!]
    ;[this.values[a], this.values[b]] = [this.values[b]!, this.values[a]!]
  }
}

/**
 * 複数の始点セルからの最短距離場 (Dijkstra, 8 近傍)。
 * targets を渡すと、そのいずれかが確定した時点で打ち切る (確定したセルの距離・経路は正しい)。
 */
export const distanceField = (g: Grid, sources: readonly number[], targets?: readonly number[]): DistanceField => {
  const targetSet = targets ? new Set(targets) : null
  const size = g.cols * g.rows
  const dist = new Float64Array(size).fill(Infinity)
  const prev = new Int32Array(size).fill(-1)
  const heap = new MinHeap()
  for (const s of sources) {
    dist[s] = 0
    heap.push(0, s)
  }
  while (heap.size > 0) {
    const { key, value: cell } = heap.pop()
    if (key > dist[cell]!) continue
    if (targetSet?.has(cell)) break
    for (const n of neighbors(g, cell)) {
      const d = key + n.cost * g.cellSize
      if (d < dist[n.cell]!) {
        dist[n.cell] = d
        prev[n.cell] = cell
        heap.push(d, n.cell)
      }
    }
  }
  return { dist, prev }
}

/** 距離場の始点から target までのセル列 (始点 → target)。到達不能なら例外。 */
export const tracePath = (field: DistanceField, target: number): number[] => {
  if (field.dist[target] === Infinity) throw new Error(`cell ${target} is unreachable`)
  const path: number[] = []
  for (let c = target; c !== -1; c = field.prev[c]!) path.push(c)
  return path.reverse()
}
