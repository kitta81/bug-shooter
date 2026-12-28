import { describe, expect, it } from 'vitest'
import {
  AEGIS_DURATION_MS,
  DASHER_DASH_SPEED,
  DASHER_LOCK_TIME,
  RAPID_DURATION_MS,
  RAPID_INTERVAL_FACTOR,
  addScoreToRanking,
  addTotalPlayTime,
  parseTotalPlayTime,
  aegisRemainingSec,
  bossMaxHp,
  buildScoreCopyText,
  bossMaxHpForDifficulty,
  DIFFICULTY_SETTINGS,
  bulletPattern,
  circlesCollide,
  dasherDashVelocity,
  difficultyScale,
  effectiveFireIntervalMs,
  enemyMaxHp,
  formatBossKillRate,
  formatHitRate,
  formatPlayTime,
  emptyKillsByKind,
  enemyMaxHpForDifficulty,
  formatKillsByKind,
  formatKillsByKindWithPercent,
  formatKillsByWave,
  fireIntervalMs,
  isAegisActive,
  parseBestHitRate,
  parseBestWave,
  updateBestHitRate,
  parseDifficulty,
  parsePlayCount,
  parseRanking,
  pickEnemyKind,
  rollPowerUp,
  scoreFor,
  scoreForDifficulty,
  shouldSpawnBoss,
  spawnIntervalForDifficulty,
  spawnIntervalMs,
  waveFor,
} from './logic'

describe('circlesCollide（当たり判定）', () => {
  it('重なっていれば true', () => {
    expect(circlesCollide(0, 0, 10, 5, 0, 10)).toBe(true)
  })
  it('ちょうど接していれば true', () => {
    expect(circlesCollide(0, 0, 10, 20, 0, 10)).toBe(true)
  })
  it('離れていれば false', () => {
    expect(circlesCollide(0, 0, 10, 21, 0, 10)).toBe(false)
    expect(circlesCollide(100, 100, 5, 0, 0, 5)).toBe(false)
  })
})

describe('scoreFor（スコア計算）', () => {
  it('敵タイプごとのスコアを返す', () => {
    expect(scoreFor('drone')).toBe(100)
    expect(scoreFor('weaver')).toBe(150)
    expect(scoreFor('shooter')).toBe(250)
    expect(scoreFor('splitter')).toBe(200)
    expect(scoreFor('dasher')).toBe(200)
    expect(scoreFor('mini')).toBe(50)
    expect(scoreFor('boss')).toBe(3000)
  })
})

describe('difficultyScale / spawnIntervalMs（難易度曲線）', () => {
  it('開始時は 1.0', () => {
    expect(difficultyScale(0)).toBe(1)
  })
  it('時間経過で単調に上昇する', () => {
    expect(difficultyScale(60)).toBeGreaterThan(difficultyScale(0))
    expect(difficultyScale(180)).toBeGreaterThan(difficultyScale(60))
  })
  it('出現間隔は時間とともに短くなり、下限 300ms で止まる', () => {
    expect(spawnIntervalMs(0)).toBe(880)
    expect(spawnIntervalMs(75)).toBeLessThan(spawnIntervalMs(0))
    expect(spawnIntervalMs(150)).toBe(300)
    expect(spawnIntervalMs(9999)).toBe(300)
  })
})

describe('enemyMaxHp / bossMaxHp', () => {
  it('drone と mini は常に 1', () => {
    expect(enemyMaxHp('drone', 0)).toBe(1)
    expect(enemyMaxHp('drone', 600)).toBe(1)
    expect(enemyMaxHp('mini', 600)).toBe(1)
  })
  it('shooter は時間経過で硬くなる', () => {
    expect(enemyMaxHp('shooter', 0)).toBe(5)
    expect(enemyMaxHp('shooter', 240)).toBeGreaterThan(5)
  })
  it('dasher は初期HP 2 で時間経過で硬くなる', () => {
    expect(enemyMaxHp('dasher', 0)).toBe(2)
    expect(enemyMaxHp('dasher', 240)).toBeGreaterThan(2)
  })
  it('ボスHPは出現回数ごとに増える', () => {
    expect(bossMaxHp(1, 60)).toBeGreaterThan(bossMaxHp(0, 60))
    expect(bossMaxHp(2, 60)).toBeGreaterThan(bossMaxHp(1, 60))
  })
})

