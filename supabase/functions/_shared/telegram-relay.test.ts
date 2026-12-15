// node --experimental-strip-types --test supabase/functions/_shared/telegram-relay.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleRelay, validUrl, type RelayDeps } from './telegram-relay.ts';

const USER = 'user-1';
const OWN_CHAT = '12345';

function deps(over: Partial<RelayDeps> = {}) {
  const sent: { method: string; payload: Record<string, unknown> }[] = [];
  const d: RelayDeps = {
    botConfigured: true,
    userIdForToken: async (token) => (token === 'valid-jwt' ? USER : null),
    ownChatId: async (id) => (id === USER ? OWN_CHAT : null),
    telegram: async (method, payload) => { sent.push({ method, payload }); return { ok: true, messageId: 9 }; },
    log: () => {},
    ...over,
  };
  return { d, sent };
}

const req = (body: unknown, token: string | null = 'valid-jwt', method = 'POST') => new Request('https://x/functions/v1/send-document', {
  method,
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: method === 'POST' ? JSON.stringify(body) : undefined,
});

test('sends the document to the own chat', async () => {
  const { d, sent } = deps();
  const res = await handleRelay(req({ url: 'https://s.example/a.pdf', chat_id: OWN_CHAT }), 'document', d);
  assert.equal(res.status, 200);
  assert.deepEqual(sent, [{ method: 'sendDocument', payload: { chat_id: OWN_CHAT, document: 'https://s.example/a.pdf' } }]);
});

test('numeric chat id from the app matches the stored string', async () => {
  const { d, sent } = deps();
  const res = await handleRelay(req({ url: 'https://s.example/a.png', chat_id: 12345 }), 'photo', d);
  assert.equal(res.status, 200);
  assert.equal(sent[0].method, 'sendPhoto');
});

test('sendAsUrl sends a text message with the link', async () => {
  const { d, sent } = deps();
  await handleRelay(req({ url: 'https://s.example/a.mp3', chat_id: OWN_CHAT, sendAsUrl: true }), 'document', d);
  assert.deepEqual(sent[0], { method: 'sendMessage', payload: { chat_id: OWN_CHAT, text: 'https://s.example/a.mp3' } });
});

test('without a user session (anon key, no header) nothing is sent', async () => {
  for (const token of [null, 'anon-key']) {
    const { d, sent } = deps();
    const res = await handleRelay(req({ url: 'https://s.example/a.pdf', chat_id: OWN_CHAT }), 'document', d);
    void res;
    const r2 = await handleRelay(req({ url: 'https://s.example/a.pdf', chat_id: OWN_CHAT }, token), 'document', d);
    assert.equal(r2.status, 401);
    assert.equal(sent.length, 1); // only the first, valid call
  }
});

test('another chat id is refused', async () => {
  const { d, sent } = deps();
  const res = await handleRelay(req({ url: 'https://s.example/a.pdf', chat_id: '999' }), 'document', d);
  assert.equal(res.status, 403);
  assert.equal(sent.length, 0);
});

test('a user without a linked chat is refused', async () => {
  const { d, sent } = deps({ ownChatId: async () => null });
  const res = await handleRelay(req({ url: 'https://s.example/a.pdf', chat_id: '' }), 'document', d);
  assert.equal(res.status, 400);
  const res2 = await handleRelay(req({ url: 'https://s.example/a.pdf', chat_id: 'null' }), 'document', d);
  assert.equal(res2.status, 403);
  assert.equal(sent.length, 0);
});

test('only http(s) URLs', async () => {
  assert.equal(validUrl('javascript:alert(1)'), null);
  assert.equal(validUrl('file:///etc/passwd'), null);
  assert.equal(validUrl('not a url'), null);
  assert.equal(validUrl(5), null);
  assert.equal(validUrl('https://a.b/c'), 'https://a.b/c');
  const { d } = deps();
  assert.equal((await handleRelay(req({ url: 'ftp://x/y', chat_id: OWN_CHAT }), 'document', d)).status, 400);
});

test('lookup errors answer 500 without details, Telegram errors 502', async () => {
  const { d } = deps({ ownChatId: async () => { throw new Error('db down'); } });
  const res = await handleRelay(req({ url: 'https://s.example/a.pdf', chat_id: OWN_CHAT }), 'document', d);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'internal' });
  const { d: d2 } = deps({ telegram: async () => ({ ok: false }) });
  assert.equal((await handleRelay(req({ url: 'https://s.example/a.pdf', chat_id: OWN_CHAT }), 'document', d2)).status, 502);
});

test('OPTIONS and GET', async () => {
  const { d } = deps();
  assert.equal((await handleRelay(req(null, null, 'OPTIONS'), 'document', d)).status, 200);
  assert.equal((await handleRelay(req(null, null, 'GET'), 'document', d)).status, 405);
});
