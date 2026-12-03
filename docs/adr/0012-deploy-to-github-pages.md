# 0012. GitHub Pages に GitHub Actions でデプロイする

- 日付: 2026-12-03
- ステータス: 採用 (ADR 0003 の「静的に配置」を具体化)

## コンテキスト

リポジトリ `shimonhaga/market-routing` (公開) を GitHub Pages で公開したい。プロジェクトサイトのため、URL は `https://shimonhaga.github.io/market-routing/` というサブパスになる。

## 決定

- Vite の `base` を、ビルドとそのプレビュー (`vite preview`) では `/market-routing/` にする。開発サーバーでは `/` のままにする。
  - `vite preview` には `command: 'serve'` が渡されるため、`isPreview` も条件に含める。
- `.github/workflows/deploy.yml` で、`master` への push (と手動実行) をきっかけにデプロイする。
  - `npm ci` → `npm test` → `npm run build` の順に実行し、テストが失敗したら公開しない。
  - 成果物の `dist/` は `actions/upload-pages-artifact` でアップロードし、`actions/deploy-pages` で公開する。
- リポジトリの Pages 設定で、公開元 (build_type) を「GitHub Actions」にする。

## 結果

- `master` に push するたびに自動で公開される。テストが通らない変更は公開されない。
- 共有 URL は `location.origin + location.pathname` から組み立てているので、サブパスでもそのまま使える。
- 独自ドメインに移す場合や、リポジトリ名を変える場合は、`base` を変更する必要がある。
