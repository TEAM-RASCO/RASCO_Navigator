// Database integration tests: migrations + RLS + privileged functions against a throwaway local PostgreSQL.
// Usage: PGHOST=/tmp PGPORT=54329 PGUSER=postgres node tests/db/run.mjs
// It creates and drops its own database (rasco_test). Never point it at a real Supabase project.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const DB = 'rasco_test';
const env = { ...process.env, PGHOST: process.env.PGHOST ?? '/tmp', PGPORT: process.env.PGPORT ?? '54329', PGUSER: process.env.PGUSER ?? 'postgres' };
const psql = (args, input) => execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], { env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });

psql(['-d', 'postgres', '-c', `drop database if exists ${DB}`]);
psql(['-d', 'postgres', '-c', `create database ${DB}`]);
psql(['-d', DB, '-f', path.join(root, 'supabase/tests/supabase_shim.sql')]);
for (const f of fs.readdirSync(path.join(root, 'supabase/migrations')).sort()) psql(['-d', DB, '-f', path.join(root, 'supabase/migrations', f)]);
// No blanket table grants: like a current Supabase project, the service role only has what the migrations grant.

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const claims = (who, aal = 'aal2') => (who ? JSON.stringify({ sub: who, aal, role: 'authenticated' }) : '');

/** run SQL as a role with JWT claims; returns { ok, out, err } */
function as(role, who, sql, aal = 'aal2') {
  const pre = `begin; set local role ${role}; set local request.jwt.claims = '${claims(who, aal)}';`;
  try { return { ok: true, out: psql(['-d', DB, '-t', '-A'], `${pre}\n${sql};\ncommit;`).trim() }; }
  catch (e) { return { ok: false, err: String(e.stderr || e.message) }; }
}
const su = (sql) => psql(['-d', DB, '-t', '-A'], sql).trim();

const results = [];
const queue = [];
const test = (name, fn) => queue.push([name, fn]);
const expectOk = (r, m = '') => { if (!r.ok) throw new Error(`${m} expected success: ${r.err}`); return r.out; };
const expectDenied = (r, m = '') => { if (r.ok) throw new Error(`${m} expected failure but succeeded: ${r.out}`); return r.err; };
const eq = (a, b, m = '') => { if (String(a) !== String(b)) throw new Error(`${m} expected ${b}, got ${a}`); };

// ---- fixtures: test-only users (no real addresses)
const OWNER = U(1), CO = U(2), ADMIN = U(3), EDITOR = U(4), TRANS = U(5), REVIEWER = U(6), SUSP = U(7), STRANGER = U(8), VOTER = U(9), VOTER2 = U(10), INVITEE = U(11);
su(`insert into auth.users (id, email, email_confirmed_at) values
  ('${OWNER}', 'owner@test.invalid', now()), ('${CO}', 'co@test.invalid', now()), ('${ADMIN}', 'admin@test.invalid', now()),
  ('${EDITOR}', 'editor@test.invalid', now()), ('${TRANS}', 'tr@test.invalid', now()), ('${REVIEWER}', 'rv@test.invalid', now()),
  ('${SUSP}', 'susp@test.invalid', now()), ('${STRANGER}', 'x@test.invalid', now()), ('${INVITEE}', 'inv@test.invalid', now()),
  ('${VOTER}', null, null), ('${VOTER2}', null, null);`);

test('A01 automatic first owner: only a confirmed dashboard invitation, only once, nothing else', () => {
  const PUB = U(91), INV1 = U(92), INV2 = U(93), ANON = U(94);
  // public sign-up (no invited_at) confirming its e-mail: never an owner
  su(`insert into auth.users (id, email) values ('${PUB}', 'pub@test.invalid'); update auth.users set email_confirmed_at = now() where id = '${PUB}'`);
  // anonymous identity: skipped
  su(`insert into auth.users (id, email, invited_at, email_confirmed_at, is_anonymous) values ('${ANON}', null, now(), now(), true)`);
  eq(su(`select count(*) from public.staff_accounts`), '0', 'no owner from sign-up / anonymous');
  // invited but not yet confirmed: nothing; confirming the invitation makes them OWNER (ACTIVE)
  su(`insert into auth.users (id, email, invited_at) values ('${INV1}', 'inv1@test.invalid', now())`);
  eq(su(`select count(*) from public.staff_accounts`), '0', 'unconfirmed invite');
  su(`update auth.users set email_confirmed_at = now() where id = '${INV1}'`);
  eq(su(`select role || '/' || status from public.staff_accounts where user_id = '${INV1}'`), 'OWNER/ACTIVE');
  eq(su(`select p.display_name from public.staff_accounts s join public.public_author_profiles p using (author_id) where s.user_id = '${INV1}'`), 'Cartoon');
  // a second confirmed invitation is not promoted
  su(`insert into auth.users (id, email, invited_at) values ('${INV2}', 'inv2@test.invalid', now()); update auth.users set email_confirmed_at = now() where id = '${INV2}'`);
  eq(su(`select count(*) from public.staff_accounts`), '1', 'only once');
  // the trigger function is not callable by clients; the salt exists but is unreadable to them
  expectDenied(as('authenticated', INV2, `select public.auto_bootstrap_owner()`), 'client call');
  expectDenied(as('anon', null, `select value from public.app_settings where key = 'support.rate_limit_salt'`), 'salt read');
  eq(su(`select length(value #>> '{}') from public.app_settings where key = 'support.rate_limit_salt'`), '64');
  // clean up so the remaining tests start without an owner
  su(`delete from public.staff_accounts; delete from public.public_author_profiles; delete from auth.users where id in ('${PUB}','${INV1}','${INV2}','${ANON}')`);
});
test('S01 service role (Edge Functions) has exactly the table access it needs', () => {
  expectOk(as('service_role', null, `select count(*) from public.support_delivery`));
  expectOk(as('service_role', null, `update public.support_delivery set attempts = attempts where false`));
  expectOk(as('service_role', null, `select count(*) from public.support_tickets`));
  eq(as('service_role', null, `select length(value #>> '{}') from public.app_settings where key = 'support.rate_limit_salt'`).out, '64');
  expectDenied(as('service_role', null, `delete from public.support_tickets`), 'delete tickets');
  expectDenied(as('service_role', null, `select count(*) from public.staff_accounts`), 'staff table');
});
test('A02 first owner bootstrap only via service role, only once', () => {
  expectDenied(as('authenticated', OWNER, `select public.bootstrap_first_owner('${OWNER}', 'Owner')`), 'client bootstrap');
  expectOk(as('service_role', null, `select public.bootstrap_first_owner('${OWNER}', 'Owner')`));
  expectDenied(as('service_role', null, `select public.bootstrap_first_owner('${CO}', 'Second')`), 'second owner bootstrap');
  eq(su(`select role || ':' || status from public.staff_accounts where user_id = '${OWNER}'`), 'OWNER:ACTIVE');
});

