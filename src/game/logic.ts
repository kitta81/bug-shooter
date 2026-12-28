// ゲームの純粋ロジック（テスト対象）
// Canvas や DOM に依存しない計算だけをここに集める。

export const WORLD = {
  width: 480,
  height: 640,
} as const

export type EnemyKind = 'drone' | 'weaver' | 'shooter' | 'splitter' | 'dasher' | 'mini' | 'boss'

/** 敵タイプの表示順 */
export const ENEMY_KINDS: EnemyKind[] = [
  'drone',
  'weaver',
  'shooter',
  'splitter',
  'dasher',
  'mini',
  'boss',
]

/** 敵タイプの表示名 */
export const ENEMY_LABELS: Record<EnemyKind, string> = {
  drone: '基本バグ',
  weaver: 'ウェーバー',
  shooter: 'シューター',
  splitter: 'スプリッター',
  dasher: 'ダッシャー',
  mini: '小型バグ',
  boss: 'ボス',
}

/** 敵タイプ別の撃破数 */
export type KillsByKind = Record<EnemyKind, number>

/** 全タイプ0体の撃破数を作る */
export function emptyKillsByKind(): KillsByKind {
  return { drone: 0, weaver: 0, shooter: 0, splitter: 0, dasher: 0, mini: 0, boss: 0 }
}

/**
 * 敵タイプ別撃破数を `基本バグ 3体 / ボス 1体` 形式にする。
 * 0体のタイプは出さず、全て0体なら空文字。不正値は0に丸める。
 */
function normalizeKillCount(raw: number | undefined): number {
  return raw !== undefined && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0
}

export function formatKillsByKind(kills: Partial<KillsByKind> | null | undefined): string {
  if (!kills) return ''
  return ENEMY_KINDS.flatMap((kind) => {
    const count = normalizeKillCount(kills[kind])
    return count > 0 ? [`${ENEMY_LABELS[kind]} ${count.toLocaleString('ja-JP')}体`] : []
  }).join(' / ')
}

/**
 * 敵タイプ別撃破数を割合付きで `基本バグ 3体 (75.0%) / ボス 1体 (25.0%)` 形式にする。
 * 割合の分母はタイプ別撃破数の合計で、小数1桁。0体のタイプは出さず、全て0体なら空文字。
 */
export function formatKillsByKindWithPercent(
  kills: Partial<KillsByKind> | null | undefined,
): string {
  if (!kills) return ''
  const counts = ENEMY_KINDS.map((kind) => ({ kind, count: normalizeKillCount(kills[kind]) }))
  const total = counts.reduce((sum, { count }) => sum + count, 0)
  if (total === 0) return ''
  return counts
    .filter(({ count }) => count > 0)
    .map(
      ({ kind, count }) =>
        `${ENEMY_LABELS[kind]} ${count.toLocaleString('ja-JP')}体 (${((count / total) * 100).toFixed(1)}%)`,
    )
    .join(' / ')
}
/** ウェーブ別の撃破数（キーはウェーブ番号、1始まり） */
export type KillsByWave = Record<number, number>

/**
 * ウェーブ別撃破数を `ウェーブ1 3体 / ウェーブ2 5体` 形式にする。
 * ウェーブ昇順で、0体のウェーブは出さない。全て0体・不正なキーだけなら空文字。
 */
export function formatKillsByWave(
  kills: Record<number, number> | null | undefined,
): string {
  if (!kills) return ''
  return Object.entries(kills)
    .map(([wave, count]) => ({ wave: Number(wave), count: normalizeKillCount(count) }))
    .filter(({ wave, count }) => Number.isInteger(wave) && wave >= 1 && count > 0)
    .sort((a, b) => a.wave - b.wave)
    .map(({ wave, count }) => `ウェーブ${wave} ${count.toLocaleString('ja-JP')}体`)
    .join(' / ')
}

export type PowerUpKind = 'power' | 'shield' | 'rapid' | 'aegis'

/** 円同士の当たり判定 */
export function circlesCollide(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = ax - bx
  const dy = ay - by
  const r = ar + br
  return dx * dx + dy * dy <= r * r
}

