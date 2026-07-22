/* eslint-disable no-console */
/**
 * Phase 3 smoke test: attachments (presign → PUT → send), reactions, threads,
 * pins, forwarding, link previews, jump-to-message context, DM attachments +
 * read receipts.
 *
 * Requires the API on :3001, MinIO on :9000, and alice/bob test users.
 *   node scripts/phase3-smoke-test.js
 */

const API = 'http://localhost:3001/api/v1';
let pass = 0;
let fail = 0;

function ok(name, cond, extra = '') {
  if (cond) {
    pass++;
    console.log(`  PASS  ${name}${extra ? ` — ${extra}` : ''}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name}${extra ? ` — ${extra}` : ''}`);
  }
}

async function req(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json.data ?? json };
}

async function login(email) {
  const { body, status } = await req('POST', '/auth/login', null, {
    email,
    password: 'Password123!',
  });
  if (status !== 200) throw new Error(`Login failed for ${email}: ${status}`);
  return { token: body.tokens.accessToken, user: body.user };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Note: message POSTs below are throttled with sleep(1100) so the Phase 5
// anti-spam flood limit (6 msgs / 5s per user) never trips during this test.

async function main() {
  console.log('\n── Setup ──');
  const alice = await login('alice@test.dev');
  const bob = await login('bob@test.dev');
  console.log(`  logged in: alice=${alice.user.id.slice(0, 8)} bob=${bob.user.id.slice(0, 8)}`);

  // Fresh workspace for a clean slate
  const { body: ws } = await req('POST', '/workspaces', alice.token, {
    name: `Phase3 Test ${Date.now()}`,
  });
  const { body: wsDetail } = await req('GET', `/workspaces/${ws.id}`, alice.token);
  const general = wsDetail.channels.find((c) => c.name === 'general');
  ok('workspace + #general created', !!general);

  // Bob joins via invite
  const { body: invite } = await req('POST', `/workspaces/${ws.id}/invites`, alice.token, {});
  await req('POST', `/invites/${invite.code}/join`, bob.token);
  const { body: members } = await req('GET', `/workspaces/${ws.id}/members`, alice.token);
  ok('bob joined workspace', members.length === 2);

  console.log('\n── File uploads (presign → PUT → attach) ──');
  const fileContent = Buffer.from('hello phase 3 attachment');
  const { status: presignStatus, body: presign } = await req('POST', '/files/presign', alice.token, {
    fileName: 'hello.txt',
    contentType: 'text/plain',
    size: fileContent.length,
  });
  ok('presign returns upload URL', presignStatus === 200 && !!presign.uploadUrl && !!presign.attachmentId);

  const putRes = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'Content-Length': String(fileContent.length) },
    body: fileContent,
  });
  ok('direct PUT to MinIO succeeds', putRes.ok, `status=${putRes.status}`);

  const { status: sendStatus, body: msgWithFile } = await req(
    'POST',
    `/channels/${general.id}/messages`,
    alice.token,
    { content: 'here is a file', attachmentIds: [presign.attachmentId] },
  );
  ok(
    'message linked attachment',
    sendStatus === 201 && msgWithFile.attachments?.length === 1,
    `attachments=${msgWithFile.attachments?.length}`,
  );

  const dl = await fetch(msgWithFile.attachments[0].url);
  const dlText = await dl.text();
  ok('attachment publicly downloadable', dl.ok && dlText === 'hello phase 3 attachment');

  // Oversize rejection
  const { status: bigStatus } = await req('POST', '/files/presign', alice.token, {
    fileName: 'big.bin',
    contentType: 'application/octet-stream',
    size: 26 * 1024 * 1024,
  });
  ok('oversize upload rejected', bigStatus === 400);

  console.log('\n── Reactions ──');
  await sleep(1100);
  const { body: rootMsg } = await req('POST', `/channels/${general.id}/messages`, alice.token, {
    content: 'react to me',
  });
  await req('POST', `/messages/${rootMsg.id}/reactions`, alice.token, { emoji: '👍' });
  await req('POST', `/messages/${rootMsg.id}/reactions`, bob.token, { emoji: '👍' });
  await req('POST', `/messages/${rootMsg.id}/reactions`, bob.token, { emoji: '🔥' });

  let { body: page } = await req('GET', `/channels/${general.id}/messages?limit=10`, alice.token);
  let fetched = page.data.find((m) => m.id === rootMsg.id);
  const thumbs = fetched.reactions.find((g) => g.emoji === '👍');
  ok('reactions grouped with counts', thumbs?.count === 2 && fetched.reactions.length === 2);

  await req('DELETE', `/messages/${rootMsg.id}/reactions/${encodeURIComponent('👍')}`, bob.token);
  ({ body: page } = await req('GET', `/channels/${general.id}/messages?limit=10`, alice.token));
  fetched = page.data.find((m) => m.id === rootMsg.id);
  ok(
    'reaction removal decrements',
    fetched.reactions.find((g) => g.emoji === '👍')?.count === 1,
  );

  console.log('\n── Threads ──');
  await sleep(1100);
  const { body: reply1 } = await req('POST', `/channels/${general.id}/messages`, bob.token, {
    content: 'thread reply one',
    parentId: rootMsg.id,
  });
  await sleep(1100);
  await req('POST', `/channels/${general.id}/messages`, alice.token, {
    content: 'thread reply two',
    parentId: rootMsg.id,
  });

  const { body: thread } = await req('GET', `/messages/${rootMsg.id}/thread`, alice.token);
  ok('thread fetch returns root + replies', thread.root.id === rootMsg.id && thread.replies.length === 2);
  ok('root replyCount updated', thread.root.replyCount === 2);

  ({ body: page } = await req('GET', `/channels/${general.id}/messages?limit=50`, alice.token));
  ok(
    'thread replies excluded from main feed',
    !page.data.some((m) => m.id === reply1.id),
  );

  // Reply-to-reply resolves to root (single-level threads)
  await sleep(1100);
  const { body: nested } = await req('POST', `/channels/${general.id}/messages`, alice.token, {
    content: 'nested reply',
    parentId: reply1.id,
  });
  ok('reply-to-reply reparents to root', nested.parentId === rootMsg.id);

  console.log('\n── Pins ──');
  const { status: bobPinStatus } = await req('POST', `/messages/${rootMsg.id}/pin`, bob.token);
  ok('member cannot pin (moderator+)', bobPinStatus === 403);

  const { status: pinStatus } = await req('POST', `/messages/${rootMsg.id}/pin`, alice.token);
  const { body: pins } = await req('GET', `/channels/${general.id}/pins`, alice.token);
  ok('owner pins message', pinStatus === 200 && pins.some((p) => p.id === rootMsg.id));

  await req('DELETE', `/messages/${rootMsg.id}/pin`, alice.token);
  const { body: pins2 } = await req('GET', `/channels/${general.id}/pins`, alice.token);
  ok('unpin removes from list', !pins2.some((p) => p.id === rootMsg.id));

  console.log('\n── Forwarding ──');
  const { body: chan2 } = await req('POST', `/workspaces/${ws.id}/channels`, alice.token, {
    name: 'random',
  });
  const { body: forwarded } = await req('POST', `/messages/${rootMsg.id}/forward`, alice.token, {
    targetChannelId: chan2.id,
    comment: 'check this out',
  });
  ok(
    'forward carries snapshot',
    forwarded.forwardOf?.messageId === rootMsg.id &&
      forwarded.forwardOf?.channelName === 'general' &&
      forwarded.content === 'check this out',
  );

  console.log('\n── Link previews ──');
  await sleep(1100);
  const { body: linkMsg } = await req('POST', `/channels/${general.id}/messages`, alice.token, {
    content: 'look at https://example.com/',
  });
  await sleep(4000); // previews resolve async
  const { body: ctxForLink } = await req('GET', `/messages/${linkMsg.id}/context`, alice.token);
  const linkFetched = ctxForLink.messages.find((m) => m.id === linkMsg.id);
  ok(
    'OG/title preview resolved + persisted',
    Array.isArray(linkFetched?.linkPreviews) && !!linkFetched.linkPreviews[0]?.title,
    linkFetched?.linkPreviews?.[0]?.title ?? 'none',
  );

  const yt = require('crypto');
  void yt;
  await sleep(1100);
  const { body: ytMsg } = await req('POST', `/channels/${general.id}/messages`, alice.token, {
    content: 'watch https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  });
  await sleep(4000);
  const { body: ctxYt } = await req('GET', `/messages/${ytMsg.id}/context`, alice.token);
  const ytFetched = ctxYt.messages.find((m) => m.id === ytMsg.id);
  ok(
    'youtube id extracted',
    ytFetched?.linkPreviews?.[0]?.youtubeId === 'dQw4w9WgXcQ',
    ytFetched?.linkPreviews?.[0]?.youtubeId ?? 'none',
  );

  console.log('\n── Jump-to-message context ──');
  const { body: ctx } = await req('GET', `/messages/${rootMsg.id}/context`, alice.token);
  ok(
    'context includes target',
    ctx.targetMessageId === rootMsg.id && ctx.messages.some((m) => m.id === rootMsg.id),
    `messages=${ctx.messages.length}`,
  );
  const { body: replyCtx } = await req('GET', `/messages/${reply1.id}/context`, alice.token);
  ok(
    'thread reply context resolves to root',
    replyCtx.targetMessageId === rootMsg.id && replyCtx.threadMessageId === reply1.id,
  );

  console.log('\n── DMs: attachments + read receipts ──');
  const { body: dmOpen } = await req('POST', '/dm/conversations', alice.token, {
    userId: bob.user.id,
  });
  const convId = dmOpen.conversation?.id ?? dmOpen.id;
  ok('dm conversation opened', !!convId);

  const dmFile = Buffer.from('dm attachment payload');
  const { body: dmPresign } = await req('POST', '/files/presign', alice.token, {
    fileName: 'dm-note.txt',
    contentType: 'text/plain',
    size: dmFile.length,
  });
  await fetch(dmPresign.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'Content-Length': String(dmFile.length) },
    body: dmFile,
  });
  const { body: dmMsg } = await req('POST', `/dm/conversations/${convId}/messages`, alice.token, {
    content: 'dm with file',
    attachmentIds: [dmPresign.attachmentId],
  });
  ok('dm message carries attachment', dmMsg.attachments?.length === 1);

  await req('POST', `/dm/conversations/${convId}/read`, bob.token, { messageId: dmMsg.id });
  const { body: convDetail } = await req('GET', `/dm/conversations/${convId}`, alice.token);
  const bobState = convDetail.participantStates?.find((p) => p.userId === bob.user.id);
  ok('read receipt recorded', bobState?.lastReadMsgId === dmMsg.id);

  console.log(`\n${'─'.repeat(40)}\nRESULT: ${pass} passed, ${fail} failed\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
