import type { ProfileLink } from '../services/profiles';

export type Role = 'OWNER' | 'CO_FOUNDER' | 'ADMINISTRATOR' | 'EDITOR' | 'TRANSLATOR' | 'REVIEWER';
export const ROLES: Role[] = ['OWNER', 'CO_FOUNDER', 'ADMINISTRATOR', 'EDITOR', 'TRANSLATOR', 'REVIEWER'];
export interface StaffContext {
  role: Role; status: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED'; author_id: string; staff_code: string | null;
  display_name: string; title_label: string | null; team: string | null; bio: string | null; languages: string[] | null;
  profile_url: string | null; public_visible: boolean; mfa_required: boolean; aal: string; capabilities: string[];
  avatar_path?: string | null; cover_path?: string | null; links?: ProfileLink[] | null; site_id?: string | null; can_rename?: boolean;
}

/** Server errors shown in plain Japanese; the raw message is kept only for unknown cases. */
export function errText(e: { code?: string; message?: string } | null | undefined): string {
  const m = `${e?.code ?? ''} ${e?.message ?? ''}`;
  if (/PGRST202|PGRST205|Could not find the (function|table)|Bucket not found/i.test(m)) return 'この機能のデータベース更新がまだ適用されていません。適用すると使えます（docs/SUPABASE.md）。';
  if (/name change/.test(m)) return '表示名はオーナー・共同創設者・管理者が変更できます。変更したいときは管理者に伝えてください。';
  if (/media in use/.test(m)) return 'この画像は記事などで使われているため、削除できません。先に使っている場所から外してください。';
  if (/hide it first/.test(m)) return '先に非公開にしてから削除してください。';
  if (/invalid entry|invalid links/.test(m)) return '入力内容が条件に合いません（必須項目・文字数・URL の形式を確認してください）。';
  if (/exceeded the maximum allowed size|Payload too large/i.test(m)) return 'ファイルが大きすぎます。';
  if (/40001|version conflict/.test(m)) return '他の人が先に更新しました。最新の内容を読み込み直してから編集してください。';
  if (/42501|permission denied/.test(m)) return 'この操作を行う権限がありません。';
  if (/last active owner|last owner/i.test(m)) return '最後の有効なオーナーは変更・停止できません。';
  if (/invalid transition/.test(m)) return 'この状態からはその操作はできません。';
  if (/duplicate key|unique/.test(m)) return '同じ URL 名（スラッグ）の記事がすでにあります。';
  if (/stale/.test(m)) return '原文が更新されています。翻訳を更新してから確認してください。';
  if (/check constraint|violates/.test(m)) return '入力内容が条件に合いません（文字数や形式を確認してください）。';
  if (/Failed to fetch|NetworkError|offline/i.test(m)) return '通信できませんでした。接続を確認してください。';
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(e?.message ?? '')) return e!.message!; // already a sentence for the reader
  return `エラー: ${e?.message ?? '不明なエラー'}`;
}

export const STATUS_JA: Record<string, string> = { draft: '下書き', in_review: 'レビュー待ち', approved: '承認済み', published: '公開中', archived: 'アーカイブ' };
export const LOCALE_STATUS_JA: Record<string, string> = { DRAFT: '下書き', MACHINE_TRANSLATED: '機械翻訳（未確認）', IN_REVIEW: '確認中', VERIFIED: '確認済み', STALE: '原文更新により要更新' };
export const fmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export const ROLE_JA: Record<Role, string> = {
  OWNER: 'オーナー', CO_FOUNDER: '共同創設者', ADMINISTRATOR: '管理者', EDITOR: '編集者', TRANSLATOR: '翻訳者', REVIEWER: 'レビュー担当',
};

