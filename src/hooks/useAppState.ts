import { useEffect, useReducer, useState, type Dispatch } from 'react'
import { decodeShare, deserializeState, DEFAULT_STATE, serializeState, type AppState } from '../domain/persistence'
import { reduce, type Action } from '../domain/reducer'

const STORAGE_KEY = 'market-routing:bungu-joshi-2026'

type Initial = {
  readonly state: AppState
  readonly notice: string | null
  /** 既存の選択があるときに開いた共有 URL の内容 (上書きするかユーザーに確認する) */
  readonly pendingShare: AppState | null
}

const readStorage = (): string | null => {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

const loadInitial = (knownIds: ReadonlySet<string>): Initial => {
  const stored = deserializeState(readStorage(), knownIds)
  const base = stored.ok ? stored.value : DEFAULT_STATE
  const storedNotice = stored.ok ? null : `${stored.error}（初期状態で開始します）`

  const shared = decodeShare(window.location.search, knownIds)
  if (window.location.search !== '') {
    window.history.replaceState(null, '', window.location.pathname)
  }
  if (!shared.ok) return { state: base, notice: shared.error, pendingShare: null }
  if (shared.value === null) return { state: base, notice: storedNotice, pendingShare: null }
  if (base.selections.length === 0) {
    return { state: shared.value, notice: '共有URLの内容を読み込みました', pendingShare: null }
  }
  return { state: base, notice: storedNotice, pendingShare: shared.value }
}

export type AppStateHandle = {
  readonly state: AppState
  readonly dispatch: Dispatch<Action>
  readonly notice: string | null
  readonly dismissNotice: () => void
  readonly pendingShare: AppState | null
  readonly resolvePendingShare: (accept: boolean) => void
}

/** アプリの状態 (localStorage に自動保存。共有 URL があれば読み込む) */
export const useAppState = (knownIds: ReadonlySet<string>): AppStateHandle => {
  const [initial] = useState(() => loadInitial(knownIds))
  const [state, dispatch] = useReducer(reduce, initial.state)
  const [notice, setNotice] = useState(initial.notice)
  const [pendingShare, setPendingShare] = useState(initial.pendingShare)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeState(state))
    } catch (e) {
      setNotice(`この端末に保存できませんでした: ${e instanceof Error ? e.message : String(e)}`)
    }
  }, [state])

  return {
    state,
    dispatch,
    notice,
    dismissNotice: () => setNotice(null),
    pendingShare,
    resolvePendingShare: (accept) => {
      if (accept && pendingShare) {
        dispatch({ type: 'replace', state: pendingShare })
        setNotice('共有URLの内容を読み込みました')
      }
      setPendingShare(null)
    },
  }
}
