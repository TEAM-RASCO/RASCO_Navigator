# 期待度投票のバックエンド（未設定）

サイト側は `src/services/votes.ts` のアダプタで実装済みです。`VITE_VOTE_API_BASE` が未設定の間は、ボタンは無効で「準備中」と表示し、件数も表示しません（偽の成功・偽の件数は出しません）。

## 必要な API（独立した無料枠のサーバーで実装する想定）
- `GET  {base}/games/{id}/interest` → `{ "normal": 0, "strong": 0, "mine": null }`
- `PUT  {base}/games/{id}/interest`、本文 `{ "choice": "normal" | "strong" | null }` → 同じ形
- 1人1ゲームにつき 1 票（ふつう／とても期待のどちらか一方、変更・取り消し可）。本人の識別と不正対策（レート制限、Cookie 発行、必要なら Turnstile 等）はサーバー側の責任。
- CORS はサイトのオリジンのみ許可。`credentials: include` を使うため Cookie は `SameSite=None; Secure`。
- 鍵はサーバーにだけ置く。ブラウザのバンドルに秘密は入れない。

件数は「関心の表明」であり、プレイ人数や販売数ではありません（画面にも明記）。
提供先・認証方式・不正対策ルールが決まり、実際に接続テストをしてから有効化してください。
