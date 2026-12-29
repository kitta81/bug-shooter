import { SoundEngine } from './audio'
import {
  WORLD,
  AEGIS_DURATION_MS,
  DASHER_DASH_SPEED,
  DASHER_LOCK_TIME,
  RAPID_DURATION_MS,
  aegisRemainingSec,
  bossMaxHpForDifficulty,
  DIFFICULTY_SETTINGS,
  bulletPattern,
  circlesCollide,
  dasherDashVelocity,
  difficultyScale,
  effectiveFireIntervalMs,
  enemyMaxHpForDifficulty,
  isAegisActive,
  pickEnemyKind,
  rollPowerUp,
  emptyKillsByKind,
  scoreForDifficulty,
  shouldSpawnBoss,
  spawnIntervalForDifficulty,
  waveFor,
  type Difficulty,
  type EnemyKind,
  type KillsByKind,
  type KillsByWave,
  type PowerUpKind,
} from './logic'

export type GamePhase = 'ready' | 'playing' | 'paused' | 'gameover'

export interface HudState {
  score: number
  /** 敵の撃破数（自機弾で倒した敵のみ。体当たりで消えた敵は含まない） */
  kills: number
  /** ボス撃破数（自機弾で倒したボスのみ） */
  bossKills: number
  /** ボス出現数（出現したボスの総数） */
  bossSpawns: number
  lives: number
  power: number
  shield: boolean
  rapid: boolean
  /** シールド強化の残り秒数（切り上げ）。0 のとき無効 */
  aegisSec: number
  wave: number
  bossActive: boolean
  bossHp: number
  bossMaxHp: number
  muted: boolean
}

export interface EngineEvents {
  onHud: (hud: HudState) => void
  onPhase: (phase: GamePhase) => void
  onGameOver: (
    score: number,
    playTimeSec: number,
    shotsHit: number,
    shotsFired: number,
    kills: number,
    bossKills: number,
    killsByKind: KillsByKind,
    bossSpawns: number,
    killsByWave: KillsByWave,
  ) => void
  /** ミュート切り替え（ボタン・Mキー共通）の通知。保存は呼び出し側で行う */
  onMutedChange?: (muted: boolean) => void
}

interface Bullet {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  r: number
}

interface Enemy {
  active: boolean
  kind: EnemyKind
  x: number
  y: number
  vx: number
  vy: number
  r: number
  hp: number
  maxHp: number
  t: number
  phase: number
  baseX: number
  fireT: number
  flash: number
}

interface Particle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
}

interface Floater {
  active: boolean
  x: number
  y: number
  life: number
  text: string
  color: string
}

interface PowerUp {
  active: boolean
  kind: PowerUpKind
  x: number
  y: number
  t: number
}

interface Star {
  x: number
  y: number
  speed: number
  size: number
  alpha: number
}

const MAX_BULLETS = 256
const MAX_EBULLETS = 512
const MAX_ENEMIES = 64
const MAX_PARTICLES = 512
const MAX_FLOATERS = 32
const MAX_POWERUPS = 16

const ENEMY_RADIUS: Record<EnemyKind, number> = {
  drone: 13,
  weaver: 14,
  shooter: 16,
  splitter: 19,
  dasher: 13,
  mini: 8,
  boss: 54,
}

const ENEMY_COLORS: Record<EnemyKind, string> = {
  drone: '#3fb950',
  weaver: '#bc8cff',
  shooter: '#f0883e',
  splitter: '#39c5cf',
  dasher: '#ff7eb6',
  mini: '#7ee787',
  boss: '#f85149',
}

const POWERUP_COLORS: Record<PowerUpKind, string> = {
  power: '#ffd33d',
  shield: '#58a6ff',
  rapid: '#ff7b72',
  aegis: '#a5d6ff',
}

function makePool<T>(n: number, factory: () => T): T[] {
  return Array.from({ length: n }, factory)
}

export class Game {
  readonly sound = new SoundEngine()
  phase: GamePhase = 'ready'

  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private events: EngineEvents
  private raf = 0
  private lastTime = 0
  private destroyed = false

  // ゲーム状態
  private elapsed = 0
  private score = 0
  private shotsFired = 0
  private shotsHit = 0
  private kills = 0
  private bossKills = 0
  private bossSpawns = 0
  private killsByKind: KillsByKind = emptyKillsByKind()
  private killsByWave: KillsByWave = {}
  private lives = 3
  private difficulty: Difficulty = 'normal'
  private power = 1
  private shield = false
  private rapidUntil = 0
  private aegisUntil = 0
  private shake = 0
  private fireCooldown = 0
  private spawnTimer = 0
  private secSinceBoss = 0
  private bossIndex = 0
  private bossRef: Enemy | null = null
  private warnT = 0
  private hudTimer = 0
  private lastHudJson = ''

  // 自機
  private px = WORLD.width / 2
  private py = WORLD.height - 110
  private invulnT = 0

  // 入力
  private keys = new Set<string>()
  private pointerActive = false
  private pointerX = 0
  private pointerY = 0

