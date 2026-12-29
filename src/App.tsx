import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GameCanvas } from './game/GameCanvas'
import type { Game, GamePhase, HudState } from './game/engine'
import {
  DIFFICULTY_SETTINGS,
  addScoreToRanking,
  addTotalPlayTime,
  parseTotalPlayTime,
  buildScoreCopyText,
  emptyKillsByKind,
  formatBossKillRate,
  formatHitRate,
  formatKillsByKindWithPercent,
  formatKillsByWave,
  formatPlayTime,
  parseBestHitRate,
  parseBestWave,
  updateBestHitRate,
  parseDifficulty,
  parsePlayCount,
  parseRanking,
  type Difficulty,
  type KillsByKind,
  type KillsByWave,
} from './game/logic'

const BEST_KEY = 'bug-shooter-best'
const RANKING_KEY = 'bug-shooter-ranking'
const DIFFICULTY_KEY = 'bug-shooter-difficulty'
const MUTED_KEY = 'bug-shooter-muted'
const PLAY_COUNT_KEY = 'bug-shooter-play-count'
const BEST_WAVE_KEY = 'bug-shooter-best-wave'
const BEST_HIT_RATE_KEY = 'bug-shooter-best-hit-rate'
const TOTAL_PLAY_TIME_KEY = 'bug-shooter-total-play-time-sec'

const initialHud: HudState = {
  score: 0,
  kills: 0,
  bossKills: 0,
  bossSpawns: 0,
  lives: 3,
  power: 1,
  shield: false,
  rapid: false,
  aegisSec: 0,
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

/** ランキングを読み込む。保存がなく旧ベストだけ残っている場合は引き継ぐ */
function loadRanking(): number[] {
  try {
    return parseRanking(localStorage.getItem(RANKING_KEY), loadBest())
  } catch {
    return loadBest() > 0 ? [loadBest()] : []
  }
}

/** 難易度を読み込む。不正値・未保存は normal */
function loadDifficulty(): Difficulty {
  try {
    return parseDifficulty(localStorage.getItem(DIFFICULTY_KEY))
  } catch {
    return 'normal'
  }
}

/** ミュート状態を読み込む。'true' のときだけミュート（不正値・未保存はOFF） */
function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === 'true'
  } catch {
    return false
  }
}

/** プレイ回数を読み込む。不正値・未保存は0 */
function loadPlayCount(): number {
  try {
    return parsePlayCount(localStorage.getItem(PLAY_COUNT_KEY))
  } catch {
    return 0
  }
}

/** 最高到達ウェーブを読み込む。不正値・未保存は0 */
function loadBestWave(): number {
  try {
    return parseBestWave(localStorage.getItem(BEST_WAVE_KEY))
  } catch {
    return 0
  }
}

/** 最高命中率（%）を読み込む。不正値・未保存は0 */
function loadBestHitRate(): number {
  try {
    return parseBestHitRate(localStorage.getItem(BEST_HIT_RATE_KEY))
  } catch {
    return 0
  }
}

/** 総プレイ時間（秒）を読み込む。不正値・未保存は0 */
function loadTotalPlayTime(): number {
  try {
    return parseTotalPlayTime(localStorage.getItem(TOTAL_PLAY_TIME_KEY))
  } catch {
    return 0
  }
}

const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard']

/** 難易度セレクタ。スコア倍率も併記する */
function DifficultySelector({
  difficulty,
  onChange,
}: {
  difficulty: Difficulty
  onChange: (d: Difficulty) => void
}) {
  return (
    <div className="difficulty" role="group" aria-label="難易度">
      {DIFFICULTIES.map((d) => (
        <button
          key={d}
          type="button"
          className={d === difficulty ? 'difficulty-btn selected' : 'difficulty-btn'}
          aria-pressed={d === difficulty}
          onClick={() => onChange(d)}
        >
          {DIFFICULTY_SETTINGS[d].label}
          <span className="difficulty-score">×{DIFFICULTY_SETTINGS[d].scoreFactor}</span>
        </button>
      ))}
    </div>
  )
}

/** ハイスコア上位5件の表示。highlightRank は今回ランクインした順位（1始まり、0はなし） */
function RankingList({ ranking, highlightRank = 0 }: { ranking: number[]; highlightRank?: number }) {
  if (ranking.length === 0) return null
  return (
    <div className="ranking">
      <h2 className="ranking-title">ハイスコア TOP5</h2>
      <ol className="ranking-list">
        {ranking.map((score, i) => (
          <li
            key={`${i}-${score}`}
            className={i + 1 === highlightRank ? 'ranking-row highlight' : 'ranking-row'}
          >
            <span className="ranking-rank">{i + 1}</span>
            <span className="ranking-score">{score.toLocaleString()}</span>
            {i + 1 === highlightRank && <span className="ranking-new">NEW</span>}
          </li>
        ))}
      </ol>
    </div>
  )
}