describe('pickEnemyKind（スポーン抽選）', () => {
  it('序盤は drone しか出ない', () => {
    expect(pickEnemyKind(0, 0)).toBe('drone')
    expect(pickEnemyKind(0.99, 0)).toBe('drone')
    expect(pickEnemyKind(0.99, 5)).toBe('drone')
  })
  it('時間が経つと roll に応じて多彩になる', () => {
    expect(pickEnemyKind(0, 120)).toBe('drone')
    expect(pickEnemyKind(0.8, 120)).toBe('splitter')
    expect(pickEnemyKind(0.99, 120)).toBe('dasher')
    const kinds = new Set([0.1, 0.45, 0.65, 0.8, 0.95].map((r) => pickEnemyKind(r, 120)))
    expect(kinds.has('weaver')).toBe(true)
    expect(kinds.has('shooter')).toBe(true)
    expect(kinds.has('dasher')).toBe(true)
  })
  it('dasher は 25 秒経過するまで出ない', () => {
    for (let r = 0; r < 1; r += 0.05) {
      expect(pickEnemyKind(r, 24)).not.toBe('dasher')
    }
    expect(pickEnemyKind(0.99, 25)).toBe('dasher')
  })
  it('boss と mini は返さない', () => {
    for (let r = 0; r < 1; r += 0.05) {
      const kind = pickEnemyKind(r, 300)
      expect(kind).not.toBe('boss')
      expect(kind).not.toBe('mini')
    }
  })
})

describe('rollPowerUp（ドロップ抽選）', () => {
  it('ボスは power を確定ドロップ', () => {
    expect(rollPowerUp(0.99, 'boss')).toBe('power')
  })
  it('低確率で shield / aegis / power / rapid が落ちる', () => {
    expect(rollPowerUp(0.01, 'drone')).toBe('shield')
    expect(rollPowerUp(0.06, 'drone')).toBe('aegis')
    expect(rollPowerUp(0.1, 'drone')).toBe('power')
    expect(rollPowerUp(0.19, 'drone')).toBe('rapid')
    expect(rollPowerUp(0.5, 'drone')).toBeNull()
  })
  it('aegis の境界値', () => {
    expect(rollPowerUp(0.045, 'drone')).toBe('aegis')
    expect(rollPowerUp(0.074, 'drone')).toBe('aegis')
    expect(rollPowerUp(0.075, 'drone')).toBe('power')
  })
  it('rapid の境界値', () => {
    expect(rollPowerUp(0.16, 'drone')).toBe('rapid')
    expect(rollPowerUp(0.219, 'drone')).toBe('rapid')
    expect(rollPowerUp(0.22, 'drone')).toBeNull()
  })
})

describe('シールド強化（一定時間無敵）', () => {
  it('持続時間は 5 秒', () => {
    expect(AEGIS_DURATION_MS).toBe(5000)
  })
  it('残り時間は終了時刻までの差で、切れたら 0', () => {
    expect(aegisRemainingSec(15, 10)).toBe(5)
    expect(aegisRemainingSec(15, 14.5)).toBe(0.5)
    expect(aegisRemainingSec(15, 15)).toBe(0)
    expect(aegisRemainingSec(15, 20)).toBe(0)
    expect(aegisRemainingSec(0, 0)).toBe(0)
  })
  it('有効判定は残り時間が正のときだけ true', () => {
    expect(isAegisActive(15, 10)).toBe(true)
    expect(isAegisActive(15, 15)).toBe(false)
    expect(isAegisActive(0, 10)).toBe(false)
  })
})

