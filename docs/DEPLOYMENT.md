# デプロイ・ドメイン

**公開先は GitHub Pages に決定（2026-12-06、リポジトリは公開）。DNS 変更・ドメイン購入・課金は未実施で、実行には承認が必要です。**

## GitHub Pages（採用）
- `.github/workflows/pages.yml` が main への push（＝プルリクエストのマージ）ごとに、テスト → ビルド → 漏えいスキャン → Pages へ公開を行います。数分で反映されます。
- 初回だけ：リポジトリの Settings → Pages → Source を **GitHub Actions** にする。
- 公開 URL（ドメインなし）：`https://team-rasco.github.io/RASCO_Navigator/`。サイトは `VITE_BASE`（既定はリポジトリ名のパス）の下で動くようにビルドされます。
- サイトの設定値は、Settings → Secrets and variables → Actions → **Variables** で設定します（公開される値なので Secrets ではなく Variables）：
  `SITE_BASE`、`SITE_ORIGIN`、`ADMIN_REPO`、`DISCORD_URL`、`CONTACT_EMAIL`、`CONTACT_FORM_URL`、`FEEDBACK_FORM_URL`、`VOTE_API_BASE`。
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

## ドメイン（rascoalmaz.online・未確認）
1. 登録状況と所有者を確認（未確認）。
2. ホスティング側でカスタムドメインを追加し、指示された DNS レコード（CNAME など）を設定。HTTPS を有効化。
3. 確定したら `.env` に `VITE_SITE_ORIGIN=https://rascoalmaz.online` を設定（canonical 等に使用）。

## 環境変数
`.env.example` を参照。すべて任意。未設定なら該当機能は「準備中」と表示されます。