/** 敵を倒したときのスコア */
export function scoreFor(kind: EnemyKind): number {
  switch (kind) {
    case 'drone':
      return 100
    case 'weaver':
      return 150
    case 'shooter':
      return 250
    case 'splitter':
      return 200
    case 'dasher':
      return 200
    case 'mini':
      return 50
    case 'boss':
      return 3000
  }
}

/** 難易度スケール。経過秒数に応じて 1.0 からゆるやかに上昇する */
export function difficultyScale(elapsedSec: number): number {
  return 1 + Math.min(elapsedSec / 60, 4) * 0.35
}

/** 選択できる難易度 */
export type Difficulty = 'easy' | 'normal' | 'hard'

export interface DifficultySettings {
  label: string
  /** 出現間隔の倍率（大きいほど出現が少ない） */
  spawnFactor: number
  /** 敵の移動速度の倍率 */
  speedFactor: number
  /** 敵HPの倍率 */
  hpFactor: number
  /** スコア倍率（ランキングの公平性のため難易度で変える） */
  scoreFactor: number
}

/**
 * 難易度ごとの係数。normal は従来バランス（全係数1）。
 * スコアは Easy ×0.8 / Normal ×1.0 / Hard ×1.5。
 */
export const DIFFICULTY_SETTINGS: Record<Difficulty, DifficultySettings> = {
  easy: { label: 'Easy', spawnFactor: 1.35, speedFactor: 0.8, hpFactor: 0.75, scoreFactor: 0.8 },
  normal: { label: 'Normal', spawnFactor: 1, speedFactor: 1, hpFactor: 1, scoreFactor: 1 },
  hard: { label: 'Hard', spawnFactor: 0.75, speedFactor: 1.25, hpFactor: 1.4, scoreFactor: 1.5 },
}

