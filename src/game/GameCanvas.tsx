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

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const game = new Game(
      canvas,
      {
        onHud: (h) => eventsRef.current.onHud(h),
        onPhase: (p) => eventsRef.current.onPhase(p),
        onGameOver: (s) => eventsRef.current.onGameOver(s),
        onMutedChange: (m) => eventsRef.current.onMutedChange?.(m),
      },
      initialMuted,
    )
    gameRef.current = game
    return () => {
      game.destroy()
      gameRef.current = null
    }
  }, [gameRef, initialMuted])

  return <canvas ref={canvasRef} className="game-canvas" aria-label="バグ退治シューティング ゲーム画面" />
}