test('A01 privileged roles need MFA (aal2); aal1 has no capabilities', () => {
  eq(as('authenticated', OWNER, `select public.has_cap('content.publish')`, 'aal1').out, 'f');
  eq(as('authenticated', OWNER, `select public.has_cap('content.publish')`).out, 't');
});

test('A02 invitations: owner invites co-founder and staff; invitee activates own account', () => {
  for (const [id, role, name] of [[CO, 'CO_FOUNDER', 'Co'], [ADMIN, 'ADMINISTRATOR', 'Admin'], [EDITOR, 'EDITOR', 'Editor'], [TRANS, 'TRANSLATOR', 'Tr'], [REVIEWER, 'REVIEWER', 'Rv'], [SUSP, 'EDITOR', 'Susp'], [INVITEE, 'EDITOR', 'Inv']])
    expectOk(as('service_role', null, `select public.register_invitation('${OWNER}', '${id}', '${role}', '${name}')`), role);
  eq(su(`select status from public.staff_accounts where user_id = '${CO}'`), 'INVITED');
  eq(as('authenticated', CO, `select public.has_cap('content.edit')`).out, 'f', 'invited has no caps');
  for (const id of [CO, ADMIN, EDITOR, TRANS, REVIEWER, SUSP]) expectOk(as('authenticated', id, `select public.accept_invitation()`));
  eq(su(`select status from public.staff_accounts where user_id = '${CO}'`), 'ACTIVE');
  expectDenied(as('authenticated', STRANGER, `select public.accept_invitation()`), 'non-invited');
});

test('A04 escalation: editor cannot invite, change roles, or self-grant', () => {
  expectDenied(as('service_role', null, `select public.register_invitation('${EDITOR}', '${STRANGER}', 'OWNER', 'X')`), 'editor invites');
  expectDenied(as('authenticated', EDITOR, `select public.set_staff_role('${EDITOR}', 'OWNER')`), 'self grant');
  expectDenied(as('authenticated', EDITOR, `update public.staff_accounts set role = 'OWNER' where user_id = '${EDITOR}'`), 'direct update');
  expectDenied(as('authenticated', EDITOR, `insert into public.staff_accounts (user_id, author_id, role) select '${STRANGER}', author_id, 'OWNER' from public.public_author_profiles limit 1`), 'direct insert');
  expectDenied(as('authenticated', ADMIN, `select public.set_staff_role('${EDITOR}', 'REVIEWER')`), 'administrator lacks staff.manage');
  expectDenied(as('authenticated', CO, `select public.set_staff_role('${EDITOR}', 'OWNER')`), 'co-founder appoints owner');
  expectDenied(as('authenticated', OWNER, `select public.set_staff_role('${OWNER}', 'EDITOR')`), 'owner changes own role');
});

test('A04 last active owner cannot be demoted, suspended or deactivated', () => {
  // a second owner would be needed; with one owner every path must fail
  expectDenied(as('service_role', null, `select public.register_invitation('${CO}', '${STRANGER}', 'OWNER', 'X')`), 'co-founder invites owner');
  // simulate a second ACTIVE owner then race both demotions: only one may succeed
  su(`update public.staff_accounts set role = 'OWNER' where user_id = '${ADMIN}'`);
  const a = as('authenticated', ADMIN, `select public.set_staff_status('${OWNER}', 'SUSPENDED')`);
  const b = as('authenticated', OWNER, `select public.set_staff_status('${ADMIN}', 'SUSPENDED')`);
  if (a.ok && b.ok) throw new Error('both owners removed');
  eq(su(`select count(*) from public.staff_accounts where role = 'OWNER' and status = 'ACTIVE'`), '1');
  // restore fixture: original owner active, ADMIN back to ADMINISTRATOR
  su(`update public.staff_accounts set role = 'OWNER', status = 'ACTIVE' where user_id = '${OWNER}'; update public.staff_accounts set role = 'ADMINISTRATOR', status = 'ACTIVE' where user_id = '${ADMIN}'`);
  expectDenied(as('authenticated', OWNER, `select public.set_staff_status('${OWNER}', 'DEACTIVATED')`), 'last owner deactivates self');
});

let item, ver;
test('A06 CMS: editor drafts and submits; cannot review or publish', () => {
  item = expectOk(as('authenticated', EDITOR, `select public.cms_create('news', 'hello-navigator', 'こんにちは', '本文 <script>x</script>', null, array['almaz-online'])`));
  eq(su(`select original_author_id = (select author_id from public.staff_accounts where user_id = '${EDITOR}') from public.content_items where id = '${item}'`), 't', 'author bound to actor');
  ver = 1;
  expectDenied(as('authenticated', EDITOR, `select public.cms_transition('${item}', 1, 'approved')`), 'editor approves');
  ver = Number(expectOk(as('authenticated', EDITOR, `select public.cms_transition('${item}', 1, 'in_review')`)));
  expectDenied(as('authenticated', EDITOR, `select public.cms_transition('${item}', ${ver}, 'published')`), 'editor publishes');
});

test('A06 drafts and in-review items are never public', () => {
  eq(as('anon', null, `select count(*) from public.published_content`).out, '0');
  expectDenied(as('anon', null, `select * from public.content_items`), 'anon table read');
  eq(as('authenticated', STRANGER, `select count(*) from public.cms_list()`).out, '0', 'stranger lists');
  expectDenied(as('authenticated', STRANGER, `select public.cms_get('${item}')`), 'stranger reads draft');
});

test('A06 review and publish with version check; author attribution recorded', () => {
  expectDenied(as('authenticated', REVIEWER, `select public.cms_transition('${item}', ${ver - 1}, 'approved')`), 'stale version');
  ver = Number(expectOk(as('authenticated', REVIEWER, `select public.cms_transition('${item}', ${ver}, 'approved')`)));
  expectDenied(as('authenticated', REVIEWER, `select public.cms_transition('${item}', ${ver}, 'published')`), 'reviewer publishes');
  ver = Number(expectOk(as('authenticated', CO, `select public.cms_transition('${item}', ${ver}, 'published')`)));
  const row = as('anon', null, `select title || '|' || (author_snapshot ->> 'display_name') || '|' || (author_snapshot ? 'user_id') from public.published_content where id = '${item}'`).out;
  eq(row, 'こんにちは|Editor|false');
});

test('A05 public profile excludes private fields; deactivation keeps attribution', () => {
  const cols = as('anon', null, `select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_name = 'public_authors'`).out;
  if (/email|user_id|status|login/.test(cols)) throw new Error('private column exposed: ' + cols);
  expectDenied(as('anon', null, `select * from public.staff_accounts`), 'anon staff');
  expectDenied(as('authenticated', EDITOR, `select * from public.private_staff_profiles`), 'editor private profiles');
  expectOk(as('authenticated', OWNER, `select public.set_staff_status('${EDITOR}', 'DEACTIVATED')`));
  eq(as('anon', null, `select author_snapshot ->> 'display_name' from public.published_content where id = '${item}'`).out, 'Editor');
  expectDenied(as('authenticated', EDITOR, `select public.cms_create('news', 'after-leave', 'x', '', null, null)`), 'deactivated writes');
  expectOk(as('authenticated', OWNER, `select public.set_staff_status('${EDITOR}', 'ACTIVE')`));
});

