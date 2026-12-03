import { describe, expect, it } from 'vitest'
import { formatClock, formatDuration, formatMeters } from './format'
import { searchBooths } from './search'
import { clampViewBox, panBy, zoomAt, type ViewBox } from './viewport'

describe('searchBooths', () => {
  const booths = [
    { id: 'D-12', name: 'TAKEO PAPER PRODUCTS' },
    { id: 'E-74', name: '紙力-KAMIZIKARA-' },
    { id: 'A-03', name: 'mt masking tape' },
  ]

  it('ID・名前の部分一致 (大文字小文字・全角半角を区別しない)', () => {
    expect(searchBooths(booths, 'paper').map((b) => b.id)).toEqual(['D-12'])
    expect(searchBooths(booths, 'ｋａｍｉ').map((b) => b.id)).toEqual(['E-74'])
    expect(searchBooths(booths, 'd-12').map((b) => b.id)).toEqual(['D-12'])
    expect(searchBooths(booths, 'D12').map((b) => b.id)).toEqual(['D-12'])
  })

  it('空白区切りは AND 検索', () => {
    expect(searchBooths(booths, 'mt tape').map((b) => b.id)).toEqual(['A-03'])
    expect(searchBooths(booths, 'mt paper')).toEqual([])
  })

  it('空のクエリは全件', () => {
    expect(searchBooths(booths, '  ')).toHaveLength(3)
  })
})

describe('format', () => {
  it('formatDuration は分単位 (1 時間以上は時間と分)', () => {
    expect(formatDuration(0)).toBe('0分')
    expect(formatDuration(89)).toBe('1分')
    expect(formatDuration(90)).toBe('2分')
    expect(formatDuration(3600 + 5 * 60)).toBe('1時間5分')
  })

  it('formatClock は開始時刻からの時刻 (HH:MM)', () => {
    expect(formatClock(new Date(2026, 11, 3, 10, 0), 25 * 60)).toBe('10:25')
    expect(formatClock(new Date(2026, 11, 3, 23, 50), 20 * 60)).toBe('00:10')
  })

  it('formatMeters は 10m 単位に丸める', () => {
    expect(formatMeters(123)).toBe('約120m')
    expect(formatMeters(4)).toBe('約0m')
  })
})

describe('viewport', () => {
  const bounds: ViewBox = { x: 0, y: 0, width: 1000, height: 500 }

  it('zoomAt は指定点を固定したまま拡大する', () => {
    const v = zoomAt(bounds, { x: 250, y: 100 }, 2, bounds)
    expect(v).toEqual({ x: 125, y: 50, width: 500, height: 250 })
  })

  it('全体より縮小しない・最大 8 倍まで', () => {
    expect(zoomAt(bounds, { x: 500, y: 250 }, 0.5, bounds)).toEqual(bounds)
    expect(zoomAt(bounds, { x: 500, y: 250 }, 100, bounds).width).toBeCloseTo(1000 / 8)
  })

  it('panBy は範囲外にはみ出さない', () => {
    const zoomed = { x: 100, y: 100, width: 500, height: 250 }
    expect(panBy(zoomed, { x: -50, y: 20 }, bounds)).toEqual({ x: 50, y: 120, width: 500, height: 250 })
    expect(panBy(zoomed, { x: -500, y: 1000 }, bounds)).toEqual({ x: 0, y: 250, width: 500, height: 250 })
  })

  it('clampViewBox は大きすぎる表示範囲を全体に収める', () => {
    expect(clampViewBox({ x: -10, y: 0, width: 2000, height: 1000 }, bounds)).toEqual(bounds)
  })
})
