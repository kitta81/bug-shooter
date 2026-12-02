import '@testing-library/jest-dom/vitest'

// jsdom には Canvas 2D 実装がないため、描画メソッドをすべて no-op にする
// Proxy スタブを返す（ゲームループ自体はそのまま動かして検証する）
const ctxStub = new Proxy(
  {},
  {
    get: (_target, prop) => {
      if (prop === 'canvas') return undefined
      return () => undefined
    },
    set: () => true,
  },
)
HTMLCanvasElement.prototype.getContext = function getContext() {
  return ctxStub
} as unknown as typeof HTMLCanvasElement.prototype.getContext

// jsdom には matchMedia がないためスタブを用意する
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}
