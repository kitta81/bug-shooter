// Web Audio API で効果音を合成する（外部音声ファイル不要）
export class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private lastShootAt = 0
  muted = false

  /** ユーザージェスチャ（スタートボタン押下など）のタイミングで呼ぶ */
  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      this.ctx = new AC()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.muted ? 0 : 0.35
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (this.master && this.ctx) {
      this.master.gain.setValueAtTime(muted ? 0 : 0.35, this.ctx.currentTime)
    }
  }

  private tone(freq: number, freqEnd: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
    if (!this.ctx || !this.master || this.muted) return
    const t0 = this.ctx.currentTime + delay
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t0)
    osc.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 1), t0 + dur)
    gain.gain.setValueAtTime(vol, t0)
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur)
    osc.connect(gain)
    gain.connect(this.master)
    osc.start(t0)
    osc.stop(t0 + dur + 0.02)
  }

  private noise(dur: number, vol: number, filterFreq: number) {
    if (!this.ctx || !this.master || this.muted) return
    const t0 = this.ctx.currentTime
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur))
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len)
    }
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(filterFreq, t0)
    filter.frequency.exponentialRampToValueAtTime(80, t0 + dur)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(vol, t0)
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(this.master)
    src.start(t0)
  }

  shoot() {
    const now = performance.now()
    if (now - this.lastShootAt < 70) return // 連射音がうるさくならないよう間引く
    this.lastShootAt = now
    this.tone(880, 320, 0.08, 'square', 0.05)
  }

  enemyDown() {
    this.noise(0.18, 0.25, 1200)
    this.tone(220, 60, 0.16, 'triangle', 0.12)
  }

  playerHit() {
    this.noise(0.4, 0.4, 900)
    this.tone(160, 40, 0.4, 'sawtooth', 0.2)
  }

  powerUp() {
    this.tone(523, 523, 0.09, 'square', 0.1)
    this.tone(659, 659, 0.09, 'square', 0.1, 0.08)
    this.tone(784, 784, 0.14, 'square', 0.12, 0.16)
  }

  shieldUp() {
    this.tone(392, 784, 0.22, 'sine', 0.16)
  }

  shieldBreak() {
    this.tone(784, 196, 0.25, 'sine', 0.18)
    this.noise(0.2, 0.2, 2000)
  }

  bossWarning() {
    for (let i = 0; i < 3; i++) {
      this.tone(440, 440, 0.16, 'square', 0.14, i * 0.36)
      this.tone(440, 440, 0.16, 'square', 0.14, i * 0.36 + 0.18)
    }
  }

  bossDown() {
    this.noise(0.9, 0.45, 1400)
    this.tone(392, 392, 0.12, 'square', 0.12, 0.1)
    this.tone(523, 523, 0.12, 'square', 0.12, 0.22)
    this.tone(659, 659, 0.12, 'square', 0.12, 0.34)
    this.tone(784, 784, 0.3, 'square', 0.14, 0.46)
  }

  gameOver() {
    this.tone(392, 392, 0.22, 'triangle', 0.16)
    this.tone(330, 330, 0.22, 'triangle', 0.16, 0.22)
    this.tone(262, 262, 0.5, 'triangle', 0.16, 0.44)
  }
}