type CopyState = 'idle' | 'copied' | 'failed'

/**
 * テキストをクリップボードへコピーする。
 * Clipboard API が使えない環境（非セキュアコンテキスト等）では
 * 一時的な textarea + execCommand で同期的にコピーする。
 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  // Clipboard API が使える場合はそれだけを試す。await 後に execCommand を
  // 実行してもユーザー操作の同期コンテキストを失いブロックされるため、
  // 失敗時は手動コピー用テキストの表示に委ねる
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }
  // Clipboard API が無い環境では、クリックの同期コンテキストのまま
  // execCommand を実行する（この分岐では await を挟まない）
  const textarea = document.createElement('textarea')
  try {
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'absolute'
    textarea.style.left = '-9999px'
    textarea.style.top = '0'
    document.body.appendChild(textarea)
    textarea.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
  }
}

export default function App() {
  const gameRef = useRef<Game | null>(null)
  const [phase, setPhase] = useState<GamePhase>('ready')
  // 保存されたミュート状態。HUDの初期表示とエンジンの初期状態の両方に使う
  const [initialMuted] = useState(loadMuted)
  const [hud, setHud] = useState<HudState>(() => ({ ...initialHud, muted: initialMuted }))
  const [finalScore, setFinalScore] = useState(0)
  const [ranking, setRanking] = useState<number[]>(loadRanking)
  const [achievedRank, setAchievedRank] = useState(0)
  const [isNewRecord, setIsNewRecord] = useState(false)
  const [difficulty, setDifficulty] = useState<Difficulty>(loadDifficulty)
  // プレイした難易度とゲームオーバー時点のウェーブ（コピー用。画面上の難易度変更に影響されない）
  const [playedDifficulty, setPlayedDifficulty] = useState<Difficulty>(loadDifficulty)
  const [finalWave, setFinalWave] = useState(1)
  const [finalPlayTimeSec, setFinalPlayTimeSec] = useState(0)
  const [finalShots, setFinalShots] = useState({ hit: 0, fired: 0 })
  const [finalKills, setFinalKills] = useState(0)
  const [finalBossKills, setFinalBossKills] = useState(0)
  const [finalBossSpawns, setFinalBossSpawns] = useState(0)
  const [finalKillsByKind, setFinalKillsByKind] = useState<KillsByKind>(emptyKillsByKind)
  const killsByKindText = useMemo(() => formatKillsByKindWithPercent(finalKillsByKind), [finalKillsByKind])
  const [finalKillsByWave, setFinalKillsByWave] = useState<KillsByWave>({})
  const killsByWaveText = useMemo(() => formatKillsByWave(finalKillsByWave), [finalKillsByWave])
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const [playCount, setPlayCount] = useState<number>(loadPlayCount)
  const [bestWave, setBestWave] = useState<number>(loadBestWave)
  const [bestHitRate, setBestHitRate] = useState<number>(loadBestHitRate)
  const [totalPlayTimeSec, setTotalPlayTimeSec] = useState<number>(loadTotalPlayTime)
  const hudRef = useRef(hud)
  hudRef.current = hud

  // 最高到達ウェーブの保存は状態更新の外（useEffect）で行う
  useEffect(() => {
    try {
      localStorage.setItem(BEST_WAVE_KEY, String(bestWave))
    } catch {
      // 保存できなくてもゲームは続行できる
    }
  }, [bestWave])

  // 最高命中率の保存も状態更新の外（useEffect）で行う
  useEffect(() => {
    try {
      localStorage.setItem(BEST_HIT_RATE_KEY, String(bestHitRate))
    } catch {
      // 保存できなくてもゲームは続行できる
    }
  }, [bestHitRate])

  // 総プレイ時間の保存も状態更新の外（useEffect）で行う
  useEffect(() => {
    try {
      localStorage.setItem(TOTAL_PLAY_TIME_KEY, String(totalPlayTimeSec))
    } catch {
      // 保存できなくてもゲームは続行できる
    }
  }, [totalPlayTimeSec])

  const changeDifficulty = useCallback((d: Difficulty) => {
    setDifficulty(d)
    try {
      localStorage.setItem(DIFFICULTY_KEY, d)
    } catch {
      // 保存できなくてもゲームは続行できる
    }
  }, [])

  const handleGameOver = useCallback(
    (
      score: number,
      playTimeSec: number,
      shotsHit: number,
      shotsFired: number,
      kills: number,
      bossKills: number,
      killsByKind: KillsByKind,
      bossSpawns: number,
      killsByWave: KillsByWave,
    ) => {
      setFinalKillsByWave(killsByWave)
      setFinalScore(score)
      setFinalKills(kills)
      setFinalBossKills(bossKills)
      setFinalBossSpawns(bossSpawns)
      setFinalKillsByKind(killsByKind)
      setFinalPlayTimeSec(playTimeSec)
      setFinalShots({ hit: shotsHit, fired: shotsFired })
      setFinalWave(hudRef.current.wave)
      // 最高到達ウェーブは下がらないよう大きい方を残す（保存はuseEffect側）
      setBestWave((prev) => Math.max(prev, hudRef.current.wave))
      // 最高命中率も下がらないよう大きい方を残す（発射0発では更新しない）
      setBestHitRate((prev) => updateBestHitRate(prev, shotsHit, shotsFired))
      // 総プレイ時間に今回分を加算する（保存はuseEffect側）
      setTotalPlayTimeSec((prev) => addTotalPlayTime(prev, playTimeSec))
      setCopyState('idle')
      setRanking((prev) => {
        const { ranking: next, rank } = addScoreToRanking(prev, score)
        setAchievedRank(rank)
        setIsNewRecord(rank === 1)
        try {
          localStorage.setItem(RANKING_KEY, JSON.stringify(next))
          // 旧形式の最高スコアも合わせて更新する（互換用）
          localStorage.setItem(BEST_KEY, String(next[0] ?? 0))
        } catch {
          // 保存できなくてもゲームは続行できる
        }
        return next
      })
    },
    [],
  )

  // ボタン・Mキーどちらの切り替えもエンジンから通知されるので、ここで保存する
  const handleMutedChange = useCallback((muted: boolean) => {
    try {
      localStorage.setItem(MUTED_KEY, String(muted))
    } catch {
      // 保存できなくてもゲームは続行できる
    }
  }, [])

  const eventsRef = useRef({
    onHud: (h: HudState) => setHud(h),
    onPhase: (p: GamePhase) => setPhase(p),
    onGameOver: handleGameOver,
    onMutedChange: handleMutedChange,
  })
  eventsRef.current = {
    onHud: (h: HudState) => setHud(h),
    onPhase: (p: GamePhase) => setPhase(p),
    onGameOver: handleGameOver,
    onMutedChange: handleMutedChange,
  }

  const stableEvents = useRef({
    onHud: (h: HudState) => eventsRef.current.onHud(h),
    onPhase: (p: GamePhase) => eventsRef.current.onPhase(p),
    onGameOver: (
      s: number,
      t: number,
      hit: number,
      fired: number,
      kills: number,
      bossKills: number,
      killsByKind: KillsByKind,
      bossSpawns: number,
      killsByWave: KillsByWave,
    ) =>
      eventsRef.current.onGameOver(s, t, hit, fired, kills, bossKills, killsByKind, bossSpawns, killsByWave),
    onMutedChange: (m: boolean) => eventsRef.current.onMutedChange(m),
  }).current

  const start = useCallback(() => {
    const game = gameRef.current
    if (!game) return
    game.unlockAudio()
    setIsNewRecord(false)
    setAchievedRank(0)
    setPlayedDifficulty(difficulty)
    setCopyState('idle')
    // プレイ回数は開始のたびに1増やして保存する
    setPlayCount((prev) => {
      const next = prev + 1
      try {
        localStorage.setItem(PLAY_COUNT_KEY, String(next))
      } catch {
        // 保存できなくてもゲームは続行できる
      }
      return next
    })
    game.startGame(difficulty)
  }, [difficulty])

  const togglePause = useCallback(() => gameRef.current?.togglePause(), [])
  const toggleMute = useCallback(() => gameRef.current?.toggleMute(), [])
  const quitToTitle = useCallback(() => gameRef.current?.quitToTitle(), [])

  // ゲームオーバー画面でのみ使うため、HUD更新のたびに再計算しないようメモ化する
  const scoreCopyText = useMemo(
    () =>
      buildScoreCopyText({
        score: finalScore,
        difficulty: playedDifficulty,
        wave: finalWave,
        playTimeSec: finalPlayTimeSec,
        shotsHit: finalShots.hit,
        shotsFired: finalShots.fired,
        kills: finalKills,
        bossKills: finalBossKills,
        bossSpawns: finalBossSpawns,
        killsByKind: finalKillsByKind,
        killsByWave: finalKillsByWave,
        rank: achievedRank,
        isNewRecord,
      }),
    [
      finalScore,
      playedDifficulty,
      finalWave,
      finalPlayTimeSec,
      finalShots,
      finalKills,
      finalBossKills,
      finalBossSpawns,
      finalKillsByKind,
      finalKillsByWave,
      achievedRank,
      isNewRecord,
    ],
  )

  const copyScore = useCallback(async () => {
    const ok = await copyTextToClipboard(scoreCopyText)
    setCopyState(ok ? 'copied' : 'failed')
  }, [scoreCopyText])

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
        <GameCanvas events={stableEvents} gameRef={gameRef} initialMuted={initialMuted} />

        {/* HUD */}
        <div className="hud" aria-hidden={phase === 'ready'}>
          <div className="hud-row">
            <div className="hud-block">
              <span className="hud-label">SCORE</span>
              <span className="hud-value">{hud.score.toLocaleString()}</span>
            </div>
            <div className="hud-block">
              <span className="hud-label">撃破</span>
              <span className="hud-value">{hud.kills.toLocaleString()}</span>
            </div>
            <div className="hud-block">
              <span className="hud-label">ボス撃破</span>
              <span className="hud-value">{hud.bossKills.toLocaleString()}</span>
            </div>
            <div className="hud-block">
              <span className="hud-label">ボス出現</span>
              <span className="hud-value">{hud.bossSpawns.toLocaleString()}</span>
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
            {hud.aegisSec > 0 && <div className="aegis-badge">🛡✦ 無敵 {hud.aegisSec}秒</div>}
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
            <DifficultySelector difficulty={difficulty} onChange={changeDifficulty} />
            <button type="button" className="primary-btn" onClick={start}>
              ▶ ゲームスタート
            </button>
            <RankingList ranking={ranking} />
            <p className="final-stat">プレイ回数: {playCount.toLocaleString()}回</p>
            <p className="final-stat">最高到達ウェーブ: {bestWave.toLocaleString()}</p>
            <p className="final-stat">最高命中率: {bestHitRate.toFixed(1)}%</p>
            <p className="final-stat">総プレイ時間: {formatPlayTime(totalPlayTimeSec)}</p>
            <div className="howto">
              <h2>遊び方</h2>
              <ul>
                <li>移動： ドラッグ / マウス / 矢印キー・WASD（ショットは自動連射）</li>
                <li>⚡ アイテム： ショット強化（最大Lv.5）</li>
                <li>🛡 アイテム： テストカバレッジ（被弾を1回防ぐ）</li>
                <li>≫ アイテム： ラピッドファイア（8秒間だけ連射速度アップ）</li>
                <li>難易度： Easy / Normal / Hard（スコア倍率 ×0.8 / ×1.0 / ×1.5）</li>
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
            <p className="final-stat">敵の撃破数 {finalKills.toLocaleString()}体</p>
            <p className="final-stat">ボス撃破数 {finalBossKills.toLocaleString()}体</p>
            <p className="final-stat">
              ボス撃破率 {formatBossKillRate(finalBossKills, finalBossSpawns)}（
              {Math.min(finalBossKills, finalBossSpawns)}/{finalBossSpawns}体）
            </p>
            {killsByKindText && (
              <p className="final-stat">敵タイプ別撃破数 {killsByKindText}</p>
            )}
            {killsByWaveText && (
              <p className="final-stat">ウェーブ別撃破数 {killsByWaveText}</p>
            )}
            <p className="final-stat">プレイ時間 {formatPlayTime(finalPlayTimeSec)}</p>
            <p className="final-stat">
              命中率 {formatHitRate(finalShots.hit, finalShots.fired)}（{finalShots.hit}/
              {finalShots.fired}発）
            </p>
            <p className="final-stat">プレイ回数: {playCount.toLocaleString()}回</p>
            <p className="final-stat">最高到達ウェーブ: {bestWave.toLocaleString()}</p>
            <p className="final-stat">最高命中率: {bestHitRate.toFixed(1)}%</p>
            <p className="final-stat">総プレイ時間: {formatPlayTime(totalPlayTimeSec)}</p>
            {isNewRecord && <p className="new-record">🎉 NEW RECORD!</p>}
            <RankingList ranking={ranking} highlightRank={achievedRank} />
            <button type="button" className="ghost-btn" onClick={copyScore}>
              📋 スコアをコピー
            </button>
            <p className="copy-feedback" aria-live="polite">
              {copyState === 'copied' && 'コピーしました'}
              {copyState === 'failed' && 'コピーできませんでした。下のテキストを手動でコピーしてください'}
            </p>
            {copyState === 'failed' && (
              <textarea
                className="copy-fallback"
                readOnly
                rows={scoreCopyText.split('\n').length}
                value={scoreCopyText}
                aria-label="スコア（手動コピー用）"
                onFocus={(e) => e.target.select()}
              />
            )}
            <DifficultySelector difficulty={difficulty} onChange={changeDifficulty} />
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
