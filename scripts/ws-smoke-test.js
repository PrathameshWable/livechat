/* eslint-disable no-console */
/* Phase 2 WebSocket smoke test: two clients, real-time delivery + typing.
   Self-contained — logs in alice/bob and creates a fresh workspace + channel.
     node scripts/ws-smoke-test.js */
const { io } = require('socket.io-client');

const API = 'http://localhost:3001';
const REST = `${API}/api/v1`;

async function req(method, path, token, body) {
  const res = await fetch(`${REST}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return json.data ?? json;
}

async function login(email) {
  const body = await req('POST', '/auth/login', null, { email, password: 'Password123!' });
  if (!body.tokens) throw new Error(`login failed for ${email}`);
  return body.tokens.accessToken;
}

const results = [];
let done = false;
function finish(ok, note) {
  if (done) return;
  done = true;
  results.forEach((r) => console.log(r));
  console.log(ok ? `PASS: ${note}` : `FAIL: ${note}`);
  process.exit(ok ? 0 : 1);
}

async function main() {
  const tokenA = await login('alice@test.dev');
  const tokenB = await login('bob@test.dev');

  // Fresh workspace so the test is isolated; invite bob in.
  const ws = await req('POST', '/workspaces', tokenA, { name: `WS Test ${Date.now()}` });
  const detail = await req('GET', `/workspaces/${ws.id}`, tokenA);
  const channel = detail.channels.find((c) => c.name === 'general');
  const invite = await req('POST', `/workspaces/${ws.id}/invites`, tokenA, {});
  await req('POST', `/invites/${invite.code}/join`, tokenB);

  const workspaceId = ws.id;
  const channelId = channel.id;

  setTimeout(() => finish(false, 'timeout after 15s'), 15000);

  const alice = io(API, { auth: { token: tokenA }, transports: ['websocket'] });
  const bob = io(API, { auth: { token: tokenB }, transports: ['websocket'] });
  let typingSeen = false;

  alice.on('connect_error', (e) => finish(false, `alice connect error: ${e.message}`));
  bob.on('connect_error', (e) => finish(false, `bob connect error: ${e.message}`));

  await Promise.all([
    new Promise((res) => alice.on('connect', res)),
    new Promise((res) => bob.on('connect', res)),
  ]);
  results.push('1. Both sockets connected + authenticated');

  const joinA = await alice.emitWithAck('workspace:join', { workspaceId }).catch(() => null);
  const joinB = await bob.emitWithAck('workspace:join', { workspaceId }).catch(() => null);
  results.push(`2. Rooms joined: alice=${JSON.stringify(joinA)} bob=${JSON.stringify(joinB)}`);

  bob.on('typing:update', (p) => {
    if (p.users.some((u) => u.username === 'alice')) {
      typingSeen = true;
      results.push('3. Bob saw "alice is typing…"');
    }
  });

  bob.on('message:new', (p) => {
    results.push(`4. Bob received real-time message: "${p.message.content}" (nonce=${p.message.nonce})`);
    finish(
      typingSeen && p.message.content === 'realtime hello!',
      'real-time delivery + typing indicators working',
    );
  });

  alice.emit('typing:start', { channelId });
  setTimeout(() => {
    alice.emit('message:send', {
      channelId,
      content: 'realtime hello!',
      nonce: '123e4567-e89b-42d3-a456-426614174000',
    });
  }, 600);
}

main().catch((e) => finish(false, e.message));
