# PROGRESS — バグ退治シューティング

## 2026-12-16 難易度選択（Easy / Normal / Hard）追加

- [x] Issue #9。タイトル画面とゲームオーバー画面で難易度を選択可能に
- [x] 係数は `logic.ts` の `DIFFICULTY_SETTINGS` に集約（出現間隔・敵速度・敵HP・スコア倍率）。Normal は従来バランス
- [x] スコア倍率 Easy ×0.8 / Normal ×1.0 / Hard ×1.5（ランキングの公平性のため）
- [x] 選択は localStorage `bug-shooter-difficulty` に保存
- [x] テスト59件（新規6件）全パス、型チェック・Lint通過

## 2026-12-15 パワーアップ「シールド強化」追加

- [x] パワーアップ `aegis`（シールド強化）を追加（Issue #7）
  - 取得から5秒間無敵。敵弾・敵接触ともすり抜けてダメージを受けない。再取得で持続時間を更新
  - ドロップ率: shield 4.5% / aegis 3% / power 8.5% / rapid 6%（既存率は据え置き、合計19%→22%）。ボスは従来どおり power 確定
  - 効果中は自機の周りに二重リングを表示し、HUD に残り秒数バッジを表示
  - 挙動ロジックは `logic.ts` の純粋関数 `aegisRemainingSec` / `isAegisActive` に切り出し、Vitest でテスト

## 2026-12-13 ハイスコア上位5件のローカルランキング表示

- [x] ハイスコア上位5件のランキング表示を追加（Issue #5）
  - タイトル画面とゲームオーバー画面に TOP5 を表示。ランクインしたスコアは NEW バッジ付きでハイライト
  - 保存は localStorage の `bug-shooter-ranking`（JSON配列）。旧形式の `bug-shooter-best` だけ残っている場合は初回に引き継ぐ
  - 挙動ロジックは `logic.ts` の純粋関数 `addScoreToRanking` / `parseRanking` に切り出し、Vitest でテスト（全49件パス）

## 2026-12-12 パワーアップ「連射アップ」追加

- [x] パワーアップ `rapid`（ラピッドファイア）を追加（Issue #3）
  - 取得から8秒間、連射間隔が半分になる。再取得で持続時間を更新
  - ドロップ率: shield 4.5% / power 8.5% / rapid 6%。ボスは従来どおり power 確定
  - 効果中は HUD に「ラピッド」バッジを表示
  - 挙動ロジックは `logic.ts` の純粋関数 `effectiveFireIntervalMs` に切り出し、Vitest でテスト（全35件パス）

## 2026-12-10 敵の新タイプ「ダッシャー」追加

- [x] 敵の新タイプ `dasher`（突撃バグ）を追加（Issue #1 / PR #2）
  - ゆっくり降下して自機をロックオン（0.9秒）→ 高速（380）で突進。HP 2、スコア 200、25秒経過後から出現
  - 挙動ロジックは `logic.ts` の純粋関数 `dasherDashVelocity` に切り出し、Vitest でテスト（全29件パス）

## 2026-12-03 初期構築

- [x] プロジェクト雛形（React 19 + Vite + TypeScript、muse-showcase と同構成）
- [x] ゲームロジック（`src/game/logic.ts`）: 当たり判定、スコア、敵HP、ボスHP、出現間隔・抽選、ドロップ抽選、ショットパターン、難易度曲線、ウェーブ、ボス出現判定
- [x] 効果音（`src/game/audio.ts`）: Web Audio API 合成（射撃・爆発・被弾・パワーアップ・シールド・ボス警告/撃破・ゲームオーバー）
- [x] ゲームエンジン（`src/game/engine.ts`）: Canvas 2D ループ、オブジェクトプール（弾・敵弾・敵・パーティクル・フローター・パワーアップ）、画面シェイク、コード背景スクロール＋星空
- [x] 敵5種＋ボス「本番障害」（狙撃/放射/拡散の3攻撃パターン、HPは React HUD のバーに表示）
- [x] パワーアップ2種（ショット強化Lv.1-5、テストカバレッジシールド）
- [x] Reactシェル: タイトル / HUD（スコア・ウェーブ・残機・ショットLv・シールド・ボスHP）/ ポーズ（P・Esc・ボタン）/ ゲームオーバー（スコア・ハイスコア保存・リトライ）
- [x] 入力: ポインタ（マウス/タッチドラッグ）、矢印キー・WASD、自動連射
- [x] テスト: Vitest 23件（logic 21件 + App スモーク 2件）全パス
- [x] ビルド: `npm run build` 成功
- [x] GitHub Actions: CI（test + build）/ Deploy to GitHub Pages ワークフローを配置
- [x] GitHub へ push 済み（初期コミット: README、続いて本体コミット `91ffcba`）
- [x] CI: **success** を確認
- [ ] Deploy: build は成功するが `configure-pages` で失敗中（GitHub Pages 未有効化のため。Pages 有効化後に再実行が必要）

## メモ

- 論理座標は 480x640 固定、devicePixelRatio（最大2）で高解像度化
- 難易度: 出現間隔 880ms→300ms、敵速度・HP が時間で上昇、ボスは45秒間隔で出現し回数ごとに強化
