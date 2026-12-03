/// <reference lib="webworker" />
import { VENUE } from '../data/venue'
import { planRoute, routeLegs } from '../domain/planner'
import { createVenueModel, type VenueModel } from '../domain/venueModel'
import type { WorkerRequest, WorkerResponse } from './protocol'

declare const self: DedicatedWorkerGlobalScope

let model: VenueModel | null = null
let latestRequest = 0

const post = (message: WorkerResponse): void => self.postMessage(message)
const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e))

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { requestId, input } = event.data
  latestRequest = requestId
  try {
    model ??= createVenueModel(VENUE)
    const plan = planRoute(model, input)
    post({ type: 'plan', requestId, plan })
    // 経路の折れ線は順序より重いので、順序を先に返してから計算する
    setTimeout(() => {
      if (requestId !== latestRequest || !model) return
      try {
        post({ type: 'legs', requestId, legs: routeLegs(model, plan.sequence) })
      } catch (e) {
        post({ type: 'error', requestId, message: `経路の描画に失敗しました: ${errorMessage(e)}` })
      }
    }, 0)
  } catch (e) {
    post({ type: 'error', requestId, message: `ルート計算に失敗しました: ${errorMessage(e)}` })
  }
}