test('A03 suspended staff are denied immediately', () => {
  expectOk(as('authenticated', OWNER, `select public.set_staff_status('${SUSP}', 'SUSPENDED')`));
  expectDenied(as('authenticated', SUSP, `select public.cms_create('news', 'susp', 'x', '', null, null)`), 'suspended');
  eq(as('authenticated', SUSP, `select public.has_cap('content.edit')`).out, 'f');
});

test('T01 translations: translator edits locale only; canonical edit marks translations stale; self-verify denied', () => {
  expectDenied(as('authenticated', TRANS, `select public.cms_save_translation('${item}', 'ja', 'x', '', null, false)`), 'translator edits canonical');
  expectDenied(as('authenticated', TRANS, `select public.cms_update('${item}', ${ver}, 'x', '', null, null)`), 'translator cms_update');
  expectOk(as('authenticated', TRANS, `select public.cms_save_translation('${item}', 'en', 'Hello', 'Body', null, false)`));
  expectDenied(as('authenticated', TRANS, `select public.cms_review_translation('${item}', 'en', true)`), 'translator verifies');
  expectOk(as('authenticated', REVIEWER, `select public.cms_review_translation('${item}', 'en', true)`));
  eq(as('anon', null, `select reviewed from public.published_content where id = '${item}' and locale = 'en'`).out, 't');
  ver = Number(expectOk(as('authenticated', CO, `select public.cms_update('${item}', ${ver}, 'こんにちは！', '更新', null, array['almaz-online'])`)));
  eq(su(`select status from public.content_translations where item_id = '${item}' and locale = 'en'`), 'STALE');
  eq(as('anon', null, `select count(*) from public.published_content where id = '${item}' and locale = 'en'`).out, '0', 'stale translation hidden');
  expectDenied(as('authenticated', REVIEWER, `select public.cms_review_translation('${item}', 'en', true)`), 'verify stale');
  // a fresh, unreviewed draft translation is not public either
  expectOk(as('authenticated', TRANS, `select public.cms_save_translation('${item}', 'ko', '안녕', 'x', null, false)`));
  eq(as('anon', null, `select count(*) from public.published_content where id = '${item}' and locale = 'ko'`).out, '0', 'draft translation hidden');
  // machine translation is public but never marked reviewed
  expectOk(as('authenticated', TRANS, `select public.cms_save_translation('${item}', 'fr', 'Bonjour', 'x', null, true)`));
  eq(as('anon', null, `select reviewed from public.published_content where id = '${item}' and locale = 'fr'`).out, 'f');
});

test('A06 conflict, rollback, unpublish', () => {
  expectDenied(as('authenticated', CO, `select public.cms_update('${item}', ${ver - 1}, 'old', '', null, null)`), 'conflict');
  const rev = su(`select min(id) from public.content_revisions where item_id = '${item}' and locale = 'ja'`);
  ver = Number(expectOk(as('authenticated', CO, `select public.cms_rollback('${item}', ${ver}, ${rev})`)));
  eq(as('anon', null, `select title from public.published_content where id = '${item}' and locale = 'ja'`).out, 'こんにちは');
  ver = Number(expectOk(as('authenticated', CO, `select public.cms_transition('${item}', ${ver}, 'draft', 'unpublish')`)));
  eq(as('anon', null, `select count(*) from public.published_content`).out, '0');
  eq(su(`select count(*) from public.audit_events where entity_id = '${item}'`) > 5, true);
});

test('T01 workflow transitions do not make a translation stale', () => {
  const it2 = expectOk(as('authenticated', CO, `select public.cms_create('wiki', 'tr-flow', '原文', '本文', null, null)`));
  expectOk(as('authenticated', TRANS, `select public.cms_save_translation('${it2}', 'en', 'Original', 'Body', null, false)`));
  let v2 = Number(expectOk(as('authenticated', CO, `select public.cms_transition('${it2}', 1, 'in_review')`)));
  v2 = Number(expectOk(as('authenticated', REVIEWER, `select public.cms_transition('${it2}', ${v2}, 'approved')`)));
  v2 = Number(expectOk(as('authenticated', CO, `select public.cms_transition('${it2}', ${v2}, 'published')`)));
  expectOk(as('authenticated', REVIEWER, `select public.cms_review_translation('${it2}', 'en', true)`));
  eq(as('anon', null, `select reviewed from public.published_content where id = '${it2}' and locale = 'en'`).out, 't');
  expectOk(as('authenticated', CO, `select public.cms_transition('${it2}', ${v2}, 'archived')`));
});

test('C01 community links: staff list needs config.manage; only Discord invites', () => {
  expectDenied(as('authenticated', EDITOR, `select * from public.community_links_all()`), 'editor lists links');
  expectDenied(as('anon', null, `select * from public.community_links_all()`), 'anon lists links');
  expectDenied(as('authenticated', OWNER, `select public.set_community_link('team', 'https://evil.example/x', true)`, 'aal2'), 'non-discord');
  expectOk(as('authenticated', OWNER, `select public.set_community_link('game:almaz-online', 'https://discord.gg/abcDEF12', false)`, 'aal2'));
  eq(as('anon', null, `select count(*) from public.public_community_links`).out, '0', 'unpublished hidden');
  eq(as('authenticated', OWNER, `select count(*) from public.community_links_all()`, 'aal2').out, '1');
  expectOk(as('authenticated', OWNER, `select public.set_community_link('game:almaz-online', '', false)`, 'aal2'));
  const ctx = as('authenticated', EDITOR, `select public.my_staff_context() ? 'bio'`).out;
  eq(ctx, 't', 'own profile fields in context');
});

test('V01 votes: one per identity, change, retract, concurrency-safe, aggregates only', () => {
  expectDenied(as('anon', null, `select public.set_interest_vote('almaz-online', 'normal')`), 'anon without identity');
  expectDenied(as('authenticated', VOTER, `select public.set_interest_vote('no-such-game', 'normal')`), 'unknown game');
  // 8 concurrent identical votes from the same identity
  const runs = Array.from({ length: 8 }, () => new Promise((res) => {
    const p = spawn('psql', ['-X', '-q', '-d', DB, '-c', `begin; set local role authenticated; set local request.jwt.claims = '${claims(VOTER)}'; select public.set_interest_vote('almaz-online', 'strong'); commit;`], { env });
    p.on('close', res);
  }));
  return Promise.all(runs).then(() => {
    eq(su(`select count(*) from public.game_interest_votes where game_id = 'almaz-online'`), '1', 'no inflation');
    expectOk(as('authenticated', VOTER2, `select public.set_interest_vote('almaz-online', 'normal')`));
    const s = JSON.parse(as('authenticated', VOTER, `select public.get_interest_summary('almaz-online')`).out);
    eq(`${s.normal}/${s.strong}/${s.mine}`, '1/1/strong');
    expectOk(as('authenticated', VOTER, `select public.set_interest_vote('almaz-online', null)`));
    const s2 = JSON.parse(as('anon', null, `select public.get_interest_summary('almaz-online')`).out);
    eq(`${s2.normal}/${s2.strong}/${s2.mine}`, '1/0/null');
    eq(as('authenticated', VOTER2, `select count(*) from public.game_interest_votes`).out, '1', 'only own rows');
    expectDenied(as('anon', null, `select * from public.game_interest_votes`), 'anon raw votes');
  });
});

