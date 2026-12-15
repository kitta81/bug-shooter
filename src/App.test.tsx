import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import App from './App'

describe('App（シェルのスモークテスト）', () => {
  beforeEach(() => {
    localStorage.clear()
  })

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

  it('保存されたランキングがタイトル画面に上位5件で表示される', () => {
    localStorage.setItem('bug-shooter-ranking', JSON.stringify([3000, 2000, 1000]))
    render(<App />)
    expect(screen.getByRole('heading', { name: 'ハイスコア TOP5' })).toBeInTheDocument()
    expect(screen.getByText('3,000')).toBeInTheDocument()
    expect(screen.getByText('2,000')).toBeInTheDocument()
    expect(screen.getByText('1,000')).toBeInTheDocument()
  })

  it('ランキングがなく旧ベストだけ残っている場合は引き継いで表示する', () => {
    localStorage.setItem('bug-shooter-best', '1500')
    render(<App />)
    expect(screen.getByRole('heading', { name: 'ハイスコア TOP5' })).toBeInTheDocument()
    expect(screen.getByText('1,500')).toBeInTheDocument()
  })

  it('難易度を選ぶと保存され、次回表示でも維持される', () => {
    const { unmount } = render(<App />)
    const hard = screen.getByRole('button', { name: /Hard/ })
    expect(screen.getByRole('button', { name: /Normal/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(hard)
    expect(hard).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('bug-shooter-difficulty')).toBe('hard')
    unmount()
    render(<App />)
    expect(screen.getByRole('button', { name: /Hard/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('ランキングも旧ベストもない場合はランキングを表示しない', () => {
    render(<App />)
    expect(screen.queryByRole('heading', { name: 'ハイスコア TOP5' })).not.toBeInTheDocument()
  })
})