/** 保存された難易度文字列を読み解く。不正値は normal */
/** 保存されたプレイ回数を読み解く。不正値（未保存・負数・非数値）は0 */
export function parsePlayCount(raw: string | null): number {
  if (raw === null) return 0
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

/** 最高到達ウェーブの読み込み。未保存・不正値は0（プレイ回数と同じ丸め方） */
export function parseBestWave(raw: string | null): number {
  return parsePlayCount(raw)
}

export function parseDifficulty(raw: string | null): Difficulty {
  return raw === 'easy' || raw === 'hard' ? raw : 'normal'
}

/** 難易度を考慮したスコア */
export function scoreForDifficulty(kind: EnemyKind, difficulty: Difficulty): number {
  return Math.round(scoreFor(kind) * DIFFICULTY_SETTINGS[difficulty].scoreFactor)
}

/** 難易度を考慮した敵の出現間隔（ミリ秒） */
export function spawnIntervalForDifficulty(elapsedSec: number, difficulty: Difficulty): number {
  return Math.round(spawnIntervalMs(elapsedSec) * DIFFICULTY_SETTINGS[difficulty].spawnFactor)
}

/** 難易度を考慮した敵の最大HP（最低1） */
export function enemyMaxHpForDifficulty(
  kind: EnemyKind,
  elapsedSec: number,
  difficulty: Difficulty,
): number {
  const factor = DIFFICULTY_SETTINGS[difficulty].hpFactor
  const scaled = enemyMaxHp(kind, elapsedSec) * factor
  // 縮小側は切り捨てないと HP2 の敵が Easy でも 2 のままになる
  return Math.max(1, factor < 1 ? Math.floor(scaled) : Math.round(scaled))
}

/** 難易度を考慮したボスの最大HP（最低1） */
export function bossMaxHpForDifficulty(
  bossIndex: number,
  elapsedSec: number,
  difficulty: Difficulty,
): number {
  const factor = DIFFICULTY_SETTINGS[difficulty].hpFactor
  const scaled = bossMaxHp(bossIndex, elapsedSec) * factor
  return Math.max(1, factor < 1 ? Math.floor(scaled) : Math.round(scaled))
}

/** 敵の最大HP（ボス以外） */
export function enemyMaxHp(kind: EnemyKind, elapsedSec: number): number {
  const base = (() => {
    switch (kind) {
      case 'drone':
        return 1
      case 'weaver':
        return 2
      case 'shooter':
        return 5
      case 'splitter':
        return 4
      case 'dasher':
        return 2
      case 'mini':
        return 1
      case 'boss':
        return 1 // ボスは bossMaxHp を使う
    }
  })()
  if (kind === 'drone' || kind === 'mini') return base
  return Math.round(base * (1 + Math.min(elapsedSec / 120, 2) * 0.25))
}

/** ボス（本番障害）の最大HP。出現回数と経過時間で増える */
export function bossMaxHp(bossIndex: number, elapsedSec: number): number {
  return Math.round(120 * Math.pow(1.6, bossIndex) + elapsedSec * 0.5)
}

/** 敵の出現間隔（ミリ秒）。時間とともに短くなるが下限がある */
export function spawnIntervalMs(elapsedSec: number): number {
  const start = 880
  const floor = 300
  const t = Math.min(elapsedSec / 150, 1)
  return Math.round(start + (floor - start) * t)
}

/**
 * 出現する敵タイプを決める。roll は 0..1 の乱数。
 * 序盤は drone 中心、時間が経つと多彩になる。boss と mini はここでは返さない。
 */
export function pickEnemyKind(roll: number, elapsedSec: number): Exclude<EnemyKind, 'boss' | 'mini'> {
  const weaverW = elapsedSec < 10 ? 0 : 0.28
  const shooterW = elapsedSec < 35 ? 0 : 0.18
  const splitterW = elapsedSec < 55 ? 0 : 0.16
  const dasherW = elapsedSec < 25 ? 0 : 0.14
  const droneW = Math.max(1 - weaverW - shooterW - splitterW - dasherW, 0.2)
  const total = droneW + weaverW + shooterW + splitterW + dasherW
  let r = roll * total
  if ((r -= droneW) < 0) return 'drone'
  if ((r -= weaverW) < 0) return 'weaver'
  if ((r -= shooterW) < 0) return 'shooter'
  if ((r -= splitterW) < 0) return 'splitter'
  return 'dasher'
}

/** パワーアップのドロップ判定。roll は 0..1 の乱数 */
export function rollPowerUp(roll: number, kind: EnemyKind): PowerUpKind | null {
  if (kind === 'boss') return 'power' // ボスは確定ドロップ
  if (roll < 0.045) return 'shield'
  if (roll < 0.075) return 'aegis'
  if (roll < 0.16) return 'power'
  if (roll < 0.22) return 'rapid'
  return null
}

/** ショットレベルごとの弾の発射パターン（角度オフセット[deg]と横ずれ） */
export interface BulletSpawn {
  dx: number
  angleDeg: number
}

export function bulletPattern(level: number): BulletSpawn[] {
  const lv = Math.max(1, Math.min(level, 5))
  switch (lv) {
    case 1:
      return [{ dx: 0, angleDeg: 0 }]
    case 2:
      return [
        { dx: -6, angleDeg: 0 },
        { dx: 6, angleDeg: 0 },
      ]
    case 3:
      return [
        { dx: -9, angleDeg: -6 },
        { dx: 0, angleDeg: 0 },
        { dx: 9, angleDeg: 6 },
      ]
    case 4:
      return [
        { dx: -12, angleDeg: -10 },
        { dx: -4, angleDeg: -3 },
        { dx: 4, angleDeg: 3 },
        { dx: 12, angleDeg: 10 },
      ]
    default:
      return [
        { dx: -14, angleDeg: -14 },
        { dx: -7, angleDeg: -6 },
        { dx: 0, angleDeg: 0 },
        { dx: 7, angleDeg: 6 },
        { dx: 14, angleDeg: 14 },
      ]
  }
}

/** ショットレベルごとの連射間隔（ミリ秒）。レベルが上がると速くなる */
export function fireIntervalMs(level: number): number {
  const lv = Math.max(1, Math.min(level, 5))
  return 150 - (lv - 1) * 12
}

/** ラピッドファイアの持続時間（ミリ秒） */
export const RAPID_DURATION_MS = 8000

/** ラピッドファイア中の連射間隔の倍率 */
export const RAPID_INTERVAL_FACTOR = 0.5

/** ラピッドファイアを考慮した連射間隔（ミリ秒）。活性時は間隔が半分になる */
export function effectiveFireIntervalMs(level: number, rapidActive: boolean): number {
  const base = fireIntervalMs(level)
  return rapidActive ? Math.round(base * RAPID_INTERVAL_FACTOR) : base
}

/** シールド強化（一定時間無敵）の持続時間（ミリ秒） */
export const AEGIS_DURATION_MS = 5000

/** シールド強化の残り時間（秒）。終了時刻と現在時刻（ともに経過秒）から求め、切れていれば 0 */
export function aegisRemainingSec(aegisUntil: number, elapsedSec: number): number {
  return Math.max(0, aegisUntil - elapsedSec)
}

/** シールド強化が有効（無敵中）かどうか */
export function isAegisActive(aegisUntil: number, elapsedSec: number): boolean {
  return aegisUntil > elapsedSec
}

/** ウェーブ番号（30秒ごとに +1） */
export function waveFor(elapsedSec: number): number {
  return Math.floor(elapsedSec / 30) + 1
}

/** ボスが出現すべきかどうか。前回ボス撃破（または開始）からの経過で判定する */
export function shouldSpawnBoss(secSinceLastBoss: number, bossActive: boolean): boolean {
  return !bossActive && secSinceLastBoss >= 45
}

/** ハイスコアランキングの最大件数 */
export const MAX_RANKING = 5

/**
 * スコアをランキングに追加する。rank は 1 始まりの順位で、ランク外のときは 0。
 * 0点以下は入らず、元の配列は変更しない。同点は既存の後に入る。
 */
export function addScoreToRanking(
  ranking: number[],
  score: number,
): { ranking: number[]; rank: number } {
  if (!Number.isFinite(score) || score <= 0) return { ranking: [...ranking], rank: 0 }
  // sort は安定ソートのため、追加したスコアは既存の同点の後ろに並ぶ
  const sorted = [...ranking, score].sort((a, b) => b - a)
  const lastIndex = sorted.lastIndexOf(score)
  const rank = lastIndex >= 0 && lastIndex < MAX_RANKING ? lastIndex + 1 : 0
  return { ranking: sorted.slice(0, MAX_RANKING), rank }
}

/**
 * 保存されたランキング文字列を読み解く。壊れた値は捨て、降順の上位5件に整える。
 * 保存がなく、旧形式の最高スコア（legacyBest）だけが残っている場合はそれを引き継ぐ。
 */
export function parseRanking(raw: string | null, legacyBest: number): number[] {
  const fallback = Number.isFinite(legacyBest) && legacyBest > 0 ? [legacyBest] : []
  if (raw === null) return fallback
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return fallback
  }
  if (!Array.isArray(parsed)) return fallback
  const scores = parsed.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)
  if (scores.length === 0) return fallback
  return scores.sort((a, b) => b - a).slice(0, MAX_RANKING)
}

