import { useState, type Dispatch } from 'react'
import { encodeShare, type AppState } from '../domain/persistence'
import type { Action } from '../domain/reducer'
import type { Venue } from '../domain/venue'

type Props = {
  readonly state: AppState
  readonly venue: Venue
  readonly dispatch: Dispatch<Action>
}

export const SettingsPanel = ({ state, venue, dispatch }: Props) => {
  const { lambda, walkingSpeed, defaultDwellMinutes } = state.settings
  const [shareResult, setShareResult] = useState<{ url: string; copied: boolean; error?: string } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}?${encodeShare(state)}`
    try {
      await navigator.clipboard.writeText(url)
      setShareResult({ url, copied: true })
    } catch (e) {
      setShareResult({ url, copied: false, error: e instanceof Error ? e.message : String(e) })
    }
  }

  return (
    <div className="settings-panel">
      <section>
        <h3>ルートの方針</h3>
        <label className="slider">
          <span className="slider-labels">
            <span>距離重視</span>
            <span>優先度重視</span>
          </span>
          <input
            type="range"
            min={0}
            max={5}
            step={0.1}
            value={lambda}
            onChange={(e) => dispatch({ type: 'setSettings', settings: { lambda: Number(e.target.value) } })}
          />
        </label>
        <p className="hint">
          λ = {lambda.toFixed(1)}。右に寄せるほど、遠回りしても最優先・優先のブースを先に回ります。
        </p>
      </section>

      <section>
        <h3>滞在時間の既定値</h3>
        <div className="dwell">
          <button
            type="button"
            aria-label="既定の滞在時間を減らす"
            disabled={defaultDwellMinutes <= 0}
            onClick={() =>
              dispatch({ type: 'setSettings', settings: { defaultDwellMinutes: Math.max(0, defaultDwellMinutes - 1) } })
            }
          >
            −
          </button>
          <span className="dwell-value">{defaultDwellMinutes}分</span>
          <button
            type="button"
            aria-label="既定の滞在時間を増やす"
            onClick={() => dispatch({ type: 'setSettings', settings: { defaultDwellMinutes: defaultDwellMinutes + 1 } })}
          >
            ＋
          </button>
        </div>
        <p className="hint">これから追加するブースに使います。選択済みのブースの滞在時間は変わりません（ルート一覧で個別に変更できます）。</p>
      </section>

      <section>
        <h3>歩く速さ</h3>
        <label className="slider">
          <input
            type="range"
            min={0.3}
            max={1.5}
            step={0.1}
            value={walkingSpeed}
            onChange={(e) => dispatch({ type: 'setSettings', settings: { walkingSpeed: Number(e.target.value) } })}
          />
        </label>
        <p className="hint">
          {walkingSpeed.toFixed(1)} m/秒（混雑時は 0.5 前後、空いていれば 1.0 前後）。会場図は実寸ではないため、所要時間は目安です。
        </p>
      </section>

      <section>
        <h3>共有・引き継ぎ</h3>
        <button type="button" onClick={share} disabled={state.selections.length === 0}>
          共有URLをコピー
        </button>
        {shareResult && (
          <div className="share-result">
            <p>{shareResult.copied ? 'コピーしました。スマホなど別の端末で開くと、選択内容を引き継げます。' : `コピーできませんでした（${shareResult.error}）。下のURLを手動でコピーしてください。`}</p>
            <input type="text" readOnly value={shareResult.url} onFocus={(e) => e.target.select()} aria-label="共有URL" />
          </div>
        )}
      </section>

      <section>
        <h3>リセット</h3>
        <div className="button-row">
          <button type="button" onClick={() => dispatch({ type: 'resetVisited' })} disabled={state.visited.length === 0}>
            訪問済みをリセット
          </button>
          {confirmClear ? (
            <>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  dispatch({ type: 'clearAll' })
                  setConfirmClear(false)
                }}
              >
                本当にすべてクリア
              </button>
              <button type="button" onClick={() => setConfirmClear(false)}>
                やめる
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmClear(true)} disabled={state.selections.length === 0}>
              選択をすべてクリア
            </button>
          )}
        </div>
      </section>

      <section className="about">
        <p>
          非公式のファン製ツールです。会場データは {venue.source} を元にしています。出展者の配置は変更になる可能性があるため、来場前に公式サイトで最新の会場マップを確認してください。
        </p>
      </section>
    </div>
  )
}
