# Supabase 設定手順（アカウント・記事管理・投票・問い合わせ）

この手順は **TEAM RASCO の契約資格のある管理者** が行います。秘密鍵（secret / service_role キー、メール送信キー）は
チャット・GitHub・ZIP・`VITE_` 変数に貼らないでください。サイトは秘密鍵を `VITE_SUPABASE_PUBLISHABLE_KEY` に入れても受け付けません。

## 現在の状態（2026-12-30）
| 項目 | 状態 |
|---|---|
| プロジェクト | `RASCO Navigator`（ref `xqmdvvjjrtwlmctraali`、無料プラン、PostgreSQL 17） |
| マイグレーション | 5 本適用済み（`rasco_core` / `master_spec_enums` / `master_spec_access` / `auth_automation` / `service_role_grants`）。**`20261220…` 以降の 6 本は未適用**（下の「未適用の更新を適用する」） |
| Edge Functions | `staff-invite`（JWT 必須）・`support-submit`（JWT なし、関数内で検証）を配置済み |
| サイト | `pages.yml` に公開 URL と publishable key を既定値として設定（Variables で上書き可） |
| 関数の設定 | 不要になりました：許可オリジンと招待後の戻り先は既定で `https://teamrasco.website`、回数制限用のソルトはデータベース内で自動生成（だれも見ていない値）。必要なら Secrets で上書きできます |
| 最初のオーナー | **自動**：ダッシュボードの「Invite user」で招待された人が招待を受け入れると、オーナーがまだいない場合に限り 1 回だけ OWNER（表示名 Cartoon）になります。一般の登録・匿名・2 人目以降は対象外。手動の SQL は不要 |
| 一時停止対策 | `supabase-keepalive.yml` が 1 日 1 回、公開データを読み込みます（無料。停止を完全に防ぐ保証はありません） |
| 所有者の操作が必要 | URL 設定（Site URL / Redirect URLs）、Cartoon 本人の招待、2 段階認証の登録。投票を使う場合は匿名サインインの有効化 |
| 問い合わせ・ご意見 | **受付中（手動返信）**：返信先メールアドレスは必須（形式を検査）。内容はデータベースに保存され、スタッフが `/admin` → 問い合わせで確認し、「メールで返信」から自分のメールアプリで返信 → 状態を「返信済み」にします。自動メール送信は使っていません（外部サービス登録が必要なため）。`SUPPORT_QUEUE_WHEN_DISABLED=false` で受付停止 |

## 構成
| 部分 | 場所 |
|---|---|
| データベース（表・権限・RLS） | `supabase/migrations/20261206000100_rasco_core.sql` |
| 問い合わせ受付・メール送信 | `supabase/functions/support-submit`（公開。入力検証・回数制限・保存・2宛先送信） |
| スタッフ招待 | `supabase/functions/staff-invite`（スタッフのログインが必要。サーバー側で `staff.manage` を再確認） |
| 関数の設定 | `supabase/config.toml`（support-submit は `verify_jwt = false`、staff-invite は `true`） |
| サイト側 | `VITE_SUPABASE_URL` と `VITE_SUPABASE_PUBLISHABLE_KEY` だけ（どちらも公開前提の値） |

## 1. プロジェクトを用意（テスト用 → 本番用の順）
1. https://supabase.com/dashboard で TEAM RASCO 管理下の組織にプロジェクトを作成（無料プラン。1週間操作がないと一時停止する点に注意）。
2. 手元で CLI を使う場合:
   ```sh
   npx supabase login
   npx supabase link --project-ref <プロジェクトID>
   npx supabase db push            # migrations を適用
   npx supabase functions deploy support-submit
   npx supabase functions deploy staff-invite
   ```
3. Project Settings → API Keys で **Publishable key** と Project URL を確認し、ホスティングの環境変数（GitHub なら Settings → Secrets and variables → Actions → Variables）に `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` として登録（pages.yml がビルド時に `VITE_` 変数へ渡します）。

