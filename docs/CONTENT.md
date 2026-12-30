# 内容の更新方法

## ゲーム（src/content/catalog.json）
- `status`: `planned` / `upcoming` / `in_development` / `released`
- `releaseDate`: 確定・公表済みのときだけ `YYYY-MM-DD`。それ以外は `null`（画面には「未定」）
- `playUrl`: `released` のときだけ https のリンク。それ以外は `null`
- `media`: 実際のゲーム画面のみ。各項目に `captureId`（非公開の撮影記録と対応）、`alt` と `caption`（ja 必須、en 推奨）
- `mediaStatus`: 画像があれば `available`、ないときは `not_available` / `awaiting_capture` / `blocked`

画像は 480 / 960 / 1920px の WebP を `public/media/games/<id>/<captureId>-<幅>.webp` に置きます（元画像より大きくしない）。
`npm test` が、ファイルの有無・実寸・未登録ファイルの混入を検査します。

## ニュース（src/content/news.json）
```json
{ "id": "2026-12-12-site-open", "date": "2026-12-12", "title": { "ja": "…", "en": "…" },
  "bodyHtml": "<p>本文（日本語）</p>", "image": null, "attachments": [], "gameIds": ["almaz-online"] }
```
本文の HTML は表示時に許可リスト方式で無害化されます（script・iframe・イベント属性・javascript: リンクは除去）。
画像・動画・音声は `public/news/` に置き `/news/...` で参照するか、https の URL を使います。

## Wiki（src/content/wiki.json）
日本語が正本。`body.ja`（Markdown：## 見出し、- 箇条書き、段落）と任意の `body.en`。
`approvedForPublic: true` のものだけが掲載され、ビルド時に AI 向け ZIP（`/downloads/rasco-wiki-public.zip`）にも入ります。

## 表示言語（src/i18n/locales/）
ja が正本。キーを追加したら 6 言語すべてに追加してください（テストで検査）。ru / ko / fr / ar は実装者による下訳なので、公開前にネイティブ確認を推奨します。

## 公開作品ページ（catalog.json の `release`）
`release` を持つゲームは専用ページ（`/games/<id>`）になります。紹介文・基本情報・難易度・パッチノート URL・クレジット・関連 Wiki（`wikiIds`）を持ちます。
`controls` / `environment` は未確認なら `null`（画面には「未確認」と表示）。画像は通常どおり `media` に追加し、`mediaStatus` を `available` にするとギャラリーとメインビジュアルに出ます。

## 大きな紹介ページ（catalog.json の `showcase` と `cutouts`）
`showcase` を持つゲームは、画面いっぱいの紹介ページ（`src/pages/Showcase.tsx`、`src/styles/showcase.css`）になります。いまは DEMESNE ONLINE WARS だけです。
- `cutouts`: ゲーム内で撮って背景を抜いた人物・車・武器。`media` と同じ置き方（`<captureId>-<幅>.webp`、背景は透明）。横の文章と同じ内容なら `alt` は `null`
- `showcase`: 各場面の文章（ja 必須、en 推奨）と、使う画像の `captureId`。存在しない画像を指すと `npm test` が止めます
- `showcase.assets`: 画像に写っている CC BY 4.0 の3Dモデルの作者名とリンク。画像を差し替えて写るものが変わったら、ここも直します
- 数字（建物の数、武器の数など）はゲーム側のデータから写したものです。ゲームが変わったら直します

## 開発を止めた作品
`status` を `halted`（開発停止）にすると、一覧では画像なしの1行、個別ページは名前・状態・一文だけになります。`order` を一番大きくして最後に置きます。

## Wiki の追加項目
`category`（games / organizations / characters / locations / products / events / universes）、`summary`、`infobox`、`related`、`sources`、`status: "wip"`（制作中）。
本文では `[表示名](/wiki/<id>)` で内部リンク、`[表示名](https://…)` で外部リンクを書けます。
`spoilers: true` で「ネタバレなし / 全文」の切り替えが出ます。`body` は常にネタバレなしの文章にし、ネタバレは `spoilerBody` に書きます（検索と ZIP には含まれません）。
公開リポジトリなので、`spoilerBody` の内容も誰でも読める点に注意してください。

## 寄付
リポジトリ Variables の `DONATE_URL`（ローカルは `VITE_DONATE_URL`）に TEAM RASCO の寄付ページ（https）を設定すると寄付ボタンが出ます。空なら「準備中」の文だけです。

## 管理画面から入れるもの（GitHub の変更は不要）
| 内容 | 場所 | 出るところ |
|---|---|---|
| プロフィール画像・カバー・リンク・名前 | 自分のプロフィール | ブログ、投稿者ページ |
| 画像と PDF | 画像・資料 | ブログ、記事、ティザー、アーカイブで使う |
| 稼働状況・障害・ティザー・アーカイブ資料 | 稼働状況・告知 | ネットワーク状況、ホーム、作品一覧、アーカイブ |
| 連絡先・支援リンク、Discord（公開／閉鎖済み） | サイト設定 | コミュニティ |
| ボタンや見出しの文言（言語ごと） | 画面の文言 | サイト全体 |

`catalog.json` の `discordClosed: true` は、データベースが未更新のときに「閉鎖済み」と表示するための値です。データベースがあるときは、管理画面の設定が優先されます。
