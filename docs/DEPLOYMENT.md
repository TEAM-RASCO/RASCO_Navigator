# デプロイ・ドメイン

**公開先は GitHub Pages に決定（2026-12-06、リポジトリは公開）。DNS 変更・ドメイン購入・課金は未実施で、実行には承認が必要です。**

## GitHub Pages（採用）
- `.github/workflows/pages.yml` が main への push（＝プルリクエストのマージ）ごとに、テスト → ビルド → 漏えいスキャン → Pages へ公開を行います。数分で反映されます。
- 初回だけ：リポジトリの Settings → Pages → Source を **GitHub Actions** にする。
- 公開 URL（ドメインなし）：`https://team-rasco.github.io/RASCO_Navigator/`。サイトは `VITE_BASE`（既定はリポジトリ名のパス）の下で動くようにビルドされます。
- サイトの設定値は、Settings → Secrets and variables → Actions → **Variables** で設定します（公開される値なので Secrets ではなく Variables）：
  `SITE_BASE`、`SITE_ORIGIN`、`ADMIN_REPO`、`DISCORD_URL`、`DONATE_URL`（TEAM RASCO の寄付ページ。空なら寄付ボタンは出ません）、`CONTACT_EMAIL`、`CONTACT_FORM_URL`、`FEEDBACK_FORM_URL`、`VOTE_API_BASE`。
- 独自ドメインをつないだら：Settings → Pages → Custom domain にドメインを入れて Enforce HTTPS をオン、Variables で `SITE_BASE=/`、`SITE_ORIGIN=https://<ドメイン>` を設定し、Actions の pages を再実行。
- 利用条件：GitHub Pages はオンラインビジネス（販売・決済が主目的のサイト、SaaS）には使えません。サイト容量 1GB、帯域の目安 月 100GB。

## 方針
- `npm run build` の `dist/` をそのまま静的ホスティングに置くだけで動きます（無料枠で運用可能）。
- 候補：Cloudflare Pages / GitHub Pages / Netlify など（どれも無料枠あり。容量・帯域・ビルド回数の上限は各サービスの最新条件を確認）。
- `dist/404.html` は `index.html` の複製で、直リンク・再読み込みに対応します。Cloudflare Pages / Netlify では SPA 設定（全パス → index.html）でも可。

## プレビューと本番
- プレビュー：プルリクエストごとのプレビュー URL（ホスティングの機能）で確認。
- 本番：main へのマージで本番に反映。
- ロールバック：ホスティングの「以前のデプロイに戻す」、または main で `git revert` してマージ。
- Service Worker はビルドごとにキャッシュ名が変わり、古いキャッシュは自動削除。利用者には「新しいバージョンがあります → 更新する」が表示されます。

## ドメイン（teamrasco.website）
オーナーから共有されたドメインは `teamrasco.website`（取得先: star8）です。DNS・HTTPS の状態は公開前にオーナーが確認してください。
1. GitHub の Settings → Pages → Custom domain に `teamrasco.website` を入力し、DNS の確認後に「Enforce HTTPS」を有効化。
2. DNS（取得先の管理画面）: apex に GitHub Pages の A/AAAA レコード、`www` に `team-rasco.github.io` の CNAME。メール用の MX/TXT は消さない。
3. リポジトリ Variables: `SITE_BASE=/`、`SITE_ORIGIN=https://teamrasco.website` を設定して pages ワークフローを再実行。

検索エンジンへの登録は [SEARCH_ENGINES.md](SEARCH_ENGINES.md) を参照。

## 環境変数
`.env.example` を参照。すべて任意。未設定なら該当機能は「準備中」と表示されます。
