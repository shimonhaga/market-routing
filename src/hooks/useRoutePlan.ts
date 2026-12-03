import { useEffect, useRef, useState } from 'react'
import type { Point } from '../domain/geometry'
import type { Plan, PlanInput } from '../domain/planner'
import type { WorkerRequest, WorkerResponse } from '../worker/protocol'

export type RoutePlanState = {
  /** 表示中の結果が最新の入力に対するものでなければ true */
  readonly computing: boolean
  readonly plan: Plan | null
  readonly legs: readonly Point[][]
  readonly error: string | null
}

type Resolved = {
  readonly input: PlanInput | null
  readonly plan: Plan | null
  readonly legs: readonly Point[][]
  readonly error: string | null
}

const DEBOUNCE_MS = 200

/** 入力が変わるたびに Web Worker でルートを計算する (最新の要求の結果だけを採用) */
export const useRoutePlan = (input: PlanInput): RoutePlanState => {
  const workerRef = useRef<Worker | null>(null)
  const requestRef = useRef({ id: 0, input: null as PlanInput | null })
  const [resolved, setResolved] = useState<Resolved>({ input: null, plan: null, legs: [], error: null })

  useEffect(() => {
    const worker = new Worker(new URL('../worker/route.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data
      const current = requestRef.current
      if (msg.requestId !== current.id) return
      switch (msg.type) {
        case 'plan':
          setResolved({ input: current.input, plan: msg.plan, legs: [], error: null })
          break
        case 'legs':
          setResolved((s) => ({ ...s, legs: msg.legs }))
          break
        case 'error':
          setResolved((s) => ({ ...s, input: current.input, error: msg.message }))
          break
      }
    }
    worker.onerror = (event) => {
      setResolved((s) => ({ ...s, input: requestRef.current.input, error: `計算処理でエラーが発生しました: ${event.message}` }))
    }
    workerRef.current = worker
    return () => {
      worker.terminate()
      workerRef.current = null
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      const id = requestRef.current.id + 1
      requestRef.current = { id, input }
      const request: WorkerRequest = { type: 'plan', requestId: id, input }
      workerRef.current?.postMessage(request)
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [input])

  return { computing: resolved.input !== input, plan: resolved.plan, legs: resolved.legs, error: resolved.error }
}