test('G01 release dates are NULL; MODE CITY removed, MERIDIAN and DEMESNE present', () => {
  eq(as('anon', null, `select count(*) from public.games where release_date is not null`).out, '0');
  eq(as('anon', null, `select count(*) from public.games where id like 'mode-city-%'`).out, '0');
  eq(as('anon', null, `select gameplay_media_available from public.games where id = 'meridian-blue-christmas'`).out, 't');
  eq(as('anon', null, `select gameplay_media_available from public.games where id = 'demesne-online-wars'`).out, 't');
  expectDenied(as('authenticated', OWNER, `update public.games set release_date = '2030-01-01'`), 'direct write');
});

test('S01/S05 tickets: service role only, idempotent, private, sequential display ids', () => {
  const payload = (k) => JSON.stringify({ kind: 'inquiry', category: 'bug', game: 'almaz-online', subject: 'S', body: 'B', reply_email: 'user@example.com', idempotency_key: k, diagnostics: { lang: 'ja' } });
  expectDenied(as('anon', null, `select public.support_create_ticket('${payload('k'.repeat(20))}', true)`), 'anon creates ticket');
  const a = JSON.parse(expectOk(as('service_role', null, `select public.support_create_ticket('${payload('a'.repeat(20))}', true)`)));
  const b = JSON.parse(expectOk(as('service_role', null, `select public.support_create_ticket('${payload('a'.repeat(20))}', true)`)));
  eq(a.id, b.id, 'idempotent'); eq(b.duplicate, true);
  if (!/^RSC-\d{4}-\d{6}$/.test(a.display_id)) throw new Error('display id ' + a.display_id);
  eq(su(`select string_agg(recipient_role || ':' || state, ',' order by recipient_role) from public.support_delivery where ticket_id = '${a.id}'`), 'milo_cc:pending,rasco_to:pending');
  expectDenied(as('anon', null, `select * from public.support_tickets`), 'anon list');
  expectDenied(as('authenticated', EDITOR, `select public.support_list(null, null, null)`), 'editor inbox');
  eq(as('authenticated', ADMIN, `select count(*) from public.support_list(null, null, null)`).out, '1');
  expectDenied(as('service_role', null, `select public.support_create_ticket('${JSON.stringify({ kind: 'inquiry', category: 'x', subject: 'S', body: 'B', reply_email: 'a@b.c\r\nBcc: x@y.z', idempotency_key: 'c'.repeat(20) })}', true)`), 'header injection in reply email');
  const disabled = JSON.parse(expectOk(as('service_role', null, `select public.support_create_ticket('${payload('d'.repeat(20))}', false)`)));
  eq(su(`select string_agg(state::text, ',') from public.support_delivery where ticket_id = '${disabled.id}'`), 'disabled,disabled');
});

test('S05 rate limit and retention purge', () => {
  for (let i = 0; i < 3; i++) eq(as('service_role', null, `select public.support_rate_hit('h1', 3)`).out, 't');
  eq(as('service_role', null, `select public.support_rate_hit('h1', 3)`).out, 'f');
  expectDenied(as('anon', null, `select public.support_rate_hit('h1', 3)`), 'anon rate');
  su(`update public.support_tickets set status = 'RESOLVED', closed_at = now() - interval '91 days' where display_id like 'RSC-%' and subject = 'S'`);
  eq(as('service_role', null, `select public.support_purge_expired()`).out > 0, true);
});

test('C01 community links: only genuine Discord invites; config.manage only', () => {
  expectDenied(as('authenticated', OWNER, `select public.set_community_link('team', 'https://evil.example/invite/x', true)`), 'non-discord');
  expectDenied(as('authenticated', OWNER, `select public.set_community_link('team', 'http://discord.gg/abc', true)`), 'http');
  expectDenied(as('authenticated', ADMIN, `select public.set_community_link('team', 'https://discord.gg/abcd', true)`), 'admin lacks config');
  expectOk(as('authenticated', OWNER, `select public.set_community_link('game:almaz-online', 'https://discord.gg/abcd', false)`));
  eq(as('anon', null, `select count(*) from public.public_community_links`).out, '0', 'unpublished hidden');
});

test('A03 audit log readable only with audit.read', () => {
  expectDenied(as('authenticated', ADMIN, `select count(*) from public.audit_list(10)`), 'admin audit');
  expectOk(as('authenticated', OWNER, `select count(*) from public.audit_list(10)`));
  expectDenied(as('authenticated', OWNER, `delete from public.audit_events`), 'audit delete');
});

// ---- Master Spec PHASE 05 (migrations 000200/000300): six levels, individual permissions, access expiry
test('M01 six levels: role_level mapping and CONTRIBUTOR drafts only', () => {
  eq(su(`select string_agg(public.role_level(r)::text, ',' order by r) from unnest(array['OWNER','CO_FOUNDER','ADMINISTRATOR','EDITOR','CONTRIBUTOR']::public.staff_role[]) r`), '5,4,3,2,1');
  su(`update public.staff_accounts set role = 'CONTRIBUTOR' where user_id = '${TRANS}'`);
  eq(as('authenticated', TRANS, `select public.has_cap('content.edit')`).out, 't', 'contributor edits');
  eq(as('authenticated', TRANS, `select public.has_cap('content.submit')`).out, 'f', 'contributor cannot submit');
  su(`update public.staff_accounts set role = 'TRANSLATOR' where user_id = '${TRANS}'`);
});
test('M02 access expiry stops every capability automatically; only staff.manage may set it', () => {
  expectDenied(as('authenticated', EDITOR, `select public.set_access_expiry('${REVIEWER}', now() - interval '1 minute')`), 'editor sets expiry');
  expectDenied(as('authenticated', ADMIN, `select public.set_access_expiry('${REVIEWER}', now() - interval '1 minute')`), 'admin lacks staff.manage');
  expectOk(as('authenticated', OWNER, `select public.set_access_expiry('${REVIEWER}', now() - interval '1 minute')`));
  eq(as('authenticated', REVIEWER, `select public.has_cap('content.review')`).out, 'f', 'expired');
  eq(as('authenticated', REVIEWER, `select (public.my_staff_context() ->> 'capabilities')`).out, '[]', 'context shows no caps');
  expectOk(as('authenticated', OWNER, `select public.set_access_expiry('${REVIEWER}', null)`));
  eq(as('authenticated', REVIEWER, `select public.has_cap('content.review')`).out, 't', 'restored');
  expectDenied(as('authenticated', OWNER, `select public.set_access_expiry('${OWNER}', now())`), 'own expiry');
  eq(su(`select count(*) from public.audit_events where action = 'staff.access_expiry'`), '2');
});
test('M03 individual permissions: grant and revoke, never staff management; low roles refused', () => {
  expectOk(as('authenticated', OWNER, `select public.set_individual_caps('${EDITOR}', array['translation.edit'], array['content.submit'])`));
  eq(as('authenticated', EDITOR, `select public.has_cap('translation.edit')`).out, 't', 'extra granted');
  eq(as('authenticated', EDITOR, `select public.has_cap('content.submit')`).out, 'f', 'revoked');
  expectDenied(as('authenticated', OWNER, `select public.set_individual_caps('${EDITOR}', array['staff.manage'], '{}')`), 'staff.manage as extra');
  expectDenied(as('authenticated', EDITOR, `select public.set_individual_caps('${EDITOR}', array['content.publish'], '{}')`), 'self grant');
  expectDenied(as('authenticated', CO, `select public.set_individual_caps('${EDITOR}', array['content.publish'], '{}')`), 'co-founder lacks staff.manage');
  expectDenied(as('anon', null, `select public.set_individual_caps('${EDITOR}', array['content.publish'], '{}')`), 'anonymous');
  expectOk(as('authenticated', OWNER, `select public.set_individual_caps('${EDITOR}', '{}', '{}')`));
});
test('M04 fifteen content locales exist (Q228)', () => {
  eq(su(`select count(*) from unnest(enum_range(null::public.locale_code))`), '15');
});