describe('effectiveFireIntervalMs（ラピッドファイア）', () => {
  it('持続時間は 8 秒、間隔は半分になる', () => {
    expect(RAPID_DURATION_MS).toBe(8000)
    expect(RAPID_INTERVAL_FACTOR).toBe(0.5)
  })
  it('非活性時は通常の連射間隔と等しい', () => {
    expect(effectiveFireIntervalMs(1, false)).toBe(fireIntervalMs(1))
    expect(effectiveFireIntervalMs(5, false)).toBe(fireIntervalMs(5))
  })
  it('活性時は連射間隔が半分になる', () => {
    expect(effectiveFireIntervalMs(1, true)).toBe(fireIntervalMs(1) * 0.5)
    expect(effectiveFireIntervalMs(5, true)).toBe(fireIntervalMs(5) * 0.5)
  })
  it('レベルは 1..5 にクランプされる', () => {
    expect(effectiveFireIntervalMs(0, true)).toBe(effectiveFireIntervalMs(1, true))
    expect(effectiveFireIntervalMs(99, true)).toBe(effectiveFireIntervalMs(5, true))
  })
})

describe('bulletPattern / fireIntervalMs（ショット）', () => {
  it('レベルに応じて弾数が増える', () => {
    expect(bulletPattern(1)).toHaveLength(1)
    expect(bulletPattern(2)).toHaveLength(2)
    expect(bulletPattern(3)).toHaveLength(3)
    expect(bulletPattern(4)).toHaveLength(4)
    expect(bulletPattern(5)).toHaveLength(5)
  })
  it('レベルは 1..5 にクランプされる', () => {
    expect(bulletPattern(0)).toHaveLength(1)
    expect(bulletPattern(99)).toHaveLength(5)
  })
  it('最高レベルは真ん中の弾がまっすぐ飛ぶ', () => {
    const center = bulletPattern(5)[2]
    expect(center.angleDeg).toBe(0)
    expect(center.dx).toBe(0)
  })
  it('レベルが上がると連射間隔が短くなる', () => {
    expect(fireIntervalMs(1)).toBeGreaterThan(fireIntervalMs(5))
    expect(fireIntervalMs(99)).toBe(fireIntervalMs(5))
  })
})

describe('dasherDashVelocity（ダッシャーの突進速度）', () => {
  it('ロックオン時間は 0.9 秒、突進速度は 380', () => {
    expect(DASHER_LOCK_TIME).toBe(0.9)
    expect(DASHER_DASH_SPEED).toBe(380)
  })
  it('自機が下にいればその方向へ突進する（速さは維持）', () => {
    const v = dasherDashVelocity(300, 400, 240, 100)
    expect(v.vx).toBeGreaterThan(0)
    expect(v.vy).toBeGreaterThan(0)
    expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(DASHER_DASH_SPEED, 6)
  })
  it('自機が左下にいれば左下へ突進する', () => {
    const v = dasherDashVelocity(100, 400, 240, 100)
    expect(v.vx).toBeLessThan(0)
    expect(v.vy).toBeGreaterThan(0)
  })
  it('自機が上にいても下向き成分を保って突進する', () => {
    const v = dasherDashVelocity(240, 50, 240, 100)
    expect(v.vy).toBeGreaterThanOrEqual(0.25 * DASHER_DASH_SPEED)
  })
  it('自機が上にいても下向き成分を保ち、かつ突進速度（速さ）を維持する', () => {
    const v = dasherDashVelocity(240, 50, 240, 100)
    expect(v.vy).toBeGreaterThanOrEqual(0.25 * DASHER_DASH_SPEED)
    expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(DASHER_DASH_SPEED, 6)
  })
})

describe('waveFor / shouldSpawnBoss', () => {
  it('ウェーブは30秒ごとに増える', () => {
    expect(waveFor(0)).toBe(1)
    expect(waveFor(29)).toBe(1)
    expect(waveFor(30)).toBe(2)
    expect(waveFor(95)).toBe(4)
  })
  it('ボスは45秒経過かつ不在のときだけ出現する', () => {
    expect(shouldSpawnBoss(44, false)).toBe(false)
    expect(shouldSpawnBoss(45, false)).toBe(true)
    expect(shouldSpawnBoss(120, true)).toBe(false)
  })
})

