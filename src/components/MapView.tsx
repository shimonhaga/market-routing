import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { boundingBox, type Point, type Polygon } from '../domain/geometry'
import type { Selection } from '../domain/planner'
import type { Venue } from '../domain/venue'
import { panBy, zoomAt, type ViewBox } from '../domain/viewport'

type Props = {
  readonly venue: Venue
  readonly selections: ReadonlyMap<string, Selection>
  readonly visited: ReadonlySet<string>
  /** ブース ID → ルート上の番号 (1 始まり) */
  readonly stopNumbers: ReadonlyMap<string, number>
  readonly legs: readonly Point[][]
  /** ルートの出発地点 ('start' またはブース ID) */
  readonly from: string
  readonly highlightId: string | null
  readonly onBoothTap: (id: string) => void
}

const TAP_TOLERANCE_PX = 8
const NAME_ZOOM = 2.2

const points = (poly: Polygon): string => poly.map((p) => `${p.x},${p.y}`).join(' ')
const polyline = (pts: readonly Point[]): string => pts.map((p) => `${p.x},${p.y}`).join(' ')

export const MapView = ({ venue, selections, visited, stopNumbers, legs, from, highlightId, onBoothTap }: Props) => {
  const world: ViewBox = useMemo(
    () => ({
      x: venue.bounds.x - 12,
      y: venue.bounds.y - 12,
      width: venue.bounds.width + 24,
      height: venue.bounds.height + 32,
    }),
    [venue],
  )
  const [viewBox, setViewBox] = useState<ViewBox>(world)
  const svgRef = useRef<SVGSVGElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ moved: number; boothId: string | null; multi: boolean }>({ moved: 0, boothId: null, multi: false })

  const booths = useMemo(
    () => venue.booths.map((b) => ({ ...b, box: boundingBox(b.polygon) })),
    [venue],
  )
  const boothById = useMemo(() => new Map(booths.map((b) => [b.id, b])), [booths])
  const zoom = world.width / viewBox.width

  const toVenue = useCallback((clientX: number, clientY: number): Point | null => {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return null
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse())
    return { x: p.x, y: p.y }
  }, [])

  // ホイールでの拡大縮小 (preventDefault のため passive: false で登録)
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = toVenue(e.clientX, e.clientY)
      if (p) setViewBox((v) => zoomAt(v, p, Math.exp(-e.deltaY * 0.002), world))
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [toVenue, world])

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) {
      const target = (e.target as Element).closest('[data-booth]')
      gesture.current = { moved: 0, boothId: target?.getAttribute('data-booth') ?? null, multi: false }
    } else {
      gesture.current.multi = true
    }
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    const next = { x: e.clientX, y: e.clientY }
    if (pointers.current.size === 1) {
      const a = toVenue(prev.x, prev.y)
      const b = toVenue(next.x, next.y)
      gesture.current.moved += Math.hypot(next.x - prev.x, next.y - prev.y)
      if (a && b && gesture.current.moved > TAP_TOLERANCE_PX) {
        setViewBox((v) => panBy(v, { x: a.x - b.x, y: a.y - b.y }, world))
      }
    } else if (pointers.current.size === 2) {
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1]
      if (other) {
        const before = Math.hypot(prev.x - other.x, prev.y - other.y)
        const after = Math.hypot(next.x - other.x, next.y - other.y)
        const mid = toVenue((next.x + other.x) / 2, (next.y + other.y) / 2)
        if (mid && before > 0) setViewBox((v) => zoomAt(v, mid, after / before, world))
      }
    }
    pointers.current.set(e.pointerId, next)
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (pointers.current.size === 0 && !g.multi && g.moved <= TAP_TOLERANCE_PX && g.boothId) {
      onBoothTap(g.boothId)
    }
  }

  const zoomButton = (factor: number) => () => {
    setViewBox((v) => zoomAt(v, { x: v.x + v.width / 2, y: v.y + v.height / 2 }, factor, world))
  }

  const fromBooth = from === 'start' ? null : boothById.get(from)

  return (
    <div className="map">
      <svg
        ref={svgRef}
        className="map-svg"
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="img"
        aria-label={`${venue.name} 会場マップ`}
      >
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="route-arrow" />
          </marker>
        </defs>
        <rect className="floor" x={venue.bounds.x} y={venue.bounds.y} width={venue.bounds.width} height={venue.bounds.height} />
        {venue.obstacles.map((o, i) => (
          <polygon key={i} className="obstacle" points={points(o.polygon)} />
        ))}
        {venue.walls.map((w, i) => (
          <polyline key={i} className="wall" points={polyline(w)} />
        ))}
        {booths.map((b) => {
          const sel = selections.get(b.id)
          const state = sel ? (visited.has(b.id) ? 'visited' : sel.priority) : 'none'
          const width = b.box.maxX - b.box.minX
          return (
            <g key={b.id} data-booth={b.id} className={`booth group-${b.group} state-${state}${highlightId === b.id ? ' highlight' : ''}`}>
              <polygon points={points(b.polygon)} />
              <text className="booth-id" x={b.box.minX + 2} y={b.box.minY + 7}>
                {b.id}
              </text>
              {zoom >= NAME_ZOOM && (
                <text className="booth-name" x={b.box.minX + 2} y={b.box.minY + 13}>
                  {b.name.slice(0, Math.max(2, Math.floor(width / 4.2)))}
                </text>
              )}
            </g>
          )
        })}
        {legs.map((leg, i) => (
          <polyline key={i} className="route" points={polyline(leg)} markerEnd="url(#arrow)" />
        ))}
        {[...stopNumbers].map(([id, n]) => {
          const b = boothById.get(id)
          if (!b) return null
          const sel = selections.get(id)
          return (
            <g key={id} className={`stop-badge priority-${sel?.priority ?? 'normal'}`} pointerEvents="none">
              <circle cx={(b.box.minX + b.box.maxX) / 2} cy={(b.box.minY + b.box.maxY) / 2 + 3} r={7} />
              <text x={(b.box.minX + b.box.maxX) / 2} y={(b.box.minY + b.box.maxY) / 2 + 3}>
                {n}
              </text>
            </g>
          )
        })}
        {fromBooth && (
          <circle
            className="current-position"
            cx={(fromBooth.box.minX + fromBooth.box.maxX) / 2}
            cy={(fromBooth.box.minY + fromBooth.box.maxY) / 2}
            r={9}
          />
        )}
        <circle className="endpoint start" cx={venue.start.x} cy={venue.start.y} r={5} />
        <circle className="endpoint end" cx={venue.end.x} cy={venue.end.y} r={5} />
        {venue.labels.map((l) => (
          <text key={l.text} className="map-label" x={l.x} y={l.y}>
            {l.text}
          </text>
        ))}
      </svg>
      <div className="map-controls">
        <button type="button" onClick={zoomButton(1.5)} aria-label="拡大">
          ＋
        </button>
        <button type="button" onClick={zoomButton(1 / 1.5)} aria-label="縮小">
          −
        </button>
        <button type="button" onClick={() => setViewBox(world)} aria-label="全体を表示">
          ⤢
        </button>
      </div>
    </div>
  )
}