test('M05 Milo access removal (2026-12-20): co-founder → suspended editor, sessions ended, audited, idempotent', () => {
  const MILO = U(990);
  su(`insert into auth.users (id, email) values ('${MILO}', 'milo@example.org')`);
  expectOk(as('service_role', null, `select public.register_invitation('${OWNER}', '${MILO}', 'CO_FOUNDER', 'Milo')`));
  expectOk(as('authenticated', MILO, `select public.accept_invitation()`));
  eq(as('authenticated', MILO, `select public.has_cap('content.publish')`).out, 't', 'co-founder before');
  // a Co-Founder account under another name (not HITA) is Milo's too; HITA's is left alone
  const MILO2 = U(991);
  su(`insert into auth.users (id, email) values ('${MILO2}', 'm2@example.org')`);
  expectOk(as('service_role', null, `select public.register_invitation('${OWNER}', '${MILO2}', 'CO_FOUNDER', 'M. Admin')`));
  expectOk(as('authenticated', MILO2, `select public.accept_invitation()`));
  su(`update public.public_author_profiles p set display_name = 'HITA' from public.staff_accounts s where s.user_id = '${CO}' and p.author_id = s.author_id`);
  const mig = fs.readFileSync(path.join(root, 'supabase/migrations/20261220000100_milo_access_removed.sql'), 'utf8');
  su(mig); su(mig);
  eq(su(`select role || ':' || status from public.staff_accounts where user_id = '${MILO2}'`), 'EDITOR:SUSPENDED', 'unnamed co-founder');
  eq(su(`select role || ':' || status from public.staff_accounts where user_id = '${CO}'`), 'CO_FOUNDER:ACTIVE', 'HITA untouched');
  eq(su(`select role || ':' || status from public.staff_accounts where user_id = '${MILO}'`), 'EDITOR:SUSPENDED');
  for (const cap of ['content.edit', 'content.publish', 'staff.read', 'support.read']) eq(as('authenticated', MILO, `select public.has_cap('${cap}')`).out, 'f', cap);
  eq(su(`select count(*) from public.audit_events where action = 'staff.access_removed' and entity_id = '${MILO}'`), '1', 'audited once');
  eq(su(`select title_label from public.public_author_profiles p join public.staff_accounts s using (author_id) where s.user_id = '${MILO}'`), 'スタッフ');
  // the owner can later make it a normal staff account
  expectOk(as('authenticated', OWNER, `select public.set_staff_status('${MILO}', 'ACTIVE')`));
  eq(as('authenticated', MILO, `select public.has_cap('content.edit')`).out, 't', 'reactivated as editor');
  eq(as('authenticated', MILO, `select public.has_cap('content.publish')`).out, 'f', 'no publish as editor');
});

const SAVE = (blog, slug, title, id = 'null', ver = 'null') => `select public.blog_save(${id}, ${ver}, '${blog}', '${slug}', '${title}', '本文', array['Dev','dev',' 日常 '], 'たのしい')`;
test('B01 blogs: team blog for publishers, personal blogs only for their owner (bound on first write)', () => {
  // the owner's display name need not be "Cartoon" (live: "Admin Onto"): the only active OWNER account qualifies
  su(`update public.public_author_profiles p set display_name = 'Admin Onto' from public.staff_accounts s where s.user_id = '${OWNER}' and p.author_id = s.author_id`);
  eq(as('authenticated', OWNER, `select string_agg(id, ',' order by id) from public.blog_writable()`).out, 'cartoon,team', 'owner under another name');
  su(`update public.public_author_profiles p set display_name = 'Cartoon' from public.staff_accounts s where s.user_id = '${OWNER}' and p.author_id = s.author_id`);
  su(`update public.public_author_profiles p set display_name = 'HITA' from public.staff_accounts s where s.user_id = '${CO}' and p.author_id = s.author_id`);
  eq(as('authenticated', OWNER, `select string_agg(id, ',' order by id) from public.blog_writable()`).out, 'cartoon,team');
  eq(as('authenticated', CO, `select string_agg(id, ',' order by id) from public.blog_writable()`).out, 'hita,team');
  eq(as('authenticated', EDITOR, `select count(*) from public.blog_writable()`).out, '0', 'editor writes no blog');
  expectOk(as('authenticated', OWNER, SAVE('cartoon', 'first-post', '最初の記事')));
  expectDenied(as('authenticated', CO, SAVE('cartoon', 'x', 'X')), 'co-founder writes Cartoon blog');
  expectDenied(as('authenticated', EDITOR, SAVE('team', 'x', 'X')), 'editor writes team blog');
  expectDenied(as('authenticated', OWNER, SAVE('cartoon', 'aal1', 'X'), 'aal1'), 'owner without MFA');
  expectDenied(as('anon', null, SAVE('team', 'x', 'X')), 'anonymous');
  expectOk(as('authenticated', ADMIN, SAVE('team', 'admin-note', '管理者メモ')));
  expectOk(as('authenticated', CO, SAVE('hita', 'hello', 'こんにちは')));
  // binding: renaming another privileged account to "HITA" later does not give access to HITA's blog
  su(`update public.public_author_profiles p set display_name = 'HITA' from public.staff_accounts s where s.user_id = '${ADMIN}' and p.author_id = s.author_id`);
  expectDenied(as('authenticated', ADMIN, SAVE('hita', 'steal', 'X')), 'impostor');
  eq(su(`select tags::text from public.blog_posts where slug = 'first-post'`), '{dev,日常}', 'tags normalised');
});
test('B02 blogs: drafts private, publish / schedule / hide, nothing deleted, revisions kept', () => {
  eq(as('anon', null, `select count(*) from public.published_blog_posts`).out, '0', 'drafts are not public');
  expectDenied(as('anon', null, `select count(*) from public.blog_posts`), 'table read');
  const id = su(`select id from public.blog_posts where slug = 'first-post'`);
  expectDenied(as('authenticated', OWNER, `select public.blog_set_status('${id}', 9, 'published')`), 'stale version');
  expectOk(as('authenticated', OWNER, `select public.blog_set_status('${id}', 1, 'published')`));
  eq(as('anon', null, `select title || '|' || (author_snapshot ->> 'display_name') from public.published_blog_posts`).out, '最初の記事|Cartoon');
  expectOk(as('authenticated', OWNER, `${SAVE('cartoon', 'first-post', '最初の記事（追記）', `'${id}'`, '2')}`));
  eq(as('anon', null, `select title from public.published_blog_posts where slug = 'first-post'`).out, '最初の記事（追記）');
  const hid = su(`select id from public.blog_posts where slug = 'hello'`);
  expectOk(as('authenticated', CO, `select public.blog_set_status('${hid}', 1, 'published', now() + interval '1 day')`));
  eq(as('anon', null, `select count(*) from public.published_blog_posts where slug = 'hello'`).out, '0', 'scheduled stays hidden');
  expectOk(as('authenticated', OWNER, `select public.blog_set_status('${id}', 3, 'hidden')`));
  eq(as('anon', null, `select count(*) from public.published_blog_posts where slug = 'first-post'`).out, '0', 'hidden');
  eq(su(`select count(*) from public.blog_posts`), '3', 'nothing deleted');
  eq(su(`select count(*) from public.blog_post_revisions where post_id = '${id}'`), '2', 'two saved versions');
  eq(as('authenticated', OWNER, `select public.blog_get_revision('${id}', 1) ->> 'title'`).out, '最初の記事');
  expectDenied(as('authenticated', CO, `select public.blog_get('${id}')`), 'other founder reads draft data');
  eq(as('anon', null, `select string_agg(id, ',' order by sort) from public.public_blogs`).out, 'team,cartoon,hita');
});

