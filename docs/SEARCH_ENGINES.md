# 検索エンジン・AI 検索への登録

## 自動でやっていること（毎回のデプロイで）
- `sitemap.xml`：公開中のページ（ゲーム・公開済みニュース・承認済み Wiki・作者）だけを列挙。予約記事や未承認 Wiki は入らない。
- `robots.txt`：全クローラー許可（ChatGPT の OAI-SearchBot、Googlebot、Bingbot 等）、`/admin` のみ除外、Sitemap の場所を記載。
- ページごとの `index.html`（HTTP 200 + canonical）。GitHub Pages は直リンクを 404.html で返すと **HTTP 404** になり検索に載らないため。
- IndexNow 通知（`scripts/indexnow.mjs`、pages ワークフローの `indexnow` ジョブ）：デプロイ後に全 URL を api.indexnow.org へ送信。
  Bing（ChatGPT 検索・Copilot・DuckDuckGo・Yahoo が利用）、Yandex、Naver、Seznam、Yep などの参加エンジンに共有される。
  `SITE_ORIGIN` が設定されているときだけ動き、失敗してもデプロイは止めない。
- 所有確認の meta タグ：下の Variables を入れると `<head>` に自動で入る（未設定ならタグなし）。

**サイトを更新しても、登録のやり直しは不要。** Google は登録済みサイトマップを自分で読み直し、他は IndexNow で即時通知される。

## 前提
`https://teamrasco.website/` で公開されていること（docs/DEPLOYMENT.md の「ドメイン」手順）。リポジトリ Variables に
`SITE_BASE=/`、`SITE_ORIGIN=https://teamrasco.website` が必要。

## 一度だけの登録（オーナーの各アカウントで）
| 登録先 | 効果 | 所有確認の方法 | 登録後 |
|---|---|---|---|
| Google Search Console | Google 検索・Gemini | **ドメイン プロパティ**＋スタードメインの DNS に TXT レコード（推奨）／または meta → `SITE_VERIFY_GOOGLE` | サイトマップに `sitemap.xml` を送信 |
| Bing Webmaster Tools | Bing・**ChatGPT 検索**・Copilot・DuckDuckGo・Yahoo・Ecosia | 「Google Search Console からインポート」が最短／または meta → `SITE_VERIFY_BING`（`msvalidate.01` の値） | サイトマップ送信（インポート時は自動） |
| Yandex Webmaster | Yandex | DNS TXT（スタードメイン）／または meta → `SITE_VERIFY_YANDEX` | Indexing → Sitemap files に送信 |
| Naver Search Advisor | Naver | meta → `SITE_VERIFY_NAVER` | 요청 → 사이트맵 제출 に送信、RSS に `feed.xml` |
| Seznam Webmaster | Seznam.cz | meta → `SITE_VERIFY_SEZNAM`（`seznam-wmt` の値） | サイトマップ送信 |
| Baidu 资源平台（任意） | Baidu | meta → `SITE_VERIFY_BAIDU` | 中国の電話番号が必要なため任意 |
| Yep / ChatGPT / Perplexity / Brave / Apple | — | 登録窓口なし | robots.txt で許可済み。Yep は IndexNow、ChatGPT は Bing 経由 |

meta タグ方式の値は Settings → Secrets and variables → Actions → **Variables** に入れて pages を再実行（公開される値なので Secrets ではない）。
`content="…"` の中身だけを入れる。

## IndexNow のキー
既定キーは `.github/workflows/pages.yml` に記載（公開前提の値で秘密ではない）。変えるときは Variables の `INDEXNOW_KEY`。
