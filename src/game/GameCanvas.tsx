import { useEffect, useRef } from 'react'
import { Game, type EngineEvents } from './engine'

interface Props {
  events: EngineEvents
  gameRef: React.RefObject<Game | null>
}

/** Canvas をホストし、Game エンジンの生成・破棄を担当する */
export function GameCanvas({ events, gameRef }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const eventsRef = useRef(events)
  eventsRef.current = events

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const game = new Game(canvas, {
      onHud: (h) => eventsRef.current.onHud(h),
      onPhase: (p) => eventsRef.current.onPhase(p),
      onGameOver: (s) => eventsRef.current.onGameOver(s),
    })
    gameRef.current = game
    return () => {
      game.destroy()
      gameRef.current = null
    }
  }, [gameRef])

  return <canvas ref={canvasRef} className="game-canvas" aria-label="バグ退治シューティング ゲーム画面" />
}