const PROFILE = (who, name) => `select public.update_my_profile('${name}', 'Founder', 'TEAM RASCO', '自己紹介', array['ja']::public.locale_code[], '', true, '')`;
const authorOf = (u) => su(`select author_id from public.staff_accounts where user_id = '${u}'`);
const upload = (who, bucket, name, aal) => as('authenticated', who, `insert into storage.objects (bucket_id, name) values ('${bucket}', '${name}')`, aal);
test('P01 profile names: blogs always show the current profile of the writer, former names kept for staff only', () => {
  const id = su(`select id from public.blog_posts where slug = 'first-post'`);
  expectOk(as('authenticated', OWNER, `select public.blog_set_status('${id}', 4, 'published')`));
  eq(as('anon', null, `select title from public.public_blogs where id = 'cartoon'`).out, 'Cartoon のブログ');
  expectOk(as('authenticated', OWNER, PROFILE(OWNER, 'H.Test')));
  eq(as('anon', null, `select author_snapshot ->> 'display_name' from public.published_blog_posts where slug = 'first-post'`).out, 'H.Test', 'byline follows the profile without saving the post');
  eq(as('anon', null, `select title || '|' || title_en || '|' || (owner ->> 'display_name') from public.public_blogs where id = 'cartoon'`).out, "H.Test のブログ|H.Test's blog|H.Test");
  eq(as('anon', null, `select description from public.public_blogs where id = 'cartoon'`).out, 'Founder・H.Test の個人ブログ。開発の葛藤から日々のことまで。');
  eq(as('authenticated', OWNER, `select string_agg(title, ',' order by id) from public.blog_writable()`).out, 'H.Test のブログ,TEAM RASCO 開発ブログ', 'staff screen too');
  eq(as('anon', null, `select display_name from public.public_authors where site_id = 'cartoon'`).out, 'H.Test', 'author page connected through the blog');
  // hidden name: neutral byline and the original title
  su(`update public.public_author_profiles set public_visible = false where author_id = '${authorOf(OWNER)}'`);
  eq(as('anon', null, `select author_snapshot ->> 'display_name' from public.published_blog_posts where slug = 'first-post'`).out, 'TEAM RASCO');
  eq(as('anon', null, `select title || '|' || (owner is null) from public.public_blogs where id = 'cartoon'`).out, 'Cartoon のブログ|true');
  su(`update public.public_author_profiles set public_visible = true where author_id = '${authorOf(OWNER)}'`);
  // name changes: administrators and above for themselves, managers for others, never an editor
  const ed = su(`select display_name from public.public_author_profiles where author_id = '${authorOf(EDITOR)}'`);
  expectDenied(as('authenticated', EDITOR, PROFILE(EDITOR, 'Somebody Else')), 'editor renames');
  expectOk(as('authenticated', EDITOR, PROFILE(EDITOR, ed)), 'editor saves the rest');
  expectDenied(as('authenticated', EDITOR, `select public.manage_author('${EDITOR}', 'X')`), 'editor uses manager function');
  expectDenied(as('authenticated', ADMIN, `select public.manage_author('${OWNER}', 'X')`), 'administrator renames owner');
  expectOk(as('authenticated', OWNER, `select public.manage_author('${EDITOR}', 'Editor Two', 'editor-two')`));
  eq(as('authenticated', EDITOR, `select old_name || '>' || new_name || ':' || changed_by from public.name_history()`).out, `${ed}>Editor Two:H.Test`);
  expectOk(as('authenticated', OWNER, `select public.manage_author('${EDITOR}', '${ed}', '')`));
  expectDenied(as('authenticated', EDITOR, `select * from public.name_history('${authorOf(OWNER)}')`), 'editor reads others');
  expectDenied(as('anon', null, `select * from public.author_name_history`), 'anon reads former names');
  eq(as('authenticated', OWNER, `select count(*) from public.name_history('${authorOf(OWNER)}') where new_name = 'H.Test'`).out, '1');
  expectOk(as('authenticated', OWNER, PROFILE(OWNER, 'Cartoon')));
});
test('P02 profile pictures and links: own folder only, existing file only, saving the text keeps the picture', () => {
  const own = authorOf(OWNER), ed = authorOf(EDITOR);
  expectOk(upload(EDITOR, 'avatars', `${ed}/icon-1.webp`, 'aal1'), 'editor uploads');
  expectDenied(upload(EDITOR, 'avatars', `${own}/icon-1.webp`), 'other folder');
  expectDenied(upload(OWNER, 'avatars', `${own}/icon-1.webp`, 'aal1'), 'owner without two-step verification');
  expectDenied(upload(STRANGER, 'avatars', `${ed}/icon-9.webp`), 'not staff');
  expectDenied(as('anon', null, `insert into storage.objects (bucket_id, name) values ('avatars', '${ed}/x.webp')`), 'anonymous');
  expectOk(upload(OWNER, 'avatars', `${own}/icon-1.webp`));
  expectOk(upload(OWNER, 'avatars', `${own}/icon-2.webp`));
  expectDenied(as('authenticated', OWNER, `select public.set_my_picture('avatar', 'avatars/${own}/none.webp')`), 'file not uploaded');
  expectDenied(as('authenticated', OWNER, `select public.set_my_picture('avatar', 'avatars/${ed}/icon-1.webp')`), 'picture of someone else');
  expectOk(as('authenticated', OWNER, `select public.set_my_picture('avatar', 'avatars/${own}/icon-1.webp')`));
  eq(as('authenticated', OWNER, `select public.set_my_picture('avatar', 'avatars/${own}/icon-2.webp')`).out, `avatars/${own}/icon-1.webp`, 'returns the replaced file');
  expectOk(as('authenticated', OWNER, `select public.set_my_picture('cover', 'avatars/${own}/icon-1.webp')`));
  expectOk(as('authenticated', OWNER, PROFILE(OWNER, 'Cartoon')));
  eq(as('anon', null, `select avatar_path || ' ' || cover_path from public.public_authors where author_id = '${own}'`).out, `avatars/${own}/icon-2.webp avatars/${own}/icon-1.webp`, 'kept');
  eq(as('anon', null, `select author_snapshot ->> 'avatar_path' from public.published_blog_posts where slug = 'first-post'`).out, `avatars/${own}/icon-2.webp`, 'blog byline');
  eq(as('authenticated', EDITOR, `with d as (delete from storage.objects where name = '${own}/icon-1.webp' returning 1) select count(*) from d`).out, '0', 'editor deletes other file');
  eq(as('authenticated', OWNER, `with d as (delete from storage.objects where name = '${ed}/icon-1.webp' returning 1) select count(*) from d`).out, '1', 'manager removes');
  expectOk(as('authenticated', OWNER, `select public.set_my_links('[{"label":"X","url":"https://x.com/test","kind":"sns"}]')`));
  expectDenied(as('authenticated', OWNER, `select public.set_my_links('[{"label":"X","url":"javascript:alert(1)"}]')`), 'unsafe link');
  eq(as('anon', null, `select links -> 0 ->> 'label' from public.public_authors where author_id = '${own}'`).out, 'X');
});
test('M01 media library: upload, register, in-use files cannot be removed, others need publish rights', () => {
  const ed = authorOf(EDITOR), f = `${ed}/2026/a.webp`, path = `media/${f}`;
  expectDenied(upload(TRANS, 'media', `${authorOf(TRANS)}/a.webp`), 'translator uploads');
  expectOk(upload(EDITOR, 'media', f));
  const ADD = `select public.media_add('${path}', '写真', '説明', '', 800, 600, 12345)`;
  expectDenied(as('authenticated', OWNER, ADD), 'registers a file of someone else');
  const id = expectOk(as('authenticated', EDITOR, ADD));
  expectDenied(as('anon', null, `select * from public.media_list()`), 'anon lists');
  eq(as('authenticated', EDITOR, `with d as (delete from storage.objects where name = '${f}' returning 1) select count(*) from d`).out, '0', 'registered file cannot be deleted');
  su(`update public.blog_posts set body_md = '![写真](https://p.supabase.co/storage/v1/object/public/${path})' where slug = 'admin-note'`);
  eq(as('authenticated', EDITOR, `select uses || '|' || mine from public.media_list()`).out, '1|true');
  expectDenied(as('authenticated', EDITOR, `select public.media_remove('${id}')`), 'in use');
  su(`update public.blog_posts set body_md = '' where slug = 'admin-note'`);
  eq(as('authenticated', OWNER, `select public.media_remove('${id}')`).out, path);
  eq(as('authenticated', EDITOR, `with d as (delete from storage.objects where name = '${f}' returning 1) select count(*) from d`).out, '1');
});
test('N01 entries: validated, right role per kind, hidden until published, versioned, delete only when hidden', () => {
  const SAVEE = (k, id, d, vis = true, ver = 'null') => `select public.entry_save('${k}', '${id}', '${JSON.stringify(d)}', ${vis}, 0, ${ver})`;
  expectDenied(as('authenticated', EDITOR, SAVEE('status', 'site', { state: 'operational' })), 'editor');
  expectDenied(as('authenticated', ADMIN, SAVEE('link', 'email', { value: 'a@example.test' })), 'administrator changes contact links');
  for (const [k, id, d] of [['link', 'email', { value: 'not an address' }], ['link', 'donate', { value: 'https://www.esyverse.com/x' }], ['link', 'other', { value: 'https://example.test' }],
    ['link', 'donate', { value: 'http://example.test' }], ['status', 'site', { state: 'great' }], ['status', 'site', { state: 'down', players: 12 }],
    ['teaser', 't1', { title: 'x' }], ['teaser', 't1', { title: 'x', text: 'y', image: 'https://evil.test/a.png' }], ['archive', 'a1', { title: 'x', year: 'old', type: 'site' }],
    ['incident', 'i1', { title: 'x', body: 'y', state: 'resolved' }]]) expectDenied(as('authenticated', OWNER, SAVEE(k, id, d)), `invalid ${k} ${JSON.stringify(d)}`);
  expectOk(as('authenticated', OWNER, SAVEE('link', 'email', { value: 'contact@example.test' })));
  expectOk(as('authenticated', ADMIN, SAVEE('status', 'demesne-online-wars', { state: 'maintenance', note: '更新中' })));
  expectOk(as('authenticated', ADMIN, SAVEE('incident', 'i1', { title: '障害', body: '内容', state: 'resolved', started: '2026-12-30T10:00' })));
  expectOk(as('authenticated', ADMIN, SAVEE('teaser', 't1', { title: 'PROJECT X', text: '近日' }, false)));
  expectOk(as('authenticated', ADMIN, SAVEE('archive', 'a1', { title: '旧サイト', year: '2024', type: 'site' })));
  eq(as('anon', null, `select string_agg(kind || ':' || id, ',' order by kind) from public.public_site_entries`).out, 'archive:a1,incident:i1,link:email,status:demesne-online-wars', 'hidden teaser not public');
  expectDenied(as('anon', null, `select * from public.site_entries`), 'table read');
  expectDenied(as('authenticated', ADMIN, SAVEE('teaser', 't1', { title: 'Y', text: 'z' }, true)), 'no version');
  expectOk(as('authenticated', ADMIN, SAVEE('teaser', 't1', { title: 'Y', text: 'z' }, true, '1')));
  expectDenied(as('authenticated', ADMIN, `select public.entry_delete('teaser', 't1')`), 'visible entry');
  expectOk(as('authenticated', ADMIN, SAVEE('teaser', 't1', { title: 'Y', text: 'z' }, false, '2')));
  expectOk(as('authenticated', ADMIN, `select public.entry_delete('teaser', 't1')`));
});
test('N02 interface texts and closed community links', () => {
  expectDenied(as('authenticated', EDITOR, `select public.set_ui_text('ko', 'nav.home', '홈')`), 'editor');
  expectOk(as('authenticated', TRANS, `select public.set_ui_text('ko', 'nav.home', '홈')`));
  eq(as('anon', null, `select value from public.public_ui_texts where locale = 'ko'`).out, '홈');
  expectOk(as('authenticated', TRANS, `select public.set_ui_text('ko', 'nav.home', '')`));
  eq(as('anon', null, `select count(*) from public.public_ui_texts`).out, '0', 'back to the built-in text');
  expectDenied(as('authenticated', TRANS, `select public.set_ui_text('xx', 'nav.home', 'a')`), 'unknown language');
  eq(as('anon', null, `select key from public.public_closed_links`).out, 'game:almaz-online', 'closed by the owner');
  expectDenied(as('authenticated', ADMIN, `select public.set_community_closed('team', true)`), 'administrator');
  expectOk(as('authenticated', OWNER, `select public.set_community_link('team', 'https://discord.gg/abcd', true)`));
  expectOk(as('authenticated', OWNER, `select public.set_community_closed('team', true)`));
  eq(as('anon', null, `select count(*) from public.public_community_links`).out, '0', 'closing takes the link down');
  expectOk(as('authenticated', OWNER, `select public.set_community_closed('team', false)`));
  expectOk(as('authenticated', OWNER, `select public.set_community_link('team', '', false)`));
});

