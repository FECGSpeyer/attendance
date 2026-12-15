// node --experimental-strip-types --test supabase/functions/send-ad-hoc-reminder/guard.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maySend, parseRequest, plainSubject, reminderEmailHtml } from './guard.ts';

const A = '11111111-2222-3333-4444-555555555555';
const B = '66666666-7777-8888-9999-000000000000';

test('parseRequest: ids as numbers or numeric strings', () => {
  const r = parseRequest({ attendanceId: '12', tenantId: 3 });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.req, { attendanceId: 12, tenantId: 3, title: null, message: null, playerAppId: null, playerAppIds: null });
});

test('parseRequest: missing or broken ids are refused', () => {
  for (const body of [null, 'x', {}, { attendanceId: 1 }, { attendanceId: 0, tenantId: 1 }, { attendanceId: 1.5, tenantId: 1 }, { attendanceId: 'a', tenantId: 1 }, { attendanceId: 1, tenantId: -2 }]) {
    assert.equal(parseRequest(body).ok, false, JSON.stringify(body));
  }
});

test('parseRequest: title and message must be strings within the limit', () => {
  assert.equal(parseRequest({ attendanceId: 1, tenantId: 1, title: 5 }).ok, false);
  assert.equal(parseRequest({ attendanceId: 1, tenantId: 1, title: 'x'.repeat(501) }).ok, false);
  assert.equal(parseRequest({ attendanceId: 1, tenantId: 1, message: 'x'.repeat(4001) }).ok, false);
  const r = parseRequest({ attendanceId: 1, tenantId: 1, title: '  Hi ', message: '' });
  assert.equal(r.ok, true);
  if (r.ok) { assert.equal(r.req.title, 'Hi'); assert.equal(r.req.message, null); }
});

test('parseRequest: targets are account ids, empty entries dropped, duplicates merged', () => {
  const r = parseRequest({ attendanceId: 1, tenantId: 1, playerAppIds: [A, null, '', A, B] });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.req.playerAppIds, [A, B]);
  const empty = parseRequest({ attendanceId: 1, tenantId: 1, playerAppIds: [] });
  assert.equal(empty.ok && empty.req.playerAppIds, null);
  assert.equal(parseRequest({ attendanceId: 1, tenantId: 1, playerAppIds: ["a') or 1=1"] }).ok, false);
  assert.equal(parseRequest({ attendanceId: 1, tenantId: 1, playerAppIds: 'x' }).ok, false);
  assert.equal(parseRequest({ attendanceId: 1, tenantId: 1, playerAppId: 7 }).ok, false);
  assert.equal(parseRequest({ attendanceId: 1, tenantId: 1, playerAppIds: new Array(5001).fill(A) }).ok, false);
});

test('maySend: Admin, Verantwortlicher, Stimmführer-Helfer for everyone', () => {
  for (const role of [1, 5, 9]) {
    assert.equal(maySend([role], { playerAppId: null, playerAppIds: null }), true, `role ${role}`);
    assert.equal(maySend([role], { playerAppId: null, playerAppIds: [A] }), true, `role ${role}`);
  }
});

test('maySend: Helfer only for one person', () => {
  assert.equal(maySend([4], { playerAppId: A, playerAppIds: null }), true);
  assert.equal(maySend([4], { playerAppId: null, playerAppIds: null }), false);
  assert.equal(maySend([4], { playerAppId: null, playerAppIds: [A] }), false);
});

test('maySend: other roles and no membership are refused', () => {
  for (const role of [2, 3, 6, 7, 8, 99]) {
    assert.equal(maySend([role], { playerAppId: A, playerAppIds: null }), false, `role ${role}`);
  }
  assert.equal(maySend([], { playerAppId: A, playerAppIds: null }), false);
});

test('reminderEmailHtml escapes the sender text and keeps line breaks', () => {
  const html = reminderEmailHtml('<script>x</script>\n<a href="https://evil">klick</a> & "du"', 4, 2, 'Öffnen <b>');
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<a href="https://evil">'));
  assert.ok(html.includes('&lt;script&gt;x&lt;/script&gt;<br>&lt;a href=&quot;https://evil&quot;&gt;klick&lt;/a&gt; &amp; &quot;du&quot;'));
  assert.ok(html.includes('href="https://attendix.de/open-attendance?id=4&amp;tenantId=2"'));
  assert.ok(html.includes('>Öffnen &lt;b&gt;</a>'));
});

test('plainSubject removes line breaks and control characters', () => {
  assert.equal(plainSubject('Probe\r\nBcc: x@y.z\u0007'), 'Probe Bcc: x@y.z');
});
