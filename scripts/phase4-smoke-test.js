/* eslint-disable no-console */
/**
 * Phase 4 voice signaling smoke test.
 *
 * Exercises the full mediasoup signaling path over the /voice namespace:
 * join (router caps), transport creation, peer join/leave events, AV state
 * broadcast, roster REST endpoint, and user limits. Actual media (produce/
 * consume) needs a browser WebRTC stack and is verified manually.
 *
 *   node scripts/phase4-smoke-test.js
 */

const { io } = require('socket.io-client');

const API = 'http://localhost:3001/api/v1';
const WS = 'http://localhost:3001';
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

function connectVoice(token) {
  return new Promise((resolve, reject) => {
    const socket = io(`${WS}/voice`, { auth: { token }, transports: ['websocket'] });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
    setTimeout(() => reject(new Error('voice connect timeout')), 5000);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${event} ack timeout`)), 8000);
    socket.emit(event, payload ?? {}, (res) => {
      clearTimeout(t);
      resolve(res);
    });
  });
}

function waitFor(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${event} not received`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

async function main() {
  console.log('\n── Setup ──');
  const alice = await login('alice@test.dev');
  const bob = await login('bob@test.dev');

  const { body: ws } = await req('POST', '/workspaces', alice.token, {
    name: `Voice Test ${Date.now()}`,
  });
  const { body: invite } = await req('POST', `/workspaces/${ws.id}/invites`, alice.token, {});
  await req('POST', `/invites/${invite.code}/join`, bob.token);

  const { status: chStatus, body: voiceChannel } = await req(
    'POST',
    `/workspaces/${ws.id}/channels`,
    alice.token,
    { name: 'lounge', type: 'VOICE' },
  );
  ok('voice channel created', chStatus === 201 && voiceChannel.type === 'VOICE');

  console.log('\n── Voice namespace auth ──');
  let unauthorized = false;
  try {
    await new Promise((resolve, reject) => {
      const s = io(`${WS}/voice`, { auth: { token: 'garbage' }, transports: ['websocket'] });
      s.on('connect', resolve);
      s.on('connect_error', reject);
      setTimeout(() => reject(new Error('timeout')), 4000);
    });
  } catch {
    unauthorized = true;
  }
  ok('bad token rejected', unauthorized);

  const aliceSock = await connectVoice(alice.token);
  const bobSock = await connectVoice(bob.token);
  ok('both users connected to /voice', aliceSock.connected && bobSock.connected);

  console.log('\n── Join + router capabilities ──');
  const joinRes = await emitAck(aliceSock, 'voice:join', { channelId: voiceChannel.id });
  ok(
    'join returns router RTP capabilities',
    Array.isArray(joinRes.routerRtpCapabilities?.codecs) &&
      joinRes.routerRtpCapabilities.codecs.some((c) => c.mimeType === 'audio/opus') &&
      joinRes.routerRtpCapabilities.codecs.some((c) => c.mimeType === 'video/VP8'),
    `${joinRes.routerRtpCapabilities?.codecs?.length ?? 0} codecs`,
  );
  ok('join returns own participant', joinRes.participants?.length === 1);

  console.log('\n── WebRTC transports ──');
  const t1 = await emitAck(aliceSock, 'voice:create-transport');
  ok(
    'send transport created (ICE + DTLS params)',
    !!t1.id && !!t1.iceParameters && Array.isArray(t1.iceCandidates) && !!t1.dtlsParameters,
    `${t1.iceCandidates?.length ?? 0} ICE candidates`,
  );
  const t2 = await emitAck(aliceSock, 'voice:create-transport');
  ok('second (recv) transport created', !!t2.id && t2.id !== t1.id);

  console.log('\n── Peer events + roster ──');
  const peerJoinedPromise = waitFor(aliceSock, 'voice:peer-joined');
  const bobJoin = await emitAck(bobSock, 'voice:join', { channelId: voiceChannel.id });
  ok('second peer sees existing participants', bobJoin.participants?.length === 2);

  const peerJoined = await peerJoinedPromise;
  ok('existing peer notified of join', peerJoined.participant?.userId === bob.user.id);

  const { body: rosters } = await req(
    'GET',
    `/workspaces/${ws.id}/voice-states`,
    alice.token,
  );
  const lounge = rosters.find((r) => r.channelId === voiceChannel.id);
  ok('REST roster endpoint reflects both peers', lounge?.participants?.length === 2);

  console.log('\n── AV state broadcast ──');
  const statePromise = waitFor(aliceSock, 'voice:peer-state');
  await emitAck(bobSock, 'voice:set-state', { muted: true });
  const state = await statePromise;
  ok('mute state broadcast to peers', state.userId === bob.user.id && state.muted === true);

  console.log('\n── User limit ──');
  const { body: tiny } = await req('POST', `/workspaces/${ws.id}/channels`, alice.token, {
    name: 'tiny-room',
    type: 'VOICE',
  });
  // set limit 1 via channel update
  await req('PATCH', `/workspaces/${ws.id}/channels/${tiny.id}`, alice.token, { userLimit: 1 });
  const cSock = await connectVoice(alice.token);
  await emitAck(cSock, 'voice:join', { channelId: tiny.id });
  const full = await emitAck(bobSock, 'voice:join', { channelId: tiny.id });
  ok('user limit enforced', full.error === 'This voice channel is full', full.error ?? 'joined?!');
  cSock.disconnect();

  console.log('\n── Leave ──');
  const peerLeftPromise = waitFor(aliceSock, 'voice:peer-left');
  await emitAck(bobSock, 'voice:leave');
  const left = await peerLeftPromise;
  ok('leave notifies peers', left.userId === bob.user.id);

  await emitAck(aliceSock, 'voice:leave');
  const { body: rostersAfter } = await req(
    'GET',
    `/workspaces/${ws.id}/voice-states`,
    alice.token,
  );
  ok(
    'rooms empty after leave (router closed)',
    !rostersAfter.some((r) => r.channelId === voiceChannel.id && r.participants.length > 0),
  );

  aliceSock.disconnect();
  bobSock.disconnect();

  console.log(`\n${'─'.repeat(40)}\nRESULT: ${pass} passed, ${fail} failed\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error('Smoke test crashed:', err.message);
  process.exit(1);
});