describe('addScoreToRanking（ハイスコア上位5件）', () => {
  it('空のランキングにスコアを入れると1位になる', () => {
    expect(addScoreToRanking([], 100)).toEqual({ ranking: [100], rank: 1 })
  })
  it('0点と負のスコアはランキングに入らない', () => {
    expect(addScoreToRanking([300, 100], 0)).toEqual({ ranking: [300, 100], rank: 0 })
    expect(addScoreToRanking([300, 100], -50)).toEqual({ ranking: [300, 100], rank: 0 })
  })
  it('降順に並び、順位を返す', () => {
    expect(addScoreToRanking([300, 100], 200)).toEqual({ ranking: [300, 200, 100], rank: 2 })
    expect(addScoreToRanking([300, 100], 500)).toEqual({ ranking: [500, 300, 100], rank: 1 })
  })
  it('同点は既存の後に入る', () => {
    expect(addScoreToRanking([200], 200)).toEqual({ ranking: [200, 200], rank: 2 })
  })
  it('5件を超えたら6件目は落ちる', () => {
    const full = [500, 400, 300, 200, 100]
    expect(addScoreToRanking(full, 50)).toEqual({ ranking: full, rank: 0 })
    expect(addScoreToRanking(full, 600)).toEqual({ ranking: [600, 500, 400, 300, 200], rank: 1 })
    expect(addScoreToRanking(full, 250)).toEqual({ ranking: [500, 400, 300, 250, 200], rank: 4 })
  })
  it('元の配列を変更しない', () => {
    const before = [300, 100]
    addScoreToRanking(before, 200)
    expect(before).toEqual([300, 100])
  })
})

describe('parseRanking（ランキングの読み込みと旧ベストの引き継ぎ）', () => {
  it('保存がなければ空になる', () => {
    expect(parseRanking(null, 0)).toEqual([])
  })
  it('保存がなく旧ベストだけ残っている場合は引き継ぐ', () => {
    expect(parseRanking(null, 1500)).toEqual([1500])
  })
  it('保存されたJSON配列を読む', () => {
    expect(parseRanking('[300, 100]', 0)).toEqual([300, 100])
  })
  it('壊れた値は捨て、旧ベストにフォールバックする', () => {
    expect(parseRanking('not json', 1200)).toEqual([1200])
    expect(parseRanking('not json', 0)).toEqual([])
    expect(parseRanking('[300, "x", -5, 0]', 0)).toEqual([300])
  })
  it('6件以上は上位5件に絞り、降順に並べ直す', () => {
    expect(parseRanking('[100, 600, 200, 500, 300, 400]', 0)).toEqual([600, 500, 400, 300, 200])
  })
})

