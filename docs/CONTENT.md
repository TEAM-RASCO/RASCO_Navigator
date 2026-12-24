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

## Wiki の追加項目
`category`（games / organizations / characters / locations / products / events / universes）、`summary`、`infobox`、`related`、`sources`、`status: "wip"`（制作中）。
本文では `[表示名](/wiki/<id>)` で内部リンク、`[表示名](https://…)` で外部リンクを書けます。
`spoilers: true` で「ネタバレなし / 全文」の切り替えが出ます。`body` は常にネタバレなしの文章にし、ネタバレは `spoilerBody` に書きます（検索と ZIP には含まれません）。
公開リポジトリなので、`spoilerBody` の内容も誰でも読める点に注意してください。

## 寄付
リポジトリ Variables の `DONATE_URL`（ローカルは `VITE_DONATE_URL`）に TEAM RASCO の寄付ページ（https）を設定すると寄付ボタンが出ます。空なら「準備中」の文だけです。