## 未適用の更新を適用する（所有者・5 分）
2026-12-30 時点の本番データベースで確認したこと：適用済みは最初の 5 本だけで、匿名サインインは無効でした。このため次の 2 つが必要です。
1. **SQL を 1 回貼り付けて実行**：ダッシュボード → SQL Editor → New query に `supabase/apply/latest.sql` の中身をすべて貼り付けて Run。1 つのトランザクションなので、途中で失敗したら何も変わりません。何度実行しても安全です。このファイルは `node scripts/build-apply.mjs` で次の 6 本から作ります。
   - `20261220000100_milo_access_removed`：Milo のアカウントのすべての権限を外す（スタッフ／停止中、ログイン中のセッションも終了。1 回だけ行い、後でオーナーが戻した設定は上書きしない）
   - `20261220000200_blogs`：チームブログと創業者 2 人の個人ブログ
   - `20261221000100_reactions_views`：記事のリアクション、閲覧数、機能ごとの緊急停止
   - `20261224000100_games_lineup`・`20261230000100_demesne_online_wars`：作品の一覧を現在のサイトに合わせる
   - `20261231000100_profiles_media_site`：プロフィール画像と名前の履歴、ブログに現在のプロフィール名を表示、画像・資料の置き場所（Storage のバケット `avatars` と `media`）、稼働状況・障害・ティザー・アーカイブ・連絡先リンク、画面の文言の修正、閉鎖済みの Discord
2. **匿名サインインを有効にする**：Authentication → Sign In / Providers → **Allow anonymous sign-ins** をオン → Save。これで「期待度の投票」と記事のリアクションが使えるようになります（オフのままだと「準備中」と表示されます）。
3. **受付関数を配置し直す**：`npx supabase functions deploy support-submit`。お問い合わせの対象に MERIDIAN と DEMESNE が加わります（配置するまでは、サイトが「その他」として作品名つきで送ります）。

確認：サイトの `/blog` に 3 つのブログが並び、個人ブログの名前が管理画面のプロフィールの表示名と同じで、ゲームのページで投票ボタンが押せれば完了です。

### プロフィール画像と名前
- 画像：`/admin` → 自分のプロフィール → プロフィール画像。切り抜いて保存すると、ブログ・投稿者ページにすぐ出ます。画像はブラウザの中で WebP に変換し、撮影場所などの情報を取り除きます。自分のフォルダーにしか書き込めません。
- 名前：ブログの名前・投稿者名・投稿者ページは、プロフィールの表示名をそのまま使います。変更できるのはオーナー・共同創設者・管理者です。公開済みのニュースと Wiki は、公開時の名前を保ちます。
- 投稿者ページ（`/authors/…`）との対応は、個人ブログの持ち主なら自動、それ以外はスタッフ画面の「プロフィール」で選びます。

## 2. 認証の設定（ダッシュボード）
- Authentication → URL Configuration: Site URL = `https://teamrasco.website`、Redirect URLs に `https://teamrasco.website/admin` を追加（GitHub Pages のサブパスで試す場合は `https://team-rasco.github.io/RASCO_Navigator/admin` も）。
- Authentication → Sign In / Providers: Email を有効、**一般の新規登録（Allow new users to sign up）は無効**（スタッフは招待のみ）。投票を使うなら **Allow anonymous sign-ins を有効**。
- 匿名サインインの悪用対策として Authentication → Attack Protection で CAPTCHA（Cloudflare Turnstile など）を推奨。CAPTCHA を有効にした場合、サイト側の対応は未実装のため投票は「準備中」表示になります（追加実装が必要）。
- Authentication → Rate Limits: 匿名サインインは既定で 1 IP あたり 1 時間 30 回。
- Multi-Factor: TOTP を有効（オーナー・共同創設者・管理者は 2 段階認証がないと何も操作できません）。
- Authentication → Emails → SMTP Settings: 招待・パスワード再設定メールを独自ドメインから送るために設定（標準の送信は回数制限が厳しい）。