describe('難易度選択（Easy / Normal / Hard）', () => {
  it('parseDifficulty は保存値を読み解き、不正値は normal にする', () => {
    expect(parseDifficulty('easy')).toBe('easy')
    expect(parseDifficulty('hard')).toBe('hard')
    expect(parseDifficulty('normal')).toBe('normal')
    expect(parseDifficulty(null)).toBe('normal')
    expect(parseDifficulty('extreme')).toBe('normal')
  })

  it('normal の係数はすべて 1（従来バランス）', () => {
    const n = DIFFICULTY_SETTINGS.normal
    expect(n.spawnFactor).toBe(1)
    expect(n.speedFactor).toBe(1)
    expect(n.hpFactor).toBe(1)
    expect(n.scoreFactor).toBe(1)
  })

  it('easy は出現が少なく遅く弱く、hard はその逆', () => {
    expect(spawnIntervalForDifficulty(0, 'easy')).toBeGreaterThan(spawnIntervalMs(0))
    expect(spawnIntervalForDifficulty(0, 'hard')).toBeLessThan(spawnIntervalMs(0))
    expect(spawnIntervalForDifficulty(0, 'normal')).toBe(spawnIntervalMs(0))
    expect(DIFFICULTY_SETTINGS.easy.speedFactor).toBeLessThan(1)
    expect(DIFFICULTY_SETTINGS.hard.speedFactor).toBeGreaterThan(1)
    expect(enemyMaxHpForDifficulty('shooter', 0, 'easy')).toBeLessThan(enemyMaxHp('shooter', 0))
    expect(enemyMaxHpForDifficulty('shooter', 0, 'hard')).toBeGreaterThan(enemyMaxHp('shooter', 0))
    expect(enemyMaxHpForDifficulty('shooter', 0, 'normal')).toBe(enemyMaxHp('shooter', 0))
  })

  it('HP は難易度によらず最低 1', () => {
    expect(enemyMaxHpForDifficulty('drone', 0, 'easy')).toBeGreaterThanOrEqual(1)
    // HP2 の敵は Easy で 1 になる（切り捨て）
    expect(enemyMaxHpForDifficulty('weaver', 0, 'easy')).toBe(1)
    expect(enemyMaxHpForDifficulty('dasher', 0, 'easy')).toBe(1)
    expect(bossMaxHpForDifficulty(0, 0, 'easy')).toBeLessThan(bossMaxHp(0, 0))
    expect(bossMaxHpForDifficulty(0, 0, 'hard')).toBeGreaterThan(bossMaxHp(0, 0))
    expect(bossMaxHpForDifficulty(0, 0, 'normal')).toBe(bossMaxHp(0, 0))
  })

  it('スコア倍率は easy ×0.8 / normal ×1.0 / hard ×1.5', () => {
    expect(scoreForDifficulty('drone', 'easy')).toBe(80)
    expect(scoreForDifficulty('drone', 'normal')).toBe(scoreFor('drone'))
    expect(scoreForDifficulty('drone', 'hard')).toBe(150)
    expect(scoreForDifficulty('boss', 'hard')).toBe(4500)
  })
})

describe('buildScoreCopyText（スコアコピー用テキスト）', () => {
  it('スコア・難易度・ウェーブを含む', () => {
    expect(buildScoreCopyText({ score: 12345, difficulty: 'hard', wave: 7 })).toBe(
      ['バグ退治シューティング', 'スコア: 12,345点', '難易度: Hard', 'ウェーブ: 7'].join('\n'),
    )
  })

  it('撃破数を指定したときだけ含める（不正値は0に丸める）', () => {
    expect(
      buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, kills: 42 }),
    ).toContain('撃破数: 42体')
    expect(
      buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, kills: 1234 }),
    ).toContain('撃破数: 1,234体')
    expect(buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2 })).not.toContain(
      '撃破数',
    )
    expect(
      buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, kills: -3 }),
    ).toContain('撃破数: 0体')
  })

  it('ボス撃破数を指定したときだけ含める（不正値は0に丸める）', () => {
    expect(
      buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, bossKills: 3 }),
    ).toContain('ボス撃破数: 3体')
    expect(buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2 })).not.toContain(
      'ボス撃破数',
    )
    expect(
      buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, bossKills: -1 }),
    ).toContain('ボス撃破数: 0体')
  })

  it('難易度ラベルは Easy / Normal / Hard で出る', () => {
    expect(buildScoreCopyText({ score: 100, difficulty: 'easy', wave: 1 })).toContain('難易度: Easy')
    expect(buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 1 })).toContain(
      '難易度: Normal',
    )
  })

  it('ランクインと新記録のときだけその旨を付ける', () => {
    const ranked = buildScoreCopyText({
      score: 9999,
      difficulty: 'normal',
      wave: 5,
      rank: 1,
      isNewRecord: true,
    })
    expect(ranked).toContain('ハイスコア 1位にランクイン！')
    expect(ranked).toContain('NEW RECORD')
    const plain = buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, rank: 0 })
    expect(plain).not.toContain('ランクイン')
    expect(plain).not.toContain('NEW RECORD')
  })

  it('範囲外の順位は付けない', () => {
    expect(buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, rank: 6 })).not.toContain(
      'ランクイン',
    )
  })

  it('不正な数値は安全側に丸める', () => {
    const text = buildScoreCopyText({ score: Number.NaN, difficulty: 'normal', wave: 0 })
    expect(text).toContain('スコア: 0点')
    expect(text).toContain('ウェーブ: 1')
    expect(buildScoreCopyText({ score: -50.9, difficulty: 'easy', wave: 3.9 })).toContain(
      'スコア: 0点',
    )
    expect(buildScoreCopyText({ score: 1500.9, difficulty: 'easy', wave: 3.9 })).toContain(
      'ウェーブ: 3',
    )
  })
})

