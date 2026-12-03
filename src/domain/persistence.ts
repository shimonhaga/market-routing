import { z } from 'zod'
import type { PlanSettings, Priority, Selection } from './planner'

export type AppSettings = PlanSettings & {
  /** 新しく追加するブースの滞在時間 [分] (選択済みのブースには影響しない) */
  readonly defaultDwellMinutes: number
}

export type AppState = {
  readonly selections: readonly Selection[]
  readonly visited: readonly string[]
  readonly settings: AppSettings
}

export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string }

export const DEFAULT_SETTINGS: AppSettings = { lambda: 1, walkingSpeed: 0.8, defaultDwellMinutes: 3 }
export const DEFAULT_STATE: AppState = { selections: [], visited: [], settings: DEFAULT_SETTINGS }

const STORAGE_VERSION = 1

const stateSchema = z.object({
  version: z.literal(STORAGE_VERSION),
  selections: z.array(
    z.object({
      id: z.string(),
      priority: z.enum(['top', 'high', 'normal']),
      dwellMinutes: z.number().nonnegative(),
    }),
  ),
  visited: z.array(z.string()),
  settings: z.object({
    lambda: z.number().nonnegative(),
    walkingSpeed: z.number().positive(),
    // 滞在時間の既定値を追加する前の保存データにはないため、既定値で補う
    defaultDwellMinutes: z.number().nonnegative().default(DEFAULT_SETTINGS.defaultDwellMinutes),
  }),
})

export const serializeState = (state: AppState): string => JSON.stringify({ version: STORAGE_VERSION, ...state })

/**
 * localStorage の内容を状態に戻す。会場に存在しないブースは除外する。
 * raw が null (未保存) なら既定値。
 */
export const deserializeState = (raw: string | null, knownIds: ReadonlySet<string>): Result<AppState> => {
  if (raw === null) return { ok: true, value: DEFAULT_STATE }
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (e) {
    return { ok: false, error: `保存データの JSON を読めません: ${e instanceof Error ? e.message : String(e)}` }
  }
  const parsed = stateSchema.safeParse(json)
  if (!parsed.success) {
    return { ok: false, error: `保存データの形式が不正です: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}` }
  }
  const { selections, visited, settings } = parsed.data
  return {
    ok: true,
    value: {
      selections: selections.filter((s) => knownIds.has(s.id)),
      visited: visited.filter((id) => knownIds.has(id)),
      settings,
    },
  }
}

const PRIORITY_CODE: Readonly<Record<Priority, string>> = { top: 't', high: 'h', normal: 'n' }
const CODE_PRIORITY: Readonly<Record<string, Priority>> = { t: 'top', h: 'high', n: 'normal' }

/** 共有 URL のクエリ文字列 (選択と設定。訪問済みは含めない) */
export const encodeShare = (state: AppState): string => {
  const r = state.selections.map((s) => `${s.id}.${PRIORITY_CODE[s.priority]}.${s.dwellMinutes}`).join('_')
  const { lambda, walkingSpeed, defaultDwellMinutes } = state.settings
  return `r=${r}&l=${lambda}&v=${walkingSpeed}&d=${defaultDwellMinutes}`
}

const parseEntry = (entry: string, knownIds: ReadonlySet<string>): Result<Selection> => {
  const [id, code, ...dwellParts] = entry.split('.')
  const priority = code === undefined ? undefined : CODE_PRIORITY[code]
  const dwellMinutes = Number(dwellParts.join('.'))
  if (!id || !priority || dwellParts.length === 0 || !Number.isFinite(dwellMinutes) || dwellMinutes < 0) {
    return { ok: false, error: `共有 URL の要素が不正です: ${entry}` }
  }
  if (!knownIds.has(id)) return { ok: false, error: `共有 URL に会場にないブースがあります: ${id}` }
  return { ok: true, value: { id, priority, dwellMinutes } }
}

const parseSetting = (raw: string | null, fallback: number, valid: (v: number) => boolean, name: string): Result<number> => {
  if (raw === null) return { ok: true, value: fallback }
  const v = Number(raw)
  return valid(v) ? { ok: true, value: v } : { ok: false, error: `共有 URL の設定 ${name} が不正です: ${raw}` }
}

/** 共有 URL のクエリ文字列を状態に戻す。共有パラメータがなければ null */
export const decodeShare = (query: string, knownIds: ReadonlySet<string>): Result<AppState | null> => {
  const params = new URLSearchParams(query)
  const r = params.get('r')
  if (r === null) return { ok: true, value: null }

  const selections: Selection[] = []
  for (const entry of r.split('_').filter((e) => e !== '')) {
    const parsed = parseEntry(entry, knownIds)
    if (!parsed.ok) return parsed
    selections.push(parsed.value)
  }
  const lambda = parseSetting(params.get('l'), DEFAULT_SETTINGS.lambda, (v) => Number.isFinite(v) && v >= 0, 'l')
  if (!lambda.ok) return lambda
  const speed = parseSetting(params.get('v'), DEFAULT_SETTINGS.walkingSpeed, (v) => Number.isFinite(v) && v > 0, 'v')
  if (!speed.ok) return speed
  const dwell = parseSetting(params.get('d'), DEFAULT_SETTINGS.defaultDwellMinutes, (v) => Number.isFinite(v) && v >= 0, 'd')
  if (!dwell.ok) return dwell
  return {
    ok: true,
    value: {
      selections,
      visited: [],
      settings: { lambda: lambda.value, walkingSpeed: speed.value, defaultDwellMinutes: dwell.value },
    },
  }
}
