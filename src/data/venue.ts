import { parseVenue, type Venue } from '../domain/venue'
import raw from './venue.json'

/** 文具女子博2026 の会場データ (起動時に 1 回だけ検証する) */
export const VENUE: Venue = parseVenue(raw)
