import type { Point } from '../domain/geometry'
import type { Plan, PlanInput } from '../domain/planner'

export type WorkerRequest = { readonly type: 'plan'; readonly requestId: number; readonly input: PlanInput }

export type WorkerResponse =
  | { readonly type: 'plan'; readonly requestId: number; readonly plan: Plan }
  | { readonly type: 'legs'; readonly requestId: number; readonly legs: Point[][] }
  | { readonly type: 'error'; readonly requestId: number; readonly message: string }