describe('formatHitRate（命中率の表示）', () => {
  it('命中数÷発射数を%・小数1桁で表示する', () => {
    expect(formatHitRate(1, 4)).toBe('25.0%')
    expect(formatHitRate(2, 3)).toBe('66.7%')
    expect(formatHitRate(10, 10)).toBe('100.0%')
    expect(formatHitRate(0, 10)).toBe('0.0%')
  })

  it('発射0発では 0.0% になる', () => {
    expect(formatHitRate(0, 0)).toBe('0.0%')
  })

  it('不正値は安全側に丸める（命中は発射以下、負数・NaNは0）', () => {
    expect(formatHitRate(5, 4)).toBe('100.0%')
    expect(formatHitRate(-1, 10)).toBe('0.0%')
    expect(formatHitRate(Number.NaN, 10)).toBe('0.0%')
    expect(formatHitRate(1, Number.NaN)).toBe('0.0%')
    expect(formatHitRate(1.9, 4.9)).toBe('25.0%')
  })

  it('スコアコピーテキストに命中率を含める', () => {
    const text = buildScoreCopyText({
      score: 100,
      difficulty: 'normal',
      wave: 2,
      shotsHit: 3,
      shotsFired: 8,
    })
    expect(text).toContain('命中率: 37.5%（3/8発）')
  })
})

describe('formatBossKillRate（ボス撃破率の表示）', () => {
  it('撃破数÷出現数を%・小数1桁で表示する', () => {
    expect(formatBossKillRate(1, 4)).toBe('25.0%')
    expect(formatBossKillRate(2, 3)).toBe('66.7%')
    expect(formatBossKillRate(3, 3)).toBe('100.0%')
    expect(formatBossKillRate(0, 2)).toBe('0.0%')
  })

  it('出現0体では 0.0% になる', () => {
    expect(formatBossKillRate(0, 0)).toBe('0.0%')
  })

  it('不正値は安全側に丸める（撃破は出現以下、負数・NaNは0）', () => {
    expect(formatBossKillRate(5, 4)).toBe('100.0%')
    expect(formatBossKillRate(-1, 3)).toBe('0.0%')
    expect(formatBossKillRate(Number.NaN, 3)).toBe('0.0%')
    expect(formatBossKillRate(1, Number.NaN)).toBe('0.0%')
    expect(formatBossKillRate(1.9, 4.9)).toBe('25.0%')
  })

  it('スコアコピーテキストに撃破率を含める（出現数未指定なら含めない）', () => {
    const text = buildScoreCopyText({
      score: 100,
      difficulty: 'normal',
      wave: 2,
      bossKills: 2,
      bossSpawns: 3,
    })
    expect(text).toContain('ボス撃破率: 66.7%（2/3体）')
    expect(
      buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, bossKills: 2 }),
    ).not.toContain('ボス撃破率')
  })
})

describe('formatPlayTime（プレイ時間の表示）', () => {
  it('秒を分:秒形式にする', () => {
    expect(formatPlayTime(0)).toBe('0:00')
    expect(formatPlayTime(9.9)).toBe('0:09')
    expect(formatPlayTime(83)).toBe('1:23')
    expect(formatPlayTime(3725)).toBe('62:05')
  })

  it('不正値は0:00に丸める', () => {
    expect(formatPlayTime(-5)).toBe('0:00')
    expect(formatPlayTime(Number.NaN)).toBe('0:00')
    expect(formatPlayTime(Number.POSITIVE_INFINITY)).toBe('0:00')
  })

  it('スコアコピーテキストにプレイ時間を含める', () => {
    const text = buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, playTimeSec: 83 })
    expect(text).toContain('プレイ時間: 1:23')
  })
})