/** ダッシャーが自機をロックオンしてから突進するまでの時間（秒） */
export const DASHER_LOCK_TIME = 0.9

/** ダッシャーの突進速度 */
export const DASHER_DASH_SPEED = 380

/**
 * ダッシャーの突進速度ベクトルを返す。自機の位置へ向かうが、
 * 自機が上にいる場合でも下向き成分を保ち、画面外へ逃げないようにする。
 * 単位ベクトルの段階で y 成分を制限し、その後再正規化することで
 * 突進の速さを常に一定（speed）に保つ。
 */
export function dasherDashVelocity(
  px: number,
  py: number,
  ex: number,
  ey: number,
  speed: number = DASHER_DASH_SPEED,
): { vx: number; vy: number } {
  const dx = px - ex
  const dy = py - ey
  const len = Math.hypot(dx, dy)
  if (len === 0) return { vx: 0, vy: speed }
  const ndx = dx / len
  const ndy = Math.max(dy / len, 0.25)
  const nlen = Math.hypot(ndx, ndy)
  return {
    vx: (ndx / nlen) * speed,
    vy: (ndy / nlen) * speed,
  }
}

/** スコアコピー用テキストの材料 */
export interface ScoreCopyInfo {
  score: number
  /** プレイした難易度（ゲームオーバー画面で変更した難易度ではない） */
  difficulty: Difficulty
  /** ゲームオーバー時点のウェーブ番号 */
  wave: number
  /** ランクインした順位（1始まり、ランク外は 0） */
  rank?: number
  /** 新記録かどうか */
  isNewRecord?: boolean
  /** プレイ時間（秒）。指定したときだけコピーテキストに含める */
  playTimeSec?: number
  /** 敵に命中した自機弾の数。shotsFired と両方指定したときだけコピーテキストに含める */
  shotsHit?: number
  /** 発射した自機弾の数。shotsHit と両方指定したときだけコピーテキストに含める */
  shotsFired?: number
  /** 敵の撃破数。指定したときだけコピーテキストに含める */
  kills?: number
  /** ボス撃破数。指定したときだけ含める */
  bossKills?: number
  /** ボス出現数。bossKills と両方指定したときだけ撃破率を含める */
  bossSpawns?: number
  /** 敵タイプ別の撃破数。1体以上あるときだけ含める */
  killsByKind?: Partial<KillsByKind>
  /** ウェーブ別の撃破数。1体以上あるときだけ含める */
  killsByWave?: Record<number, number>
}

