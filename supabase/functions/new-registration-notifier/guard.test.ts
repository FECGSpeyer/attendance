// node --experimental-strip-types --test supabase/functions/new-registration-notifier/guard.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFreshRegistration, noticeBucket, registrationTelegramHtml, REGISTRATION_WINDOW_MINUTES } from './guard.ts';

const NOW = Date.parse('2026-12-15T12:00:00Z');
const person = (over: Record<string, unknown> = {}) => ({
  self_register: true,
  left: null,
  created_at: new Date(NOW - 30_000).toISOString(),
  ...over,
});

test('a fresh self-registration is announced', () => {
  assert.equal(isFreshRegistration(person(), NOW), true);
});

test('added by the leadership, archived, missing: no notice', () => {
  assert.equal(isFreshRegistration(person({ self_register: false }), NOW), false);
  assert.equal(isFreshRegistration(person({ self_register: null }), NOW), false);
  assert.equal(isFreshRegistration(person({ left: '2026-12-01' }), NOW), false);
  assert.equal(isFreshRegistration(null, NOW), false);
});

test('created_at outside the window, in the future or broken: no notice', () => {
  const old = new Date(NOW - (REGISTRATION_WINDOW_MINUTES * 60_000 + 1)).toISOString();
  assert.equal(isFreshRegistration(person({ created_at: old }), NOW), false);
  assert.equal(isFreshRegistration(person({ created_at: '2099-01-01T00:00:00Z' }), NOW), false);
  assert.equal(isFreshRegistration(person({ created_at: new Date(NOW + 5 * 60_000).toISOString() }), NOW), false);
  assert.equal(isFreshRegistration(person({ created_at: null }), NOW), false);
  assert.equal(isFreshRegistration(person({ created_at: 'gestern' }), NOW), false);
  // a few seconds ahead (clock difference) is fine
  assert.equal(isFreshRegistration(person({ created_at: new Date(NOW + 10_000).toISOString() }), NOW), true);
});

test('one marker per person and tenant', () => {
  assert.equal(noticeBucket(3, 42), 'registration-notice:3:42');
  assert.notEqual(noticeBucket(3, 42), noticeBucket(4, 42));
});

test('Telegram text: name, phone and group cannot add formatting or links', () => {
  const html = registrationTelegramHtml('Chor <A>', 'Neue Anmeldung', ['<a href="https://x">Max</a> *Mu_ster*', '+49 [1]', null, '']);
  assert.equal(html, '<b>Chor &lt;A&gt;</b>\nNeue Anmeldung\n&lt;a href=&quot;https://x&quot;&gt;Max&lt;/a&gt; *Mu_ster*\n+49 [1]');
});