test('R01 reactions: anonymous identity needed, one per reaction, totals only, rate limited', () => {
  const V1 = U(801), V2 = U(802);
  expectDenied(as('anon', null, `select public.set_reaction('news', 'a1', 'like', true)`), 'no identity');
  expectOk(as('authenticated', V1, `select public.set_reaction('news', 'a1', 'like', true)`));
  expectOk(as('authenticated', V1, `select public.set_reaction('news', 'a1', 'like', true)`));
  expectOk(as('authenticated', V2, `select public.set_reaction('news', 'a1', 'like', true)`));
  expectOk(as('authenticated', V2, `select public.set_reaction('news', 'a1', 'wow', true)`));
  eq(as('anon', null, `select public.reaction_summary('news', 'a1') -> 'counts' ->> 'like'`).out, '2', 'deduplicated');
  eq(as('authenticated', V2, `select public.reaction_summary('news', 'a1') ->> 'mine'`).out, '["like", "wow"]');
  expectOk(as('authenticated', V2, `select public.set_reaction('news', 'a1', 'wow', false)`));
  eq(as('anon', null, `select public.reaction_summary('news', 'a1') -> 'counts' ->> 'wow'`).out, '0', 'withdrawn');
  expectDenied(as('authenticated', V1, `select public.set_reaction('news', 'a1', 'hate', true)`), 'unknown reaction');
  expectDenied(as('anon', null, `select * from public.content_reactions`), 'table read');
  su(`insert into public.reaction_events (voter_id) select '${V1}' from generate_series(1, 60)`);
  expectDenied(as('authenticated', V1, `select public.set_reaction('blog', 'x', 'like', true)`), 'rate limit');
});
test('R02 view counts: anyone counts a real page, nothing about the caller kept, capped', () => {
  expectOk(as('anon', null, `select public.record_view('/news/a1')`));
  expectOk(as('anon', null, `select public.record_view('/news/a1')`));
  expectOk(as('anon', null, `select public.record_view('/blog/hita/2026-12-21-1')`));
  expectOk(as('anon', null, `select public.record_view('/admin')`));
  expectOk(as('anon', null, `select public.record_view('/news/<script>')`));
  eq(as('anon', null, `select public.view_count('/news/a1')`).out, '2');
  eq(su(`select count(*) from public.page_views_daily`), '2', 'only public pages');
  eq(su(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_name = 'page_views_daily'`), 'path,day,views', 'no visitor data');
  su(`update public.page_views_daily set views = 20000 where path = '/news/a1'`);
  expectOk(as('anon', null, `select public.record_view('/news/a1')`));
  eq(as('anon', null, `select public.view_count('/news/a1')`).out, '20000', 'daily cap');
  expectDenied(as('anon', null, `select * from public.view_stats(30)`), 'stats need staff');
  eq(as('authenticated', OWNER, `select count(*) from public.view_stats(30)`).out, '2', 'owner sees stats');
});

test('F01 emergency stop per feature: only config.manage, audited, writes refused, blog hidden', () => {
  expectDenied(as('authenticated', EDITOR, `select public.set_feature_switch('reactions', false, 'x')`), 'editor');
  expectDenied(as('anon', null, `select public.set_feature_switch('reactions', false)`), 'anonymous');
  expectOk(as('authenticated', OWNER, `select public.set_feature_switch('reactions', false, '荒らし対策')`));
  eq(as('anon', null, `select enabled::text || ':' || reason from public.public_feature_switches where feature = 'reactions'`).out, 'false:荒らし対策');
  expectDenied(as('authenticated', U(803), `select public.set_reaction('news', 'a2', 'like', true)`), 'stopped reactions');
  expectOk(as('authenticated', U(803), `select public.set_interest_vote('almaz-online', 'normal')`));
  expectOk(as('authenticated', OWNER, `select public.set_feature_switch('votes', false)`));
  expectDenied(as('authenticated', U(803), `select public.set_interest_vote('almaz-online', 'strong')`), 'stopped votes');
  const before = as('anon', null, `select count(*) from public.published_blog_posts`).out;
  expectOk(as('authenticated', OWNER, `select public.set_feature_switch('blog', false)`));
  eq(as('anon', null, `select count(*) from public.published_blog_posts`).out, '0', 'blog hidden');
  for (const f of ['reactions', 'votes', 'blog']) expectOk(as('authenticated', OWNER, `select public.set_feature_switch('${f}', true)`));
  eq(as('anon', null, `select count(*) from public.published_blog_posts`).out, before, 'blog back');
  eq(su(`select count(*) from public.audit_events where action = 'feature.switch'`), '6', 'audited');
});

test('A01 one-paste apply file runs twice without error and keeps later owner decisions', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/apply/latest.sql'), 'utf8');
  su(sql); su(sql);
  eq(su(`select role || ':' || status from public.staff_accounts where user_id = '${U(990)}'`), 'EDITOR:ACTIVE', 'reactivated Milo stays active');
  eq(su(`select count(*) from public.blogs`), '3');
});

for (const [name, fn] of queue) {
  try { await fn(); results.push([name, 'PASS']); console.log('PASS', name); }
  catch (e) { results.push([name, 'FAIL']); console.log('FAIL', name, '\n   ', String(e.message).split('\n').slice(0, 4).join('\n    ')); }
}
const fail = results.filter((r) => r[1] === 'FAIL').length;
console.log(`\n${results.length - fail} passed, ${fail} failed`);
psql(['-d', 'postgres', '-c', `drop database if exists ${DB}`]);
process.exit(fail ? 1 : 0);
