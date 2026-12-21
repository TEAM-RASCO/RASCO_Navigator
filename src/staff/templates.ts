// Category templates for new articles (REV.05 Q162). Japanese originals; translators work from the saved text.
export interface ArticleTemplate { id: string; kind: 'news' | 'wiki'; label: string; title: string; md: string }
export const ARTICLE_TEMPLATES: ArticleTemplate[] = [
  { id: 'blank-news', kind: 'news', label: '白紙（ニュース）', title: '', md: '' },
  { id: 'update', kind: 'news', label: 'アップデートのお知らせ', title: '【アップデート】〇〇 ver.0.0.0 を配信しました',
    md: '〇〇の最新版 ver.0.0.0 を配信しました。\n\n## 主な変更点\n\n- 追加：\n- 変更：\n- 修正：\n\n## 注意事項\n\n- \n\n## 配信日時\n\n2026年〇月〇日 〇時（日本時間）' },
  { id: 'maintenance', kind: 'news', label: 'メンテナンス', title: '【メンテナンス】〇月〇日 〇時〜〇時',
    md: '下記の日時にメンテナンスを行います。メンテナンス中はプレイできません。\n\n## 日時\n\n2026年〇月〇日 〇時〜〇時（日本時間・終了時刻は前後する場合があります）\n\n## 対象\n\n- \n\n## 内容\n\n- \n\nご不便をおかけしますが、ご理解のほどよろしくお願いいたします。' },
  { id: 'incident', kind: 'news', label: '不具合・障害', title: '【不具合】〇〇について',
    md: '現在、以下の不具合を確認しています。\n\n## 現象\n\n- \n\n## 発生日時\n\n2026年〇月〇日 〇時ごろから\n\n## 対応状況\n\n調査中です。進展があり次第、この記事でお知らせします。\n\n## 回避方法\n\n- ' },
  { id: 'event', kind: 'news', label: 'イベント', title: '【イベント】〇〇を開催します',
    md: '〇〇を開催します。\n\n## 期間\n\n2026年〇月〇日 〇時 〜 〇月〇日 〇時（日本時間）\n\n## 内容\n\n- \n\n## 参加方法\n\n1. \n2. ' },
  { id: 'release', kind: 'news', label: '新作・リリース', title: '〇〇 を公開しました',
    md: 'TEAM RASCO の新作「〇〇」を公開しました。\n\n## どんなゲーム？\n\n\n\n## 遊び方\n\n- \n\n## 動作環境\n\n- ' },
  { id: 'blank-wiki', kind: 'wiki', label: '白紙（Wiki）', title: '', md: '' },
  { id: 'wiki-item', kind: 'wiki', label: 'Wiki：アイテム', title: '〇〇（アイテム）',
    md: '〇〇は、〇〇で手に入るアイテムです。\n\n## 入手方法\n\n- \n\n## 効果\n\n- \n\n## 関連\n\n- ' },
  { id: 'wiki-character', kind: 'wiki', label: 'Wiki：キャラクター', title: '〇〇（キャラクター）',
    md: '〇〇は、〇〇に登場するキャラクターです。\n\n## 概要\n\n\n\n## 登場する場所\n\n- \n\n## 関連\n\n- ' },
  { id: 'wiki-guide', kind: 'wiki', label: 'Wiki：攻略・手順', title: '〇〇のやり方',
    md: '〇〇の手順をまとめます。\n\n## 必要なもの\n\n- \n\n## 手順\n\n1. \n2. \n3. \n\n## コツ\n\n- ' },
];