describe('formatKillsByKind（敵タイプ別撃破数）', () => {
  it('0体のタイプを除いて表示順に並べる', () => {
    const kills = emptyKillsByKind()
    kills.drone = 12
    kills.mini = 3
    kills.boss = 1
    expect(formatKillsByKind(kills)).toBe('基本バグ 12体 / 小型バグ 3体 / ボス 1体')
  })

  it('全て0体なら空文字で、不正値は0に丸める', () => {
    expect(formatKillsByKind(emptyKillsByKind())).toBe('')
    expect(formatKillsByKind(null)).toBe('')
    expect(formatKillsByKind(undefined)).toBe('')
    expect(formatKillsByKind({ drone: -2, weaver: Number.NaN, shooter: 2.9 })).toBe(
      'シューター 2体',
    )
  })

  it('スコアコピーテキストに内訳を含める（全て0体なら含めない）', () => {
    const kills = emptyKillsByKind()
    kills.dasher = 4
    expect(
      buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, killsByKind: kills }),
    ).toContain('敵タイプ別撃破数: ダッシャー 4体')
    expect(
      buildScoreCopyText({
        score: 100,
        difficulty: 'normal',
        wave: 2,
        killsByKind: emptyKillsByKind(),
      }),
    ).not.toContain('敵タイプ別撃破数')
  })
})

describe('parsePlayCount（プレイ回数の読み込み）', () => {
  it('保存された回数を返す', () => {
    expect(parsePlayCount('0')).toBe(0)
    expect(parsePlayCount('12')).toBe(12)
    expect(parsePlayCount('3.9')).toBe(3)
  })

  it('未保存・不正値は0', () => {
    expect(parsePlayCount(null)).toBe(0)
    expect(parsePlayCount('')).toBe(0)
    expect(parsePlayCount('abc')).toBe(0)
    expect(parsePlayCount('-5')).toBe(0)
    expect(parsePlayCount('Infinity')).toBe(0)
  })
})

describe('parseBestWave（最高到達ウェーブの読み込み）', () => {
  it('保存されたウェーブを返す', () => {
    expect(parseBestWave('0')).toBe(0)
    expect(parseBestWave('7')).toBe(7)
    expect(parseBestWave('3.9')).toBe(3)
  })

  it('未保存・不正値は0', () => {
    expect(parseBestWave(null)).toBe(0)
    expect(parseBestWave('')).toBe(0)
    expect(parseBestWave('abc')).toBe(0)
    expect(parseBestWave('-5')).toBe(0)
    expect(parseBestWave('Infinity')).toBe(0)
  })
})

describe('最高命中率（parseBestHitRate / updateBestHitRate）', () => {
  it('保存された命中率（%・小数1桁）を返す', () => {
    expect(parseBestHitRate('66.7')).toBe(66.7)
    expect(parseBestHitRate('0')).toBe(0)
    expect(parseBestHitRate('100')).toBe(100)
  })

  it('未保存・不正値は0、100超は100に丸める', () => {
    expect(parseBestHitRate(null)).toBe(0)
    expect(parseBestHitRate('abc')).toBe(0)
    expect(parseBestHitRate('-5')).toBe(0)
    expect(parseBestHitRate('Infinity')).toBe(0)
    expect(parseBestHitRate('120.5')).toBe(100)
  })

  it('今回の命中率が上回れば更新し、下回れば下がらない', () => {
    expect(updateBestHitRate(50, 2, 3)).toBe(66.7)
    expect(updateBestHitRate(80, 1, 4)).toBe(80)
    expect(updateBestHitRate(0, 10, 10)).toBe(100)
  })

  it('発射0発・不正値では記録を更新しない', () => {
    expect(updateBestHitRate(50, 0, 0)).toBe(50)
    expect(updateBestHitRate(50, Number.NaN, 10)).toBe(50)
    expect(updateBestHitRate(Number.NaN, 1, 2)).toBe(50)
  })
})