/** 発射数・命中数を表示用に丸める（有限でない値・負数は0、小数は切り捨て、命中は発射以下） */
function normalizeShotCounts(
  shotsHit: number,
  shotsFired: number,
): { hit: number; fired: number } {
  const fired = Number.isFinite(shotsFired) ? Math.max(0, Math.floor(shotsFired)) : 0
  const hitRaw = Number.isFinite(shotsHit) ? Math.max(0, Math.floor(shotsHit)) : 0
  return { hit: Math.min(hitRaw, fired), fired }
}

/**
 * 命中率（命中した自機弾 ÷ 発射した自機弾）を%・小数1桁で表示する。
 * 発射0発のときは `0.0%`。不正値は安全側に丸める。
 */
export function formatHitRate(shotsHit: number, shotsFired: number): string {
  const { hit, fired } = normalizeShotCounts(shotsHit, shotsFired)
  if (fired === 0) return '0.0%'
  return `${((hit / fired) * 100).toFixed(1)}%`
}

/** ボス撃破数・出現数を表示用に丸める（有限でない値・負数は0、小数は切り捨て、撃破は出現以下） */
function normalizeBossCounts(
  bossKills: number,
  bossSpawns: number,
): { kills: number; spawns: number } {
  const spawns = Number.isFinite(bossSpawns) ? Math.max(0, Math.floor(bossSpawns)) : 0
  const killsRaw = Number.isFinite(bossKills) ? Math.max(0, Math.floor(bossKills)) : 0
  return { kills: Math.min(killsRaw, spawns), spawns }
}

/**
 * ボス撃破率（撃破したボス ÷ 出現したボス）を%・小数1桁で表示する。
 * 出現0体のときは `0.0%`。不正値は安全側に丸める。
 */
export function formatBossKillRate(bossKills: number, bossSpawns: number): string {
  const { kills, spawns } = normalizeBossCounts(bossKills, bossSpawns)
  if (spawns === 0) return '0.0%'
  return `${((kills / spawns) * 100).toFixed(1)}%`
}

/** 命中率（%）を0〜100・小数1桁に丸める。不正値は0 */
function normalizeHitRatePercent(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.min(100, Math.round(value * 10) / 10)
}

/** 保存された最高命中率（%）を読み解く。未保存・不正値は0、100超は100 */
export function parseBestHitRate(raw: string | null): number {
  if (raw === null) return 0
  return normalizeHitRatePercent(Number(raw))
}

