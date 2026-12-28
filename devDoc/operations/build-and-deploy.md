# ビルドと公開

台本暗記アプリを静的なウェブサイトとしてビルドし、GitHub Pages で公開する。アプリの利用者向け仕様は [要件・仕様書](../design/specification.md) を参照。

## 開発用プレビュー

Node.js のバージョンは [`.nvmrc`](../../.nvmrc) に従う。現在の指定は Node.js 24。

| コマンド | 用途 |
| --- | --- |
| `npm ci` | ロックファイルに従って依存関係をインストールする。 |
| `npm run dev` | 開発サーバーを起動する。 |
| `npm run build:dev` | サンプル台本を含む開発用の静的ファイルを `dist-dev/` に出力する。 |
| `npm run preview -- --outDir dist-dev` | 開発用ビルドをローカルでプレビューする。 |

開発用の台本一覧から [通常のサンプル台本](../../src/samples/until-the-rain-stops.txt) と [長文表示確認用台本](../../src/samples/layout-stress-test.md) を開ける。長文表示確認用台本は、長いセリフ、複数行の本文、長い話者名、多数のセリフとト書きの表示を確認するために使う。

対応要望は [サンプル台本とビルド](../request/requirements.md#サンプル台本とビルド)。コマンドは [package.json](../../package.json) を参照。

## 本番ビルドと検証

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:build
```

- `npm test` は Markdown の入出力や入力検証を確認する。
- `npm run build` は本番用の静的ファイルを `dist/` に出力する。ローカルでこの成果物を確認するには `npm run preview` を使う。
- `npm run test:build` は `dist/` が生成された後に実行する。エントリーページが `/book_memorizer/` 配下の JavaScript を参照し、そのファイルが存在することを確認する。両サンプルの代表テキストと一覧の読み込みボタンの文言が本番成果物に含まれないことも検査する。

対応要望は [ホスティング](../request/requirements.md#ホスティング) と [サンプル台本とビルド](../request/requirements.md#サンプル台本とビルド)。設定と検査内容は [Vite 設定](../../vite.config.ts)、[書式テスト](../../tests/script-format.test.mjs)、[成果物テスト](../../tests/pages-build.test.mjs) を参照。

## URL 登録の動作確認

URL 登録画面に [テスト台本の raw URL](https://raw.githubusercontent.com/mirai-is-here/book_memorizer/master/examples/url-import/public-url-demo.md) を入力する。GitHub リポジトリの `master` から直接取得し、共有リンクから自動取得されることと、登録時に保存されることを確認する。テスト用の [Markdown 原本](../../examples/url-import/public-url-demo.md) は Pages の配信物に含めない。

## GitHub Pages への公開

- GitHub リポジトリの **Settings → Pages → Build and deployment** で、公開元に **GitHub Actions** を選ぶ。公開パスは Vite 設定の `/book_memorizer/` を使用する。
- ワークフローは `master` 宛てのプルリクエスト、`master` へのプッシュ、**Actions** からの手動実行で起動する。いずれも本番ビルドと検証を実行する。
- 公開は `master` へのプッシュ、または `master` を選んだ手動実行で、検証に成功した場合に行う。公開用アーティファクトには `dist/` を使う。公開先はデプロイジョブの `github-pages` 環境の URL から開ける。

対応要望は [ホスティング](../request/requirements.md#ホスティング) と [サンプル台本とビルド](../request/requirements.md#サンプル台本とビルド)。起動条件と公開先は [Pages ワークフロー](../../.github/workflows/pages.yml) を参照。

## 手動での公開

公開したい作業ブランチで、リポジトリのルートから実行する。Bash、Git、npm、GitHub CLI（`gh`）と、`origin` へのプッシュおよび GitHub Actions の実行結果を参照できる認証が必要。

```sh
bash scripts/deploy-pages.sh --status
bash scripts/deploy-pages.sh
```

`--status` は作業ブランチ、変更の概要、`origin` の公開先とブランチの位置、Actions の状態を確認する。`--help` は使い方を表示する。

1. 表示されたブランチと変更内容を確認する。追跡済みの変更はすべてコミット対象になる。未追跡ファイルも含める場合は、案内に従い `INCLUDE` を入力する。コミットが必要な場合はメッセージを入力する。
2. 表示された `DEPLOY ブランチ名` をそのまま入力して承認する。承認後、スクリプトは変更を作業ブランチにコミットし、リモートの履歴をマージする。公開候補のコミットを隔離した作業コピーで、本番ビルドと検証を実行する。
3. 検証が成功すると `master` を fast-forward し、作業ブランチと `master` を `origin` へまとめてプッシュする。スクリプトは GitHub Actions の結果を監視する。公開に成功したら、デプロイジョブの `github-pages` 環境の URL からサイトを開ける。

対応要望は [手動での公開](../request/requirements.md#手動での公開)。実装は [公開スクリプト](../../scripts/deploy-pages.sh) を参照。