describe('formatKillsByKindWithPercent（敵タイプ別撃破割合）', () => {
  it('タイプごとの撃破数と全体に占める割合（小数1桁）を表示する', () => {
    const kills = emptyKillsByKind()
    kills.drone = 3
    kills.boss = 1
    expect(formatKillsByKindWithPercent(kills)).toBe('基本バグ 3体 (75.0%) / ボス 1体 (25.0%)')
  })

  it('割合は合計を分母にし、0体のタイプは出さない', () => {
    const kills = emptyKillsByKind()
    kills.weaver = 1
    kills.mini = 2
    expect(formatKillsByKindWithPercent(kills)).toBe('ウェーバー 1体 (33.3%) / 小型バグ 2体 (66.7%)')
  })

  it('全て0体なら空文字で、不正値は0に丸める', () => {
    expect(formatKillsByKindWithPercent(emptyKillsByKind())).toBe('')
    expect(formatKillsByKindWithPercent(null)).toBe('')
    expect(formatKillsByKindWithPercent(undefined)).toBe('')
    expect(formatKillsByKindWithPercent({ drone: -2, shooter: 2.9 })).toBe('シューター 2体 (100.0%)')
  })
})

describe('総プレイ時間（parseTotalPlayTime / addTotalPlayTime）', () => {
  it('保存された総プレイ時間（秒）を返す', () => {
    expect(parseTotalPlayTime('3725')).toBe(3725)
    expect(parseTotalPlayTime('83.9')).toBe(83)
    expect(parseTotalPlayTime('0')).toBe(0)
  })

  it('未保存・不正値は0', () => {
    expect(parseTotalPlayTime(null)).toBe(0)
    expect(parseTotalPlayTime('abc')).toBe(0)
    expect(parseTotalPlayTime('-5')).toBe(0)
    expect(parseTotalPlayTime('Infinity')).toBe(0)
  })

  it('今回のプレイ時間を加算する（秒は切り捨て）', () => {
    expect(addTotalPlayTime(100, 83.9)).toBe(183)
    expect(addTotalPlayTime(0, 0)).toBe(0)
  })

  it('不正値では増えず、壊れた累計は0から数える', () => {
    expect(addTotalPlayTime(100, Number.NaN)).toBe(100)
    expect(addTotalPlayTime(100, -5)).toBe(100)
    expect(addTotalPlayTime(Number.NaN, 60)).toBe(60)
  })
})

describe('formatKillsByWave（ウェーブ別撃破数）', () => {
  it('ウェーブ昇順に並べ、0体のウェーブは出さない', () => {
    expect(formatKillsByWave({ 2: 5, 1: 3, 3: 0 })).toBe('ウェーブ1 3体 / ウェーブ2 5体')
    expect(formatKillsByWave({ 10: 1, 2: 2 })).toBe('ウェーブ2 2体 / ウェーブ10 1体')
  })

  it('全て0体・空・不正なキーだけなら空文字で、不正値は0に丸める', () => {
    expect(formatKillsByWave({})).toBe('')
    expect(formatKillsByWave(null)).toBe('')
    expect(formatKillsByWave(undefined)).toBe('')
    expect(formatKillsByWave({ 0: 3, [-1]: 2 })).toBe('')
    expect(formatKillsByWave({ 1: -2, 2: Number.NaN, 3: 2.9 })).toBe('ウェーブ3 2体')
  })

  it('スコアコピーテキストに内訳を含める（全て0体なら含めない）', () => {
    expect(
      buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, killsByWave: { 1: 3, 2: 5 } }),
    ).toContain('ウェーブ別撃破数: ウェーブ1 3体 / ウェーブ2 5体')
    expect(
      buildScoreCopyText({ score: 100, difficulty: 'normal', wave: 2, killsByWave: {} }),
    ).not.toContain('ウェーブ別撃破数')
  })
})