/**
 * 最高命中率を今回の結果で更新する。下回っても下がらず、
 * 発射0発・不正値のゲームでは更新しない。戻り値は%・小数1桁。
 */
export function updateBestHitRate(prev: number, shotsHit: number, shotsFired: number): number {
  const best = normalizeHitRatePercent(prev)
  const { hit, fired } = normalizeShotCounts(shotsHit, shotsFired)
  if (fired === 0) return best
  return Math.max(best, normalizeHitRatePercent((hit / fired) * 100))
}

/**
 * プレイ時間（秒）を `分:秒` 形式にする。秒は切り捨て、60分以上でも分が増える。
 * 不正値（負数・NaN・無限大）は `0:00` に丸める。
 */
function normalizePlayTimeSec(sec: number): number {
  return Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0
}

/** 保存された総プレイ時間（秒）を読み解く。未保存・不正値は0 */
export function parseTotalPlayTime(raw: string | null): number {
  if (raw === null) return 0
  return normalizePlayTimeSec(Number(raw))
}

/** 総プレイ時間に今回のプレイ時間（秒）を加算する。不正値は0として扱う */
export function addTotalPlayTime(prevSec: number, playTimeSec: number): number {
  return normalizePlayTimeSec(prevSec) + normalizePlayTimeSec(playTimeSec)
}

export function formatPlayTime(sec: number): string {
  const total = normalizePlayTimeSec(sec)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/**
 * ゲームオーバー画面でクリップボードにコピーするテキストを組み立てる。
 * 不正な数値は安全側に丸める（スコアは 0 以上、ウェーブは 1 以上）。
 */
export function buildScoreCopyText(info: ScoreCopyInfo): string {
  const score = Number.isFinite(info.score) ? Math.max(0, Math.floor(info.score)) : 0
  const wave = Number.isFinite(info.wave) ? Math.max(1, Math.floor(info.wave)) : 1
  const lines = [
    'バグ退治シューティング',
    `スコア: ${score.toLocaleString('ja-JP')}点`,
    `難易度: ${DIFFICULTY_SETTINGS[info.difficulty].label}`,
    `ウェーブ: ${wave}`,
  ]
  if (info.playTimeSec !== undefined) {
    lines.push(`プレイ時間: ${formatPlayTime(info.playTimeSec)}`)
  }
  if (info.shotsHit !== undefined && info.shotsFired !== undefined) {
    const { hit, fired } = normalizeShotCounts(info.shotsHit, info.shotsFired)
    lines.push(`命中率: ${formatHitRate(hit, fired)}（${hit}/${fired}発）`)
  }
  if (info.kills !== undefined) {
    const kills = Number.isFinite(info.kills) ? Math.max(0, Math.floor(info.kills)) : 0
    lines.push(`撃破数: ${kills.toLocaleString('ja-JP')}体`)
  }
  if (info.bossKills !== undefined) {
    const bossKills = Number.isFinite(info.bossKills)
      ? Math.max(0, Math.floor(info.bossKills))
      : 0
    lines.push(`ボス撃破数: ${bossKills.toLocaleString('ja-JP')}体`)
  }
  if (info.bossKills !== undefined && info.bossSpawns !== undefined) {
    const { kills, spawns } = normalizeBossCounts(info.bossKills, info.bossSpawns)
    lines.push(`ボス撃破率: ${formatBossKillRate(kills, spawns)}（${kills}/${spawns}体）`)
  }
  if (info.killsByKind !== undefined) {
    const breakdown = formatKillsByKind(info.killsByKind)
    if (breakdown) lines.push(`敵タイプ別撃破数: ${breakdown}`)
  }
  if (info.killsByWave !== undefined) {
    const byWave = formatKillsByWave(info.killsByWave)
    if (byWave) lines.push(`ウェーブ別撃破数: ${byWave}`)
  }
  if (info.rank !== undefined && info.rank >= 1 && info.rank <= MAX_RANKING) {
    lines.push(`ハイスコア ${info.rank}位にランクイン！`)
  }
  if (info.isNewRecord) lines.push('🎉 NEW RECORD!')
  return lines.join('\n')
}
