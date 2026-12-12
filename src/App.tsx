import { useCallback, useEffect, useRef, useState } from 'react'
import { GameCanvas } from './game/GameCanvas'
import type { Game, GamePhase, HudState } from './game/engine'

const BEST_KEY = 'bug-shooter-best'

const initialHud: HudState = {
  score: 0,
  lives: 3,
  power: 1,
  shield: false,
  rapid: false,
  wave: 1,
  bossActive: false,
  bossHp: 0,
  bossMaxHp: 0,
  muted: false,
}

function loadBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY) ?? 0) || 0
  } catch {
    return 0
  }
}

export default function App() {
  const gameRef = useRef<Game | null>(null)
  const [phase, setPhase] = useState<GamePhase>('ready')
  const [hud, setHud] = useState<HudState>(initialHud)
  const [finalScore, setFinalScore] = useState(0)
  const [best, setBest] = useState<number>(loadBest)
  const [isNewRecord, setIsNewRecord] = useState(false)

  const handleGameOver = useCallback((score: number) => {
    setFinalScore(score)
    setBest((prev) => {
      const next = Math.max(prev, score)
      setIsNewRecord(score > prev && prev >= 0 && score > 0)
      try {
        localStorage.setItem(BEST_KEY, String(next))
      } catch {
        // 保存できなくてもゲームは続行できる
      }
      return next
    })
  }, [])

  const eventsRef = useRef({
    onHud: (h: HudState) => setHud(h),
    onPhase: (p: GamePhase) => setPhase(p),
    onGameOver: handleGameOver,
  })
  eventsRef.current = {
    onHud: (h: HudState) => setHud(h),
    onPhase: (p: GamePhase) => setPhase(p),
    onGameOver: handleGameOver,
  }

  const stableEvents = useRef({
    onHud: (h: HudState) => eventsRef.current.onHud(h),
    onPhase: (p: GamePhase) => eventsRef.current.onPhase(p),
    onGameOver: (s: number) => eventsRef.current.onGameOver(s),
  }).current

  const start = useCallback(() => {
    const game = gameRef.current
    if (!game) return
    game.unlockAudio()
    setIsNewRecord(false)
    game.startGame()
  }, [])

  const togglePause = useCallback(() => gameRef.current?.togglePause(), [])
  const toggleMute = useCallback(() => gameRef.current?.toggleMute(), [])
  const quitToTitle = useCallback(() => gameRef.current?.quitToTitle(), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && phase !== 'playing' && phase !== 'paused') start()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, start])

  return (
    <div className="page">
      <main className="stage">
        <GameCanvas events={stableEvents} gameRef={gameRef} />

        {/* HUD */}
        <div className="hud" aria-hidden={phase === 'ready'}>
          <div className="hud-row">
            <div className="hud-block">
              <span className="hud-label">SCORE</span>
              <span className="hud-value">{hud.score.toLocaleString()}</span>
            </div>
            <div className="hud-block">
              <span className="hud-label">WAVE</span>
              <span className="hud-value">{hud.wave}</span>
            </div>
            <div className="hud-block hud-buttons">
              <button type="button" className="icon-btn" onClick={toggleMute} aria-label={hud.muted ? 'サウンドをオンにする' : 'ミュートする'}>
                {hud.muted ? '🔇' : '🔊'}
              </button>
              {(phase === 'playing' || phase === 'paused') && (
                <button type="button" className="icon-btn" onClick={togglePause} aria-label={phase === 'paused' ? '再開する' : 'ポーズする'}>
                  {phase === 'paused' ? '▶' : '⏸'}
                </button>
              )}
            </div>
          </div>
          <div className="hud-row">
            <div className="hud-block">
              <span className="hud-label">残機</span>
              <span className="lives" aria-label={`残機 ${hud.lives}`}>
                {'▲'.repeat(Math.max(0, hud.lives))}
                <span className="lives-empty">{'▲'.repeat(Math.max(0, 3 - hud.lives))}</span>
              </span>
            </div>
            <div className="hud-block">
              <span className="hud-label">SHOT Lv.{hud.power}</span>
              <span className="power-bar">
                {Array.from({ length: 5 }, (_, i) => (
                  <span key={i} className={i < hud.power ? 'power-cell on' : 'power-cell'} />
                ))}
              </span>
            </div>
            {hud.shield && <div className="shield-badge">🛡 カバレッジ</div>}
            {hud.rapid && <div className="rapid-badge">≫ ラピッド</div>}
          </div>
          {hud.bossActive && hud.bossMaxHp > 0 && (
            <div className="boss-bar-wrap">
              <div className="boss-bar-label">本番障害</div>
              <div className="boss-bar">
                <div
                  className="boss-bar-fill"
                  style={{ width: `${Math.max(0, (hud.bossHp / hud.bossMaxHp) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* タイトル画面 */}
        {phase === 'ready' && (
          <div className="overlay">
            <p className="title-kicker">// production is under attack</p>
            <h1 className="title">
              バグ退治
              <span className="title-accent">シューティング</span>
            </h1>
            <p className="title-desc">
              迫りくるバグの大群を撃ち落とし、本番環境を守り抜け。
              <br />
              45秒ごとに襲ってくる大型ボス「本番障害」をデプロイ前に倒せ！
            </p>
            <button type="button" className="primary-btn" onClick={start}>
              ▶ ゲームスタート
            </button>
            {best > 0 && <p className="best-score">BEST SCORE: {best.toLocaleString()}</p>}
            <div className="howto">
              <h2>遊び方</h2>
              <ul>
                <li>移動： ドラッグ / マウス / 矢印キー・WASD（ショットは自動連射）</li>
                <li>⚡ アイテム： ショット強化（最大Lv.5）</li>
                <li>🛡 アイテム： テストカバレッジ（被弾を1回防ぐ）</li>
                <li>≫ アイテム： ラピッドファイア（8秒間だけ連射速度アップ）</li>
                <li>ポーズ： P / Esc　ミュート： M</li>
              </ul>
            </div>
          </div>
        )}

        {/* ポーズ */}
        {phase === 'paused' && (
          <div className="overlay">
            <h2 className="overlay-title">⏸ ポーズ中</h2>
            <button type="button" className="primary-btn" onClick={togglePause}>
              ▶ 再開する
            </button>
            <button type="button" className="ghost-btn" onClick={start}>
              最初からやり直す
            </button>
            <button type="button" className="ghost-btn" onClick={quitToTitle}>
              タイトルに戻る
            </button>
          </div>
        )}

        {/* ゲームオーバー */}
        {phase === 'gameover' && (
          <div className="overlay">
            <p className="title-kicker">// system down</p>
            <h2 className="overlay-title gameover">本番環境、陥落…</h2>
            <p className="final-score-label">SCORE</p>
            <p className="final-score">{finalScore.toLocaleString()}</p>
            {isNewRecord ? (
              <p className="new-record">🎉 NEW RECORD!</p>
            ) : (
              <p className="best-score">BEST: {best.toLocaleString()}</p>
            )}
            <button type="button" className="primary-btn" onClick={start}>
              🔁 リトライ
            </button>
            <button type="button" className="ghost-btn" onClick={quitToTitle}>
              タイトルに戻る
            </button>
          </div>
        )}
      </main>
      <footer className="footer">
        バグ退治シューティング — Canvas 2D + React + TypeScript で構築 / 効果音は Web Audio 合成
      </footer>
    </div>
  )
}
