import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App（シェルのスモークテスト）', () => {
  it('タイトル画面が表示される', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: /バグ退治/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ゲームスタート/ })).toBeInTheDocument()
    expect(screen.getByText('遊び方')).toBeInTheDocument()
  })

  it('スタートを押すとプレイ状態になりポーズボタンが出る', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /ゲームスタート/ }))
    expect(screen.queryByRole('button', { name: /ゲームスタート/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ポーズする' })).toBeInTheDocument()
    expect(screen.getByText('SCORE')).toBeInTheDocument()
  })
})
