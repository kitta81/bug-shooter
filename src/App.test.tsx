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
    // 敵の撃破数がHUDに表示される（開始直後は0）
    expect(screen.getByText('撃破')).toBeInTheDocument()
    // ボス撃破数もHUDに表示される（開始直後は0）
    expect(screen.getByText('ボス撃破')).toBeInTheDocument()
    // ボス出現数もHUDに表示される（開始直後は0）
    expect(screen.getByText('ボス出現')).toBeInTheDocument()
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

  it('ミュートにすると保存され、次回表示でも維持される', () => {
    const { unmount } = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /ゲームスタート/ }))
    fireEvent.click(screen.getByRole('button', { name: 'ミュートする' }))
    expect(screen.getByRole('button', { name: 'サウンドをオンにする' })).toBeInTheDocument()
    expect(localStorage.getItem('bug-shooter-muted')).toBe('true')
    unmount()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /ゲームスタート/ }))
    expect(screen.getByRole('button', { name: 'サウンドをオンにする' })).toBeInTheDocument()
  })

  it('保存されたミュートを解除すると解除状態が保存され、次回も維持される', () => {
    localStorage.setItem('bug-shooter-muted', 'true')
    const { unmount } = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /ゲームスタート/ }))
    fireEvent.click(screen.getByRole('button', { name: 'サウンドをオンにする' }))
    expect(localStorage.getItem('bug-shooter-muted')).toBe('false')
    unmount()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /ゲームスタート/ }))
    expect(screen.getByRole('button', { name: 'ミュートする' })).toBeInTheDocument()
  })

  it('Mキーでミュートを切り替えても保存される', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /ゲームスタート/ }))
    fireEvent.keyDown(window, { key: 'm' })
    expect(localStorage.getItem('bug-shooter-muted')).toBe('true')
    expect(screen.getByRole('button', { name: 'サウンドをオンにする' })).toBeInTheDocument()
  })

  it('ミュートの保存値が不正な場合はミュートOFFで始まる', () => {
    localStorage.setItem('bug-shooter-muted', 'yes')
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /ゲームスタート/ }))
    expect(screen.getByRole('button', { name: 'ミュートする' })).toBeInTheDocument()
  })
})

describe('プレイ回数', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('タイトル画面に保存されたプレイ回数が表示される', () => {
    localStorage.setItem('bug-shooter-play-count', '5')
    render(<App />)
    expect(screen.getByText('プレイ回数: 5回')).toBeInTheDocument()
  })

  it('ゲームを開始するとプレイ回数が増えて保存される', () => {
    localStorage.setItem('bug-shooter-play-count', '5')
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /ゲームスタート/ }))
    expect(localStorage.getItem('bug-shooter-play-count')).toBe('6')
  })

  it('未保存なら0回と表示される', () => {
    render(<App />)
    expect(screen.getByText('プレイ回数: 0回')).toBeInTheDocument()
  })
})

describe('最高到達ウェーブ', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('タイトル画面に保存された最高到達ウェーブが表示される', () => {
    localStorage.setItem('bug-shooter-best-wave', '7')
    render(<App />)
    expect(screen.getByText('最高到達ウェーブ: 7')).toBeInTheDocument()
  })

  it('未保存なら0と表示される', () => {
    render(<App />)
    expect(screen.getByText('最高到達ウェーブ: 0')).toBeInTheDocument()
  })

  it('不正な保存値は0と表示される', () => {
    localStorage.setItem('bug-shooter-best-wave', 'abc')
    render(<App />)
    expect(screen.getByText('最高到達ウェーブ: 0')).toBeInTheDocument()
  })
})

describe('最高命中率', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('タイトル画面に保存された最高命中率が表示される', () => {
    localStorage.setItem('bug-shooter-best-hit-rate', '66.7')
    render(<App />)
    expect(screen.getByText('最高命中率: 66.7%')).toBeInTheDocument()
  })

  it('未保存・不正な保存値は0.0%と表示される', () => {
    render(<App />)
    expect(screen.getByText('最高命中率: 0.0%')).toBeInTheDocument()
  })
})

describe('総プレイ時間', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('タイトル画面に保存された総プレイ時間が表示される', () => {
    localStorage.setItem('bug-shooter-total-play-time-sec', '3725')
    render(<App />)
    expect(screen.getByText('総プレイ時間: 62:05')).toBeInTheDocument()
  })

  it('未保存なら0:00と表示される', () => {
    render(<App />)
    expect(screen.getByText('総プレイ時間: 0:00')).toBeInTheDocument()
  })
})