  // エンティティ（プール）
  private bullets = makePool(MAX_BULLETS, (): Bullet => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, r: 3 }))
  private ebullets = makePool(MAX_EBULLETS, (): Bullet => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, r: 4 }))
  private enemies = makePool(MAX_ENEMIES, (): Enemy => ({
    active: false, kind: 'drone', x: 0, y: 0, vx: 0, vy: 0, r: 10, hp: 1, maxHp: 1, t: 0, phase: 0, baseX: 0, fireT: 0, flash: 0,
  }))
  private particles = makePool(MAX_PARTICLES, (): Particle => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#fff',
  }))
  private floaters = makePool(MAX_FLOATERS, (): Floater => ({ active: false, x: 0, y: 0, life: 0, text: '', color: '#fff' }))
  private powerups = makePool(MAX_POWERUPS, (): PowerUp => ({ active: false, kind: 'power', x: 0, y: 0, t: 0 }))
  private stars: Star[] = []
  private codeTile: HTMLCanvasElement | null = null
  private codeScroll = 0

  constructor(canvas: HTMLCanvasElement, events: EngineEvents, initialMuted = false) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')
    this.ctx = ctx
    this.events = events
    // AudioContext生成前でも状態だけ先に反映する（生成時のゲインにも効く）
    this.sound.setMuted(initialMuted)
    this.initStars()
    this.buildCodeTile()
    this.bindInput()
    this.lastTime = performance.now()
    const loop = (now: number) => {
      if (this.destroyed) return
      const dt = Math.min((now - this.lastTime) / 1000, 0.033)
      this.lastTime = now
      if (this.phase === 'playing') this.update(dt)
      this.draw()
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  destroy() {
    this.destroyed = true
    cancelAnimationFrame(this.raf)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    document.removeEventListener('visibilitychange', this.onVisibility)
  }

  unlockAudio() {
    this.sound.ensureContext()
  }

  startGame(difficulty: Difficulty = 'normal') {
    this.difficulty = difficulty
    this.elapsed = 0
    this.score = 0
    this.shotsFired = 0
    this.shotsHit = 0
    this.kills = 0
    this.bossKills = 0
    this.bossSpawns = 0
    this.killsByKind = emptyKillsByKind()
    this.killsByWave = {}
    this.lives = 3
    this.power = 1
    this.shield = false
    this.rapidUntil = 0
    this.aegisUntil = 0
    this.shake = 0
    this.fireCooldown = 0
    this.spawnTimer = 0.4
    this.secSinceBoss = 0
    this.bossIndex = 0
    this.bossRef = null
    this.warnT = 0
    this.px = WORLD.width / 2
    this.py = WORLD.height - 110
    this.invulnT = 0
    for (const b of this.bullets) b.active = false
    for (const b of this.ebullets) b.active = false
    for (const e of this.enemies) e.active = false
    for (const p of this.particles) p.active = false
    for (const f of this.floaters) f.active = false
    for (const p of this.powerups) p.active = false
    this.lastHudJson = ''
    this.setPhase('playing')
    this.pushHud(true)
  }

  togglePause() {
    if (this.phase === 'playing') {
      this.setPhase('paused')
    } else if (this.phase === 'paused') {
      this.setPhase('playing')
    }
  }

  toggleMute() {
    this.sound.ensureContext()
    this.sound.setMuted(!this.sound.muted)
    this.events.onMutedChange?.(this.sound.muted)
    this.pushHud(true)
  }

  quitToTitle() {
    for (const b of this.bullets) b.active = false
    for (const b of this.ebullets) b.active = false
    for (const e of this.enemies) e.active = false
    for (const p of this.particles) p.active = false
    for (const f of this.floaters) f.active = false
    for (const p of this.powerups) p.active = false
    this.bossRef = null
    this.warnT = 0
    this.setPhase('ready')
  }

  // ---------- 入力 ----------

  private onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase()
    if (k === 'p' || k === 'escape') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        e.preventDefault()
        this.togglePause()
      }
      return
    }
    if (k === 'm') {
      this.toggleMute()
      return
    }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault()
    this.keys.add(k)
  }

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase())
  }

  private onVisibility = () => {
    if (document.hidden && this.phase === 'playing') this.setPhase('paused')
  }

  private bindInput() {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    document.addEventListener('visibilitychange', this.onVisibility)

    const toWorld = (clientX: number, clientY: number) => {
      const rect = this.canvas.getBoundingClientRect()
      return {
        x: ((clientX - rect.left) / rect.width) * WORLD.width,
        y: ((clientY - rect.top) / rect.height) * WORLD.height,
      }
    }
    this.canvas.addEventListener('pointerdown', (e) => {
      const p = toWorld(e.clientX, e.clientY)
      this.pointerActive = true
      this.pointerX = p.x
      this.pointerY = p.y
      this.canvas.setPointerCapture(e.pointerId)
    })
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.pointerActive) return
      const p = toWorld(e.clientX, e.clientY)
      this.pointerX = p.x
      this.pointerY = p.y
    })
    const release = () => {
      this.pointerActive = false
    }
    this.canvas.addEventListener('pointerup', release)
    this.canvas.addEventListener('pointercancel', release)
  }

  private setPhase(phase: GamePhase) {
    this.phase = phase
    this.events.onPhase(phase)
  }

  // ---------- スポーン ----------

  private spawnEnemy(kind: EnemyKind, x?: number, y?: number): Enemy | null {
    const e = this.enemies.find((en) => !en.active)
    if (!e) return null
    e.active = true
    e.kind = kind
    e.x = x ?? 30 + Math.random() * (WORLD.width - 60)
    e.y = y ?? -30
    e.baseX = e.x
    e.vx = 0
    e.vy = 0
    e.r = ENEMY_RADIUS[kind]
    e.maxHp =
      kind === 'boss'
        ? bossMaxHpForDifficulty(this.bossIndex, this.elapsed, this.difficulty)
        : enemyMaxHpForDifficulty(kind, this.elapsed, this.difficulty)
    e.hp = e.maxHp
    e.t = 0
    e.phase = Math.random() * Math.PI * 2
    e.fireT = 1 + Math.random()
    e.flash = 0
    return e
  }

  private spawnBoss() {
    const boss = this.spawnEnemy('boss', WORLD.width / 2, -70)
    if (boss) {
      this.bossSpawns += 1
      this.bossRef = boss
      this.warnT = 2.2
      this.sound.bossWarning()
    }
  }

  private fireEnemyBullet(x: number, y: number, angle: number, speed: number) {
    const b = this.ebullets.find((eb) => !eb.active)
    if (!b) return
    b.active = true
    b.x = x
    b.y = y
    b.vx = Math.cos(angle) * speed
    b.vy = Math.sin(angle) * speed
    b.r = 4
  }

  private dropPowerUp(x: number, y: number, kind: PowerUpKind) {
    const p = this.powerups.find((pu) => !pu.active)
    if (!p) return
    p.active = true
    p.kind = kind
    p.x = x
    p.y = y
    p.t = 0
  }

  private explode(x: number, y: number, color: string, count: number, speed: number, size = 3) {
    for (let i = 0; i < count; i++) {
      const p = this.particles.find((pt) => !pt.active)
      if (!p) return
      const a = Math.random() * Math.PI * 2
      const s = (0.3 + Math.random() * 0.7) * speed
      p.active = true
      p.x = x
      p.y = y
      p.vx = Math.cos(a) * s
      p.vy = Math.sin(a) * s
      p.maxLife = 0.35 + Math.random() * 0.45
      p.life = p.maxLife
      p.size = 1 + Math.random() * size
      p.color = color
    }
  }

  private addFloater(x: number, y: number, text: string, color: string) {
    const f = this.floaters.find((fl) => !fl.active)
    if (!f) return
    f.active = true
    f.x = x
    f.y = y
    f.life = 0.8
    f.text = text
    f.color = color
  }

  // ---------- 更新 ----------

  private update(dt: number) {
    this.elapsed += dt
    const diff = difficultyScale(this.elapsed) * DIFFICULTY_SETTINGS[this.difficulty].speedFactor
    this.codeScroll += dt * 14
    for (const s of this.stars) {
      s.y += s.speed * dt * (1 + this.elapsed * 0.002)
      if (s.y > WORLD.height + 2) {
        s.y = -2
        s.x = Math.random() * WORLD.width
      }
    }
    if (this.warnT > 0) this.warnT -= dt
    if (this.invulnT > 0) this.invulnT -= dt
    this.shake *= Math.pow(0.001, dt) // 急速に減衰
    if (this.shake < 0.05) this.shake = 0

    this.updatePlayer(dt)
    this.updateSpawning(dt, diff)
    this.updateEnemies(dt, diff)
    this.updateBullets(dt)
    this.updatePowerUps(dt)
    this.updateParticles(dt)
    this.checkCollisions()

    this.hudTimer += dt
    if (this.hudTimer > 0.1) {
      this.hudTimer = 0
      this.pushHud(false)
    }
  }

  private updatePlayer(dt: number) {
    const speed = 350
    let mx = 0
    let my = 0
    if (this.keys.has('arrowleft') || this.keys.has('a')) mx -= 1
    if (this.keys.has('arrowright') || this.keys.has('d')) mx += 1
    if (this.keys.has('arrowup') || this.keys.has('w')) my -= 1
    if (this.keys.has('arrowdown') || this.keys.has('s')) my += 1
    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my)
      this.px += (mx / len) * speed * dt
      this.py += (my / len) * speed * dt
      this.pointerActive = false
    } else if (this.pointerActive) {
      const t = Math.min(1, dt * 20)
      this.px += (this.pointerX - this.px) * t
      this.py += (this.pointerY - 14 - this.py) * t
    }
    this.px = Math.max(16, Math.min(WORLD.width - 16, this.px))
    this.py = Math.max(30, Math.min(WORLD.height - 20, this.py))

    // 自動連射
    this.fireCooldown -= dt * 1000
    if (this.fireCooldown <= 0) {
      this.fireCooldown = effectiveFireIntervalMs(this.power, this.rapidUntil > this.elapsed)
      for (const spawn of bulletPattern(this.power)) {
        const b = this.bullets.find((bb) => !bb.active)
        if (!b) break
        const rad = (spawn.angleDeg * Math.PI) / 180
        const bulletSpeed = 560
        b.active = true
        b.x = this.px + spawn.dx
        b.y = this.py - 16
        b.vx = Math.sin(rad) * bulletSpeed
        b.vy = -Math.cos(rad) * bulletSpeed
        b.r = 3
        this.shotsFired += 1
      }
      this.sound.shoot()
    }
  }

  private updateSpawning(dt: number, diff: number) {
    this.secSinceBoss += dt
    const bossActive = this.bossRef?.active ?? false
    if (shouldSpawnBoss(this.secSinceBoss, bossActive)) {
      this.spawnBoss()
      this.secSinceBoss = 0
    }
    this.spawnTimer -= dt * 1000
    if (this.spawnTimer <= 0) {
      const base = spawnIntervalForDifficulty(this.elapsed, this.difficulty)
      this.spawnTimer = bossActive ? base * 2.4 : base
      const kind = pickEnemyKind(Math.random(), this.elapsed)
      const e = this.spawnEnemy(kind)
      if (e && kind === 'shooter') e.vy = 0 // shooter は自前で動く
      void diff
    }
  }

  private updateEnemies(dt: number, diff: number) {
    const speedFactor = DIFFICULTY_SETTINGS[this.difficulty].speedFactor
    for (const e of this.enemies) {
      if (!e.active) continue
      e.t += dt
      if (e.flash > 0) e.flash -= dt
      switch (e.kind) {
        case 'drone':
          e.y += 100 * diff * dt
          break
        case 'weaver':
          e.y += 85 * diff * dt
          e.x = e.baseX + Math.sin(e.t * 3 + e.phase) * 48
          break
        case 'mini':
          e.x += e.vx * dt
          e.y += e.vy * dt
          break
        case 'splitter':
          e.y += 68 * diff * dt
          e.x = e.baseX + Math.sin(e.t * 1.6 + e.phase) * 22
          break
        case 'dasher': {
          if (e.t < DASHER_LOCK_TIME) {
            // ロックオン中はゆっくり降下
            e.y += 95 * diff * dt
          } else if (e.fireT > 0) {
            // 自機の位置へ突進方向を固定（fireT を突進済みフラグとして使う）
            const v = dasherDashVelocity(this.px, this.py, e.x, e.y, DASHER_DASH_SPEED * speedFactor)
            e.vx = v.vx
            e.vy = v.vy
            e.fireT = 0
            e.flash = 0.12
          } else {
            e.x += e.vx * dt
            e.y += e.vy * dt
          }
          break
        }
        case 'shooter': {
          if (e.t < 1.6) {
            e.y += 120 * speedFactor * dt
          } else if (e.t < 7) {
            e.x = e.baseX + Math.sin(e.t * 0.9 + e.phase) * 60
            e.fireT -= dt
            if (e.fireT <= 0) {
              e.fireT = Math.max(0.9, 1.7 - this.elapsed / 300)
              const ang = Math.atan2(this.py - e.y, this.px - e.x)
              this.fireEnemyBullet(e.x, e.y + 12, ang, 195)
            }
          } else {
            e.y += 170 * speedFactor * dt
          }
          break
        }
        case 'boss': {
          if (e.y < 108) {
            e.y += 58 * speedFactor * dt
          } else {
            e.x = WORLD.width / 2 + Math.sin(e.t * 0.65) * 138
            e.y = 108 + Math.sin(e.t * 1.25) * 16
            this.updateBossAttacks(e, dt)
          }
          break
        }
      }
      if (e.y > WORLD.height + 70 || e.x < -80 || e.x > WORLD.width + 80) {
        e.active = false
        if (e === this.bossRef) this.bossRef = null
      }
    }
  }

  private bossPatternT = 0
  private bossAttackT = 0
  private bossSpawnT = 0

  private updateBossAttacks(boss: Enemy, dt: number) {
    this.bossPatternT += dt
    this.bossAttackT += dt
    this.bossSpawnT += dt
    const pattern = Math.floor(this.bossPatternT / 2.6) % 3
    const angToPlayer = Math.atan2(this.py - boss.y, this.px - boss.x)
    if (pattern === 0 && this.bossAttackT > 0.5) {
      this.bossAttackT = 0
      this.fireEnemyBullet(boss.x, boss.y + 34, angToPlayer, 215)
    } else if (pattern === 1 && this.bossAttackT > 0.95) {
      this.bossAttackT = 0
      const offset = this.bossPatternT * 0.7
      for (let i = 0; i < 14; i++) {
        this.fireEnemyBullet(boss.x, boss.y + 10, offset + (i / 14) * Math.PI * 2, 128)
      }
    } else if (pattern === 2 && this.bossAttackT > 0.75) {
      this.bossAttackT = 0
      for (let i = -2; i <= 2; i++) {
        this.fireEnemyBullet(boss.x, boss.y + 34, angToPlayer + i * 0.16, 185)
      }
    }
    if (this.bossSpawnT > 4.2) {
      this.bossSpawnT = 0
      const alive = this.enemies.filter((e) => e.active && e.kind !== 'boss').length
      if (alive < 5) {
        this.spawnEnemy('drone', boss.x - 60, boss.y + 20)
        this.spawnEnemy('drone', boss.x + 60, boss.y + 20)
      }
    }
  }

  private updateBullets(dt: number) {
    for (const b of this.bullets) {
      if (!b.active) continue
      b.x += b.vx * dt
      b.y += b.vy * dt
      if (b.y < -20 || b.x < -20 || b.x > WORLD.width + 20) b.active = false
    }
    for (const b of this.ebullets) {
      if (!b.active) continue
      b.x += b.vx * dt
      b.y += b.vy * dt
      if (b.y < -20 || b.y > WORLD.height + 20 || b.x < -20 || b.x > WORLD.width + 20) b.active = false
    }
  }

  private updatePowerUps(dt: number) {
    for (const p of this.powerups) {
      if (!p.active) continue
      p.t += dt
      const dx = this.px - p.x
      const dy = this.py - p.y
      const dist = Math.hypot(dx, dy)
      if (dist < 78) {
        p.x += (dx / dist) * 260 * dt
        p.y += (dy / dist) * 260 * dt
      } else {
        p.y += 105 * dt
        p.x += Math.sin(p.t * 3) * 18 * dt
      }
      if (p.y > WORLD.height + 24) p.active = false
    }
  }

  private updateParticles(dt: number) {
    for (const p of this.particles) {
      if (!p.active) continue
      p.life -= dt
      if (p.life <= 0) {
        p.active = false
        continue
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= Math.pow(0.02, dt)
      p.vy *= Math.pow(0.02, dt)
    }
    for (const f of this.floaters) {
      if (!f.active) continue
      f.life -= dt
      f.y -= 44 * dt
      if (f.life <= 0) f.active = false
    }
  }

  // ---------- 当たり判定 ----------

  private checkCollisions() {
    // 自機弾 × 敵
    for (const b of this.bullets) {
      if (!b.active) continue
      for (const e of this.enemies) {
        if (!e.active) continue
        if (circlesCollide(b.x, b.y, b.r + 2, e.x, e.y, e.r)) {
          b.active = false
          this.shotsHit += 1
          e.hp -= 1
          e.flash = 0.07
          if (e.hp <= 0) this.killEnemy(e)
          break
        }
      }
    }
    // シールド強化中は敵弾・敵接触ともすり抜けてダメージを受けない
    if (this.invulnT <= 0 && !isAegisActive(this.aegisUntil, this.elapsed)) {
      // 敵弾 × 自機
      for (const b of this.ebullets) {
        if (!b.active) continue
        if (circlesCollide(b.x, b.y, b.r, this.px, this.py, 11)) {
          b.active = false
          this.hitPlayer()
          return
        }
      }
      // 敵本体 × 自機
      for (const e of this.enemies) {
        if (!e.active) continue
        if (circlesCollide(e.x, e.y, e.r - 2, this.px, this.py, 12)) {
          if (e.kind !== 'boss') {
            this.killEnemy(e, false)
          }
          this.hitPlayer()
          return
        }
      }
    }
    // パワーアップ × 自機
    for (const p of this.powerups) {
      if (!p.active) continue
      if (circlesCollide(p.x, p.y, 13, this.px, this.py, 20)) {
        p.active = false
        this.collectPowerUp(p.kind)
      }
    }
  }

  private killEnemy(e: Enemy, awardScore = true) {
    e.active = false
    // 撃破数は自機弾で倒したとき（スコア加算時）だけ数える。体当たりは含まない
    if (awardScore) {
      this.kills += 1
      this.killsByKind[e.kind] += 1
      const wave = waveFor(this.elapsed)
      this.killsByWave[wave] = (this.killsByWave[wave] ?? 0) + 1
    }
    const color = ENEMY_COLORS[e.kind]
    if (e.kind === 'boss') {
      if (awardScore) this.bossKills += 1
      this.bossRef = null
      this.bossIndex += 1
      this.secSinceBoss = 0
      this.shake = Math.min(this.shake + 16, 20)
      this.explode(e.x, e.y, color, 70, 320, 4)
      this.explode(e.x, e.y, '#ffd33d', 40, 240, 3)
      this.explode(e.x, e.y, '#f0f6fc', 24, 180, 2)
      this.sound.bossDown()
      if (awardScore) {
        const bossScore = scoreForDifficulty('boss', this.difficulty)
        this.score += bossScore
        this.addFloater(e.x, e.y, `+${bossScore}`, '#ffd33d')
      }
      this.dropPowerUp(e.x, e.y, 'power')
      return
    }
    this.explode(e.x, e.y, color, e.kind === 'splitter' ? 22 : 13, 190)
    this.sound.enemyDown()
    if (e.kind === 'splitter') {
      for (const dir of [-1, 1]) {
        const mini = this.spawnEnemy('mini', e.x + dir * 10, e.y)
        if (mini) {
          const speedFactor = DIFFICULTY_SETTINGS[this.difficulty].speedFactor
          mini.vx = dir * 65 * speedFactor
          mini.vy = 150 * speedFactor
        }
      }
    }
    if (awardScore) {
      const s = scoreForDifficulty(e.kind, this.difficulty)
      this.score += s
      this.addFloater(e.x, e.y - 6, `+${s}`, '#f0f6fc')
      const drop = rollPowerUp(Math.random(), e.kind)
      if (drop) this.dropPowerUp(e.x, e.y, drop)
    }
  }

  private hitPlayer() {
    if (this.shield) {
      this.shield = false
      this.invulnT = 1.2
      this.sound.shieldBreak()
      this.explode(this.px, this.py, '#58a6ff', 18, 200, 2)
      this.addFloater(this.px, this.py - 26, 'カバレッジで防御!', '#58a6ff')
      this.pushHud(true)
      return
    }
    this.lives -= 1
    this.power = Math.max(1, this.power - 1)
    this.invulnT = 2.5
    this.shake = Math.min(this.shake + 13, 18)
    this.explode(this.px, this.py, '#58a6ff', 34, 280, 3)
    this.explode(this.px, this.py, '#ffd33d', 16, 200, 2)
    this.sound.playerHit()
    this.pushHud(true)
    if (this.lives <= 0) {
      this.setPhase('gameover')
      this.sound.gameOver()
      this.events.onGameOver(
        this.score,
        this.elapsed,
        this.shotsHit,
        this.shotsFired,
        this.kills,
        this.bossKills,
        { ...this.killsByKind },
        this.bossSpawns,
        { ...this.killsByWave },
      )
    }
  }

  private collectPowerUp(kind: PowerUpKind) {
    if (kind === 'power') {
      if (this.power < 5) {
        this.power += 1
        this.addFloater(this.px, this.py - 28, 'ショット強化!', '#ffd33d')
      } else {
        this.score += 500
        this.addFloater(this.px, this.py - 28, '+500', '#ffd33d')
      }
      this.sound.powerUp()
    } else if (kind === 'rapid') {
      this.rapidUntil = this.elapsed + RAPID_DURATION_MS / 1000
      this.addFloater(this.px, this.py - 28, 'ラピッドファイア!', '#ff7b72')
      this.sound.powerUp()
    } else if (kind === 'aegis') {
      this.aegisUntil = this.elapsed + AEGIS_DURATION_MS / 1000
      this.addFloater(this.px, this.py - 28, 'シールド強化! 無敵', '#a5d6ff')
      this.sound.shieldUp()
    } else {
      this.shield = true
      this.addFloater(this.px, this.py - 28, 'テストカバレッジ展開', '#58a6ff')
      this.sound.shieldUp()
    }
    this.pushHud(true)
  }

  private pushHud(force: boolean) {
    const hud: HudState = {
      score: this.score,
      kills: this.kills,
      bossKills: this.bossKills,
      bossSpawns: this.bossSpawns,
      lives: Math.max(0, this.lives),
      power: this.power,
      shield: this.shield,
      rapid: this.rapidUntil > this.elapsed,
      aegisSec: Math.ceil(aegisRemainingSec(this.aegisUntil, this.elapsed)),
      wave: waveFor(this.elapsed),
      bossActive: this.bossRef?.active ?? false,
      bossHp: this.bossRef ? Math.max(0, this.bossRef.hp) : 0,
      bossMaxHp: this.bossRef ? this.bossRef.maxHp : 0,
      muted: this.sound.muted,
    }
    const json = JSON.stringify(hud)
    if (force || json !== this.lastHudJson) {
      this.lastHudJson = json
      this.events.onHud(hud)
    }
  }

  // ---------- 描画 ----------

  private initStars() {
    this.stars = Array.from({ length: 90 }, (_, i) => ({
      x: Math.random() * WORLD.width,
      y: Math.random() * WORLD.height,
      speed: 22 + (i % 3) * 30 + Math.random() * 18,
      size: 1 + (i % 3) * 0.7,
      alpha: 0.25 + (i % 3) * 0.25,
    }))
  }

  private buildCodeTile() {
    const tile = document.createElement('canvas')
    tile.width = WORLD.width
    tile.height = WORLD.height
    const c = tile.getContext('2d')
    if (!c) return
    const lines = [
      'function fix(bug) {',
      '  if (bug.isCritical) deploy.hotfix()',
      '  return test.coverage++',
      'const ship = new Debugger()',
      'while (bugs.length) shoot()',
      'try { release() } catch (e) {}',
      'git commit -m "fix: 本番障害"',
      'await ci.run({ coverage: 100 })',
      'import { shield } from "./test"',
      'export const score = () => win',
    ]
    c.font = '12px ui-monospace, monospace'
    for (let i = 0; i < 46; i++) {
      const x = Math.random() * (WORLD.width - 190)
      const y = Math.random() * WORLD.height
      c.fillStyle = i % 3 === 0 ? 'rgba(63,185,80,0.10)' : 'rgba(88,166,255,0.08)'
      c.fillText(lines[i % lines.length], x, y)
    }
    this.codeTile = tile
  }

  private draw() {
    const { ctx } = this
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const cw = WORLD.width * dpr
    const ch = WORLD.height * dpr
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw
      this.canvas.height = ch
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#0d1117'
    ctx.fillRect(0, 0, WORLD.width, WORLD.height)

    // コード背景（スクロール）
    if (this.codeTile) {
      const off = this.codeScroll % WORLD.height
      ctx.drawImage(this.codeTile, 0, off - WORLD.height)
      ctx.drawImage(this.codeTile, 0, off)
    }
    // 星空
    for (const s of this.stars) {
      ctx.globalAlpha = s.alpha
      ctx.fillStyle = '#c9d1d9'
      ctx.fillRect(s.x, s.y, s.size, s.size)
    }
    ctx.globalAlpha = 1

    ctx.save()
    if (this.shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake)
    }

    for (const p of this.powerups) if (p.active) this.drawPowerUp(p)
    for (const e of this.enemies) if (e.active) this.drawEnemy(e)
    for (const b of this.ebullets) {
      if (!b.active) continue
      ctx.fillStyle = '#ff7b72'
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.r + 2.5, 0, Math.PI * 2)
      ctx.globalAlpha = 0.3
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.fillStyle = '#ffa198'
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      ctx.fill()
    }
    for (const b of this.bullets) {
      if (!b.active) continue
      ctx.fillStyle = '#a5d6ff'
      ctx.beginPath()
      ctx.ellipse(b.x, b.y, 2.6, 7, Math.atan2(b.vy, b.vx) + Math.PI / 2, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#f0f6fc'
      ctx.beginPath()
      ctx.ellipse(b.x, b.y, 1.2, 3.6, Math.atan2(b.vy, b.vx) + Math.PI / 2, 0, Math.PI * 2)
      ctx.fill()
    }
    for (const p of this.particles) {
      if (!p.active) continue
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife)
      ctx.fillStyle = p.color
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
    }
    ctx.globalAlpha = 1

    if (this.phase !== 'gameover') this.drawPlayer()

    for (const f of this.floaters) {
      if (!f.active) continue
      ctx.globalAlpha = Math.min(1, f.life / 0.4)
      ctx.fillStyle = f.color
      ctx.font = 'bold 13px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(f.text, f.x, f.y)
    }
    ctx.globalAlpha = 1
    ctx.restore()

    if (this.warnT > 0 && Math.floor(this.warnT * 4) % 2 === 0) {
      ctx.fillStyle = 'rgba(248,81,73,0.92)'
      ctx.font = 'bold 21px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText('⚠ WARNING ⚠', WORLD.width / 2, 200)
      ctx.font = 'bold 15px ui-monospace, monospace'
      ctx.fillText('本番障害 接近中', WORLD.width / 2, 226)
    }
  }

  private drawPlayer() {
    const { ctx } = this
    if (this.invulnT > 0 && Math.floor(this.invulnT * 12) % 2 === 0 && this.phase === 'playing') {
      // 無敵中は点滅（描画を間引く）が、シールド表示だけは出す
    } else {
      const flicker = 0.8 + Math.random() * 0.5
      ctx.save()
      ctx.translate(this.px, this.py)
      // エンジン炎
      ctx.fillStyle = '#f0883e'
      ctx.beginPath()
      ctx.moveTo(-4.5, 14)
      ctx.lineTo(0, 14 + 10 * flicker)
      ctx.lineTo(4.5, 14)
      ctx.closePath()
      ctx.fill()
      // 翼
      ctx.fillStyle = '#1f6feb'
      ctx.beginPath()
      ctx.moveTo(-4, 2)
      ctx.lineTo(-16, 14)
      ctx.lineTo(-5, 14)
      ctx.closePath()
      ctx.moveTo(4, 2)
      ctx.lineTo(16, 14)
      ctx.lineTo(5, 14)
      ctx.closePath()
      ctx.fill()
      // 本体
      ctx.fillStyle = '#58a6ff'
      ctx.beginPath()
      ctx.moveTo(0, -18)
      ctx.lineTo(6, 6)
      ctx.lineTo(4, 14)
      ctx.lineTo(-4, 14)
      ctx.lineTo(-6, 6)
      ctx.closePath()
      ctx.fill()
      // コックピット
      ctx.fillStyle = '#a5d6ff'
      ctx.beginPath()
      ctx.ellipse(0, -5, 2.8, 6, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    if (this.shield) {
      ctx.strokeStyle = 'rgba(88,166,255,0.75)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(this.px, this.py, 24 + Math.sin(this.elapsed * 5) * 2, 0, Math.PI * 2)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(88,166,255,0.25)'
      ctx.beginPath()
      ctx.arc(this.px, this.py, 28 + Math.sin(this.elapsed * 5) * 2, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (isAegisActive(this.aegisUntil, this.elapsed)) {
      // シールド強化中は二重の明るいリングで無敵状態を示す
      const pulse = Math.sin(this.elapsed * 8) * 2
      ctx.strokeStyle = 'rgba(165,214,255,0.95)'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(this.px, this.py, 32 + pulse, 0, Math.PI * 2)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(165,214,255,0.45)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(this.px, this.py, 37 + pulse, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  private drawEnemy(e: Enemy) {
    const { ctx } = this
    const color = e.flash > 0 ? '#ffffff' : ENEMY_COLORS[e.kind]
    const dark = '#0d1117'
    ctx.save()
    ctx.translate(e.x, e.y)
    const legSwing = Math.sin(e.t * 14 + e.phase) * 0.35
    // 脚（6本）
    ctx.strokeStyle = color
    ctx.lineWidth = e.kind === 'boss' ? 4 : 2
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const ly = -e.r * 0.4 + i * e.r * 0.4
        const bend = legSwing * (i % 2 === 0 ? 1 : -1) * e.r * 0.4
        ctx.beginPath()
        ctx.moveTo(side * e.r * 0.8, ly)
        ctx.lineTo(side * (e.r + 7), ly + 3 + bend)
        ctx.stroke()
      }
    }
    // 体
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(0, 0, e.r, e.r * 1.12, 0, 0, Math.PI * 2)
    ctx.fill()
    // 背中の分割線
    ctx.strokeStyle = 'rgba(13,17,23,0.55)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, -e.r * 1.05)
    ctx.lineTo(0, e.r * 1.05)
    ctx.stroke()
    if (e.kind === 'splitter') {
      ctx.beginPath()
      ctx.moveTo(-e.r * 0.85, 0)
      ctx.lineTo(e.r * 0.85, 0)
      ctx.stroke()
    }
    if (e.kind === 'dasher') {
      // レーシングストライプ
      ctx.strokeStyle = 'rgba(240,246,252,0.85)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(-e.r * 0.4, -e.r * 0.85)
      ctx.lineTo(-e.r * 0.4, e.r * 0.85)
      ctx.moveTo(e.r * 0.4, -e.r * 0.85)
      ctx.lineTo(e.r * 0.4, e.r * 0.85)
      ctx.stroke()
    }
    // 頭
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(0, e.r * 0.92, e.r * 0.52, 0, Math.PI * 2)
    ctx.fill()
    // 触角
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.moveTo(-e.r * 0.25, e.r * 1.2)
    ctx.lineTo(-e.r * 0.5, e.r * 1.55)
    ctx.moveTo(e.r * 0.25, e.r * 1.2)
    ctx.lineTo(e.r * 0.5, e.r * 1.55)
    ctx.stroke()
    // 目（怒り目）
    ctx.fillStyle = dark
    const eyeY = e.r * 0.95
    ctx.beginPath()
    ctx.arc(-e.r * 0.22, eyeY, Math.max(1.8, e.r * 0.11), 0, Math.PI * 2)
    ctx.arc(e.r * 0.22, eyeY, Math.max(1.8, e.r * 0.11), 0, Math.PI * 2)
    ctx.fill()
    if (e.kind === 'shooter') {
      // 砲台
      ctx.fillStyle = '#0d1117'
      ctx.fillRect(-3, e.r * 0.9, 6, 10)
      ctx.fillStyle = '#ffd33d'
      ctx.fillRect(-1.5, e.r * 0.9 + 7, 3, 3)
    }
    if (e.kind === 'boss') {
      // 角
      ctx.strokeStyle = '#ffd33d'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.moveTo(-e.r * 0.6, -e.r * 0.8)
      ctx.lineTo(-e.r * 0.95, -e.r * 1.35)
      ctx.moveTo(e.r * 0.6, -e.r * 0.8)
      ctx.lineTo(e.r * 0.95, -e.r * 1.35)
      ctx.stroke()
      // コア
      ctx.fillStyle = '#ffd33d'
      ctx.beginPath()
      ctx.arc(0, -e.r * 0.15, e.r * 0.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = dark
      ctx.beginPath()
      ctx.arc(0, -e.r * 0.15, e.r * 0.09, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
    // 非ボスのHPバー（傷ついたときだけ）
    if (e.kind !== 'boss' && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(240,246,252,0.25)'
      ctx.fillRect(e.x - e.r, e.y - e.r - 10, e.r * 2, 3)
      ctx.fillStyle = '#3fb950'
      ctx.fillRect(e.x - e.r, e.y - e.r - 10, e.r * 2 * (e.hp / e.maxHp), 3)
    }
  }

  private drawPowerUp(p: PowerUp) {
    const { ctx } = this
    const bob = Math.sin(p.t * 4) * 3
    ctx.save()
    ctx.translate(p.x, p.y + bob)
    const color = POWERUP_COLORS[p.kind]
    ctx.strokeStyle = color
    ctx.globalAlpha = 0.55 + Math.sin(p.t * 6) * 0.25
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, 15, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
    ctx.fillStyle = 'rgba(13,17,23,0.9)'
    ctx.beginPath()
    ctx.arc(0, 0, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = color
    ctx.stroke()
    ctx.fillStyle = color
    if (p.kind === 'power') {
      // 稲妻
      ctx.beginPath()
      ctx.moveTo(2, -8)
      ctx.lineTo(-4, 1)
      ctx.lineTo(0, 1)
      ctx.lineTo(-2, 8)
      ctx.lineTo(4, -1)
      ctx.lineTo(0, -1)
      ctx.closePath()
      ctx.fill()
    } else if (p.kind === 'rapid') {
      // 高速を示す二重の山形（>>）
      ctx.strokeStyle = color
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.moveTo(-6, -6)
      ctx.lineTo(-1, 0)
      ctx.lineTo(-6, 6)
      ctx.moveTo(-1, -6)
      ctx.lineTo(4, 0)
      ctx.lineTo(-1, 6)
      ctx.stroke()
    } else if (p.kind === 'aegis') {
      // 二重シールド（外側は輪郭、内側は塗り）で強化版を示す
      ctx.strokeStyle = color
      ctx.lineWidth = 1.8
      ctx.beginPath()
      ctx.moveTo(0, -9)
      ctx.lineTo(7, -6.5)
      ctx.lineTo(7, 1)
      ctx.quadraticCurveTo(7, 7.5, 0, 9.5)
      ctx.quadraticCurveTo(-7, 7.5, -7, 1)
      ctx.lineTo(-7, -6.5)
      ctx.closePath()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, -5.5)
      ctx.lineTo(4, -4)
      ctx.lineTo(4, 0.5)
      ctx.quadraticCurveTo(4, 4.5, 0, 6)
      ctx.quadraticCurveTo(-4, 4.5, -4, 0.5)
      ctx.lineTo(-4, -4)
      ctx.closePath()
      ctx.fill()
    } else {
      // シールド＋チェック
      ctx.beginPath()
      ctx.moveTo(0, -8)
      ctx.lineTo(6, -5.5)
      ctx.lineTo(6, 1)
      ctx.quadraticCurveTo(6, 6.5, 0, 8.5)
      ctx.quadraticCurveTo(-6, 6.5, -6, 1)
      ctx.lineTo(-6, -5.5)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = '#0d1117'
      ctx.lineWidth = 1.8
      ctx.beginPath()
      ctx.moveTo(-3.4, 0.4)
      ctx.lineTo(-0.8, 3.2)
      ctx.lineTo(3.8, -2.4)
      ctx.stroke()
    }
    ctx.restore()
  }
}
