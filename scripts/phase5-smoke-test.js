/* eslint-disable no-console */
/**
 * Phase 5 smoke test: search (index + query + filters), notifications
 * (mention/DM creation, center, prefs, DND), moderation (word filter block,
 * anti-spam flood/dup, custom roles + permissions, reports queue, timeout/ban,
 * audit log). Requires API on :3001, Meilisearch on :7700, alice/bob users.
 *
 *   node scripts/phase5-smoke-test.js
 */

const API = 'http://localhost:3001/api/v1';
let pass = 0;
let fail = 0;

function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}${extra ? ` — ${extra}` : ''}`); }
  else { fail++; console.log(`  FAIL  ${name}${extra ? ` — ${extra}` : ''}`); }
}

async function req(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json.data ?? json, raw: json };
}

async function login(email) {
  const { body, status } = await req('POST', '/auth/login', null, { email, password: 'Password123!' });
  if (status !== 200) throw new Error(`Login failed for ${email}: ${status}`);
  return { token: body.tokens.accessToken, user: body.user };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Permission bits (mirror shared/phase5)
const P = { MANAGE_MESSAGES: 1n << 2n, KICK_MEMBERS: 1n << 5n, VIEW_AUDIT_LOG: 1n << 9n };

async function main() {
  console.log('\n── Setup ──');
  const alice = await login('alice@test.dev');
  const bob = await login('bob@test.dev');

  const { body: ws } = await req('POST', '/workspaces', alice.token, { name: `Phase5 ${Date.now()}` });
  const { body: wsDetail } = await req('GET', `/workspaces/${ws.id}`, alice.token);
  const general = wsDetail.channels.find((c) => c.name === 'general');
  const { body: invite } = await req('POST', `/workspaces/${ws.id}/invites`, alice.token, {});
  await req('POST', `/invites/${invite.code}/join`, bob.token);
  ok('workspace + members set up', !!general);

  console.log('\n── Search ──');
  const unique = `zebrafish${Date.now()}`;
  await req('POST', `/channels/${general.id}/messages`, alice.token, { content: `The ${unique} swims upstream` });
  await req('POST', `/channels/${general.id}/messages`, alice.token, { content: 'unrelated chatter about coffee' });
  await sleep(1500); // Meili indexing is async

  const { body: results } = await req('GET', `/search?q=${unique}`, bob.token);
  ok('full-text search finds indexed message', results.hits?.length >= 1 && results.hits[0].content.includes(unique),
    `${results.hits?.length ?? 0} hits`);
  ok('search highlights match', results.hits?.[0]?.highlighted?.includes('<mark>'));

  const { body: filtered } = await req('GET', `/search?q=${unique}&authorId=${bob.user.id}`, bob.token);
  ok('author filter excludes non-matches', filtered.hits?.length === 0);

  // Saved search
  const { body: saved } = await req('POST', '/search/saved', bob.token, { name: 'My fish', query: unique });
  const { body: savedList } = await req('GET', '/search/saved', bob.token);
  ok('saved search persisted', savedList.some((s) => s.id === saved.id));

  console.log('\n── Notifications ──');
  await req('POST', `/channels/${general.id}/messages`, alice.token, { content: 'hey @bob check this out' });
  await sleep(500);
  const { body: bobNotifs } = await req('GET', '/notifications', bob.token);
  const mention = bobNotifs.data?.find((n) => n.type === 'MENTION');
  ok('mention creates a notification', !!mention, mention?.title);

  const { body: unread } = await req('GET', '/notifications/unread-count', bob.token);
  ok('unread count reflects mention', unread.count >= 1, `count=${unread.count}`);

  if (mention) {
    await req('PATCH', `/notifications/${mention.id}/read`, bob.token);
    const { body: unread2 } = await req('GET', '/notifications/unread-count', bob.token);
    ok('mark read decrements unread', unread2.count === unread.count - 1);
  }

  // DM notification
  const { body: dmOpen } = await req('POST', '/dm/conversations', alice.token, { userId: bob.user.id });
  const convId = dmOpen.conversation?.id ?? dmOpen.id;
  await req('POST', `/dm/conversations/${convId}/messages`, alice.token, { content: 'hi bob (dm)' });
  await sleep(400);
  const { body: bobNotifs2 } = await req('GET', '/notifications', bob.token);
  ok('DM creates a notification', bobNotifs2.data?.some((n) => n.type === 'DM'));

  // Preference: mute the workspace → mentions suppressed
  await req('POST', '/notifications/preferences', bob.token, {
    scopeType: 'workspace', scopeId: ws.id, level: 'nothing',
  });
  const before = (await req('GET', '/notifications/unread-count', bob.token)).body.count;
  await req('POST', `/channels/${general.id}/messages`, alice.token, { content: 'ignored @bob ping' });
  await sleep(500);
  const after = (await req('GET', '/notifications/unread-count', bob.token)).body.count;
  ok("'nothing' preference suppresses mention notification", after === before, `${before} → ${after}`);
  // reset
  await req('POST', '/notifications/preferences', bob.token, { scopeType: 'workspace', scopeId: ws.id, level: 'all' });

  // DND schedule
  await req('POST', '/notifications/dnd', bob.token, { dndStart: '00:00', dndEnd: '23:59' });
  const dndBefore = (await req('GET', '/notifications/unread-count', bob.token)).body.count;
  await req('POST', `/channels/${general.id}/messages`, alice.token, { content: 'dnd test @bob' });
  await sleep(500);
  const dndAfter = (await req('GET', '/notifications/unread-count', bob.token)).body.count;
  ok('DND window suppresses notifications', dndAfter === dndBefore);
  await req('POST', '/notifications/dnd', bob.token, { dndStart: null, dndEnd: null });

  ok('VAPID public key exposed', (await req('GET', '/notifications/push/public-key', bob.token)).body.publicKey?.length > 20);

  console.log('\n── Moderation: word filter + anti-spam ──');
  await req('POST', `/workspaces/${ws.id}/word-filters`, alice.token, { pattern: 'forbiddenword', action: 'BLOCK' });
  const blocked = await req('POST', `/channels/${general.id}/messages`, bob.token, { content: 'this has forbiddenword in it' });
  ok('word filter blocks message', blocked.status === 403, `status=${blocked.status}`);

  const okMsg = await req('POST', `/channels/${general.id}/messages`, bob.token, { content: 'a perfectly fine message' });
  ok('clean message passes filter', okMsg.status === 201);

  // Duplicate detection
  const dup = await req('POST', `/channels/${general.id}/messages`, bob.token, { content: 'a perfectly fine message' });
  ok('duplicate message blocked', dup.status === 403);

  console.log('\n── Moderation: custom roles + permissions ──');
  const { body: perms } = await req('GET', `/workspaces/${ws.id}/my-permissions`, bob.token);
  ok('member has base permissions only', !perms.names.includes('MANAGE_ROLES') && perms.names.includes('SEND_MESSAGES'));

  const mask = (P.MANAGE_MESSAGES | P.VIEW_AUDIT_LOG).toString();
  const { body: role } = await req('POST', `/workspaces/${ws.id}/roles`, alice.token, {
    name: 'Helper', color: '#5865F2', permissions: mask,
  });
  ok('custom role created', !!role.id);

  await req('POST', `/workspaces/${ws.id}/members/${bob.user.id}/roles`, alice.token, { roleId: role.id });
  const { body: perms2 } = await req('GET', `/workspaces/${ws.id}/my-permissions`, bob.token);
  ok('assigned role grants permissions', perms2.names.includes('MANAGE_MESSAGES') && perms2.names.includes('VIEW_AUDIT_LOG'));

  // Bad mask rejected
  const badRole = await req('POST', `/workspaces/${ws.id}/roles`, alice.token, { name: 'Bad', permissions: '999999999999' });
  ok('unknown permission bits rejected', badRole.status === 400);

  console.log('\n── Moderation: reports ──');
  const { body: badMsg } = await req('POST', `/channels/${general.id}/messages`, bob.token, { content: 'something worth reporting' });
  const { body: report } = await req('POST', `/workspaces/${ws.id}/reports`, alice.token, {
    messageId: badMsg.id, reason: 'spam',
  });
  ok('report created with content snapshot', report.contentSnapshot === 'something worth reporting');

  const { body: queue } = await req('GET', `/workspaces/${ws.id}/reports?status=OPEN`, alice.token);
  ok('report appears in moderator queue', queue.some((r) => r.id === report.id));

  await req('POST', `/workspaces/${ws.id}/reports/${report.id}/resolve`, alice.token, { status: 'RESOLVED', note: 'handled' });
  const { body: openAfter } = await req('GET', `/workspaces/${ws.id}/reports?status=OPEN`, alice.token);
  ok('resolved report leaves open queue', !openAfter.some((r) => r.id === report.id));

  console.log('\n── Moderation: timeout + ban ──');
  const { body: timeoutRes } = await req('POST', `/workspaces/${ws.id}/members/${bob.user.id}/timeout`, alice.token, {
    minutes: 60, reason: 'cooldown',
  });
  ok('timeout action created', timeoutRes.type === 'TIMEOUT');
  const sendWhileTimedOut = await req('POST', `/channels/${general.id}/messages`, bob.token, { content: 'can I talk?' });
  ok('timed-out member cannot send', sendWhileTimedOut.status === 403);

  // Bob (now has MANAGE_MESSAGES but not KICK/BAN) cannot ban
  const bobBan = await req('POST', `/workspaces/${ws.id}/members/${alice.user.id}/ban`, bob.token, {});
  ok('member without BAN permission is refused', bobBan.status === 403);

  console.log('\n── Moderation: audit log ──');
  const { body: audit } = await req('GET', `/workspaces/${ws.id}/audit-log`, alice.token);
  const actions = audit.data.map((a) => a.action);
  ok('audit log records role + moderation actions',
    actions.includes('role.create') && actions.includes('member.timeout') && actions.includes('report.resolve'),
    actions.slice(0, 5).join(', '));

  console.log(`\n${'─'.repeat(40)}\nRESULT: ${pass} passed, ${fail} failed\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((err) => { console.error('Smoke test crashed:', err); process.exit(1); });