## 3. 最初のオーナー（Cartoon）を作る — 1 回だけ
1. Authentication → Users → Invite user で Cartoon のログイン用メールに招待（または本人が一時的に許可した登録で作成）し、本人がリンクからパスワードを設定してメール確認を完了。
2. **自動化済み**：招待を受け入れた時点で OWNER になります（`auth_automation` マイグレーション）。自動登録が動かなかった場合だけ、SQL Editor で本人のユーザー ID を確認して実行:
   ```sql
   select public.bootstrap_first_owner('<CartoonのユーザーID>', 'Cartoon');
   ```
   オーナーが既にいると失敗します（2 回目以降は無効）。
3. Cartoon が `/admin` にサインイン → 2 段階認証を登録。

## 4. HITA（共同創設者）と他のスタッフ
Cartoon が `/admin` → スタッフ → 「スタッフを招待」で、HITA のメール・表示名・役割「共同創設者」を入力（詳しくは [HITA.md](HITA.md)）。
HITA はメールのリンクからパスワードを設定 → 「受け入れる」→ 2 段階認証を登録。パスワードは共有しません。

**Milo（2026-12-20〜）**：共同創設者ではなくなりました。マイグレーション `20261220000100_milo_access_removed` で
役割を「編集者」、状態を「停止」にし、ログイン中のセッションも終了します（停止中は何もできません）。
一般スタッフとして使うときは、Cartoon が `/admin` → スタッフで状態を「有効」に、役割を必要なものに変えてください。

## 5. 関数のシークレット（Edge Functions → Secrets、または CLI）
```sh
npx supabase secrets set ALLOWED_ORIGIN=https://teamrasco.website SITE_ORIGIN=https://teamrasco.website \
  RATE_LIMIT_SALT=<ランダム文字列> SUPPORT_CRON_SECRET=<ランダム文字列> SUPPORT_MAX_PER_HOUR=5
# メール送信を有効にする時だけ（送信元ドメインの SPF/DKIM 認証後）:
npx supabase secrets set SUPPORT_TO_RASCO=<TEAM RASCO 公式受信アドレス> SUPPORT_CC_MILO=<Milo 業務用アドレス> \
  SUPPORT_FROM=<認証済み送信元> MAIL_API_KEY=<送信サービスのキー> SUPPORT_DELIVERY_ENABLED=true
```
- 2 つの宛先がそろうまでフォームは「現在受け付けていません」を返します。`SUPPORT_QUEUE_WHEN_DISABLED=true` にすると、メール未設定でも保存だけ行い管理画面で確認できます（オーナーの承認後のみ）。
- `SUPABASE_URL` と API キー（`SUPABASE_SECRET_KEYS` など）は Supabase が自動で渡します。
- メールの実送信テストはオーナーの承認後に行ってください。それまでは `MAIL_PROVIDER=mock`。

## 6. 定期処理（Integrations → Cron、pg_cron）
- 毎日: `select public.support_purge_expired();`（対応完了から `support.retention_days_after_close` 日＝初期値 90 日で削除。日数はオーナーが確定）
- 10 分ごと: support-submit の `/retry` を `x-cron-secret: <SUPPORT_CRON_SECRET>` 付きで POST（送信失敗分を最大 4 回まで間隔を空けて再送。受理済みの宛先には再送しません）。

## 7. バックアップと戻し方
- 適用前に Database → Backups で状態を確認（無料プランは自動バックアップの範囲が限られるため、`npx supabase db dump -f backup.sql` で手元にも保存）。
- このマイグレーションは新しい表・関数を作るだけで既存データを消しません。問題があれば新しいマイグレーションで修正（forward-fix）。テスト用プロジェクトなら作り直しが最も安全です。

## 8. ローカル検証（実プロジェクト不要）
```sh
node tests/db/run.mjs     # PostgreSQL 16 にスキーマを適用し、権限・RLS・記事の流れ・投票・問い合わせを検証
npx vitest run            # 入力検証、2 宛先送信（モック）、投票・記事表示・診断情報など
```
