import { useEffect, useRef } from 'react'
import { Game, type EngineEvents } from './engine'

interface Props {
  events: EngineEvents
  gameRef: React.RefObject<Game | null>
  /** 保存されていたミュート状態（エンジンの初期状態） */
  initialMuted: boolean
}

/** Canvas をホストし、Game エンジンの生成・破棄を担当する */
export function GameCanvas({ events, gameRef, initialMuted }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const eventsRef = useRef(events)
  eventsRef.current = events
  // 初期ミュートは起動時にだけ使う。値が変わってもエンジンを作り直さないよう固定する
  const initialMutedRef = useRef(initialMuted)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const game = new Game(
      canvas,
      {
        onHud: (h) => eventsRef.current.onHud(h),
        onPhase: (p) => eventsRef.current.onPhase(p),
        onGameOver: (s, t, hit, fired, kills, bossKills, killsByKind, bossSpawns, killsByWave) =>
          eventsRef.current.onGameOver(s, t, hit, fired, kills, bossKills, killsByKind, bossSpawns, killsByWave),
        onMutedChange: (m) => eventsRef.current.onMutedChange?.(m),
      },
      initialMutedRef.current,
    )
    gameRef.current = game
    return () => {
      game.destroy()
      gameRef.current = null
    }
  }, [gameRef])

  return <canvas ref={canvasRef} className="game-canvas" aria-label="バグ退治シューティング ゲーム画面" />
}
