# 0003. 技術スタックと公開形態

- 日付: 2026-12-03
- ステータス: 採用

## コンテキスト

事前の計画 (PC/スマホ) と当日のスマホ利用の両方を想定する。サーバー側で保持すべきデータはない。

## 決定

- Vite + React + TypeScript (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) の静的サイトとする。
- テストは Vitest。経路計算などのドメインロジックは React に依存しない純粋関数として `src/domain/` に置き、TDD で実装する。
- 経路計算は Web Worker で実行し、UI をブロックしない。
- 保存は localStorage、端末間の受け渡しは選択内容を埋め込んだ共有 URL で行う (サーバー不要)。

## 結果

- GitHub Pages などに静的に配置できる。
- ログインや端末間の自動同期はできない (共有 URL で代替)。
