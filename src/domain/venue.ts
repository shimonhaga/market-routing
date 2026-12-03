import { z } from 'zod'
import type { Point, Polygon } from './geometry'

const coord = z.tuple([z.number(), z.number()]).transform(([x, y]): Point => ({ x, y }))
const polygon = z.array(coord).min(3, 'polygon needs at least 3 vertices')
const polyline = z.array(coord).min(2, 'polyline needs at least 2 points')
const namedPoint = z.object({ x: z.number(), y: z.number(), label: z.string() })

const venueSchema = z.object({
  version: z.literal(1),
  name: z.string(),
  source: z.string(),
  bounds: z.object({ x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive() }),
  metersPerUnit: z.number().positive(),
  start: namedPoint,
  end: namedPoint,
  labels: z.array(z.object({ text: z.string(), x: z.number(), y: z.number() })),
  walls: z.array(polyline),
  obstacles: z.array(z.object({ label: z.string(), polygon, center: coord })),
  booths: z.array(
    z.object({
      id: z.string().regex(/^[A-Z]-\d{2}$/),
      name: z.string(),
      group: z.string(),
      polygon,
    }),
  ),
})

export type NamedPoint = { readonly x: number; readonly y: number; readonly label: string }
export type Booth = { readonly id: string; readonly name: string; readonly group: string; readonly polygon: Polygon }
export type Obstacle = { readonly label: string; readonly polygon: Polygon; readonly center: Point }
export type Venue = {
  readonly name: string
  readonly source: string
  readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  readonly metersPerUnit: number
  readonly start: NamedPoint
  readonly end: NamedPoint
  readonly labels: readonly { readonly text: string; readonly x: number; readonly y: number }[]
  readonly walls: readonly Polygon[]
  readonly obstacles: readonly Obstacle[]
  readonly booths: readonly Booth[]
}

const formatIssues = (error: z.ZodError): string =>
  error.issues.map((i) => `${i.path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${String(p)}`)).join('').replace(/^\./, '')}: ${i.message}`).join('; ')

/** 会場 JSON を検証して型付きの Venue に変換する。不正なら理由付きで例外を投げる。 */
export const parseVenue = (raw: unknown): Venue => {
  const result = venueSchema.safeParse(raw)
  if (!result.success) {
    throw new Error(`invalid venue data: ${formatIssues(result.error)}`)
  }
  const venue = result.data
  const seen = new Set<string>()
  for (const b of venue.booths) {
    if (seen.has(b.id)) throw new Error(`invalid venue data: duplicate booth id: ${b.id}`)
    seen.add(b.id)
  }
  return venue
}
