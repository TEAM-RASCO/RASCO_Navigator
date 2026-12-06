# RASCO Navigator — TEAM RASCO 公式ポータル

MAKE WORLDS. MOVE PEOPLE.

静的サイト（Vite + React + TypeScript）。サーバー不要で、無料の静的ホスティングにそのまま置けます。
外部サービス（投票・フォーム・Discord・メール）はすべて **未設定** の状態で出荷しており、確定した値を入れるまで「準備中」と表示します。

## 必要なもの
- Node.js 22 以上 / npm 10 以上

## ローカルで動かす
```bash
npm ci
npm run dev          # 開発サーバー http://localhost:5173
```

## ビルドと確認
```bash
npm run build        # 内容チェック → 型チェック → 本番ビルド → 404.html / sw.js / Wiki ZIP 生成
npm run preview      # 本番ビルドを http://localhost:4173 で表示
npm test             # 単体テスト（内容・ロゴの原本一致・6言語・コントラスト・サニタイズ・投票アダプタ等）
CHROME_PATH=/usr/bin/google-chrome npm run test:e2e   # ブラウザ受け入れテスト（preview 起動中に実行）
npm run scan         # 秘密情報・非公開パス・ゲームソース・巨大ファイルの混入チェック
```

## 単一 HTML ファイル版
```bash
npm run build:single   # dist-single/rasco-navigator.html（約 2.5MB）
```
JS・CSS・ロゴ・ゲーム画面（960px）・Wiki ZIP をすべて 1 ファイルに埋め込みます。ダブルクリックでそのまま開けます（file://）。
通常版との違い：ページの URL が `#/games` 形式、オフライン用 Service Worker とアプリのインストールはなし（1 ファイルでは仕組み上使えないため）、画像は 960px の 1 サイズのみ。

## 構成
| パス | 内容 |
|---|---|
| `src/app/` | 画面の骨格（設定・ルーター・効果音） |
| `src/ui/` | ツールバー、サイドバー、起動画面、ゲームカード、オリジナルアイコン |
| `src/pages/` | ホーム、ゲーム、ゲーム詳細、ニュース、Wiki、ダウンロード、コミュニティ、TEAM RASCOについて、設定 |
| `src/content/` | 公開データ（`catalog.json` / `news.json` / `wiki.json`）とスキーマ検証 |
| `src/i18n/` | 表示言語 6 種（ja 正本 / en / ru / ko / fr / ar） |
| `src/styles/` | デザイントークン（4 テーマ）とレイアウト |
| `src/services/` | ニュース HTML サニタイズ、Markdown、投票アダプタ |
| `src/config/site.ts` | 外部リンク等の設定（`.env.example` 参照、値は未設定） |
| `public/brand/` | 支給ロゴ 8 点（原本のまま、バイト不変） |
| `public/icons/` | 支給ロゴから切り出した PWA アイコン（派生物、別名） |
| `public/media/games/<id>/` | 実際のゲーム画面（確認済みのもののみ、WebP） |
| `scripts/` | ビルド後処理、Service Worker テンプレート、漏えいスキャン |
| `tests/` | 単体テスト（vitest）とブラウザ受け入れテスト |
| `docs/` | 内容の更新方法、デプロイ、投票バックエンド |

## 内容の更新
`docs/CONTENT.md` を参照。ゲーム情報・ニュース・Wiki は JSON を編集してプルリクエストを出すだけです。
未確認の公開日・リンク・数値は入れないでください（スキーマ検証で弾かれます）。

## 公開について
デプロイ・ドメイン設定・外部サービス登録はまだ行っていません。手順は `docs/DEPLOYMENT.md` に記載しています。実行には別途承認が必要です。

## 管理者モード

`/admin` でニュース・Wiki・ゲーム情報をブロック式に編集し、GitHub のプルリクエストとして送信できます。準備とトークンの作り方は [docs/ADMIN.md](docs/ADMIN.md) を参照してください。
