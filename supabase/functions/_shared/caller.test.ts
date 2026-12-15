// node --experimental-strip-types --test supabase/functions/_shared/caller.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bearerToken, checkCronCaller, isServiceRole, positiveId, safeEqual, sameId } from './caller.ts';

const headers = (h: Record<string, string>) => (name: string) => h[name.toLowerCase()] ?? null;
const SERVICE = 'service-role-key-0123456789';
const CRON = 'cron-secret-0123456789abcdef';

test('safeEqual', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', ''), true);
});

test('bearerToken', () => {
  assert.equal(bearerToken(headers({ authorization: 'Bearer abc.def' })), 'abc.def');
  assert.equal(bearerToken(headers({ authorization: 'bearer   abc ' })), 'abc');
  assert.equal(bearerToken(headers({ authorization: 'Basic abc' })), '');
  assert.equal(bearerToken(headers({})), '');
});

test('isServiceRole needs the exact key, never a short or missing one', () => {
  assert.equal(isServiceRole(headers({ authorization: `Bearer ${SERVICE}` }), SERVICE), true);
  assert.equal(isServiceRole(headers({ authorization: 'Bearer anon-key-0123456789' }), SERVICE), false);
  assert.equal(isServiceRole(headers({ authorization: 'Bearer short' }), 'short'), false);
  assert.equal(isServiceRole(headers({ authorization: 'Bearer ' }), ''), false);
  assert.equal(isServiceRole(headers({}), undefined), false);
});

test('checkCronCaller: cron secret header or service role', () => {
  assert.deepEqual(checkCronCaller(headers({ 'x-cron-secret': CRON, authorization: 'Bearer anon' }), { cronSecret: CRON, serviceRoleKey: SERVICE }), { ok: true, via: 'cron-secret' });
  assert.deepEqual(checkCronCaller(headers({ authorization: `Bearer ${SERVICE}` }), { cronSecret: CRON, serviceRoleKey: SERVICE }), { ok: true, via: 'service-role' });
});

test('checkCronCaller refuses the anon key, a wrong secret and an unset secret', () => {
  const s = { cronSecret: CRON, serviceRoleKey: SERVICE };
  assert.equal(checkCronCaller(headers({ authorization: 'Bearer anon-key-0123456789' }), s).ok, false);
  assert.equal(checkCronCaller(headers({ 'x-cron-secret': CRON + 'x' }), s).ok, false);
  assert.equal(checkCronCaller(headers({ 'x-cron-secret': '' }), { cronSecret: '', serviceRoleKey: SERVICE }).ok, false);
  assert.equal(checkCronCaller(headers({ 'x-cron-secret': 'tooshort' }), { cronSecret: 'tooshort', serviceRoleKey: SERVICE }).ok, false);
  assert.equal(checkCronCaller(headers({}), { cronSecret: null, serviceRoleKey: null }).ok, false);
});

test('positiveId and sameId', () => {
  assert.equal(positiveId('12'), 12);
  assert.equal(positiveId(12), 12);
  assert.equal(positiveId('1e3'), 1000);
  assert.equal(positiveId('x'), null);
  assert.equal(positiveId(0), null);
  assert.equal(positiveId(''), null);
  assert.equal(sameId(123, '123'), true);
  assert.equal(sameId('-100123', -100123), true);
  assert.equal(sameId('1', '2'), false);
  assert.equal(sameId(null, null), false);
  assert.equal(sameId('', ''), false);
});
