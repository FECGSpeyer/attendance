// node --experimental-strip-types --test supabase/functions/synonyms-gpt/guard.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedTenants, bearerToken, limitsFor, requestTenant, TENANT_HOUR_LIMIT, USER_DAY_LIMIT, USER_HOUR_LIMIT } from './guard.ts';

test('allowedTenants: only roles that edit groups', () => {
  const m = [
    { tenantId: 1, role: 2 }, // Spieler
    { tenantId: 2, role: 5 },
    { tenantId: '3', role: '1' },
    { tenantId: 4, role: 3 }, // Beobachter
    { tenantId: 5, role: 9 },
    { tenantId: 6, role: 4 },
    { tenantId: 7, role: 7 }, // Bewerber
  ];
  assert.deepEqual(allowedTenants(m, null), [2, 3, 5, 6]);
});

test('allowedTenants: with tenantId only that tenant', () => {
  const m = [{ tenantId: 2, role: 5 }, { tenantId: 8, role: 2 }];
  assert.deepEqual(allowedTenants(m, 2), [2]);
  assert.deepEqual(allowedTenants(m, 8), []);
  assert.deepEqual(allowedTenants(m, 9), []);
  assert.deepEqual(allowedTenants([], null), []);
});

test('limitsFor: account per hour and day, tenant when known', () => {
  assert.deepEqual(limitsFor('u1', null).map((l) => [l.bucket, l.limit, l.windowSeconds]), [
    ['synonyms:user:u1:h', USER_HOUR_LIMIT, 3600],
    ['synonyms:user:u1:d', USER_DAY_LIMIT, 86400],
  ]);
  assert.deepEqual(limitsFor('u1', 4).at(-1), { bucket: 'synonyms:tenant:4:h', limit: TENANT_HOUR_LIMIT, windowSeconds: 3600 });
});

test('requestTenant', () => {
  assert.equal(requestTenant(undefined), null);
  assert.equal(requestTenant(null), null);
  assert.equal(requestTenant('7'), 7);
  assert.equal(requestTenant(7), 7);
  assert.equal(requestTenant(0), undefined);
  assert.equal(requestTenant('x'), undefined);
  assert.equal(requestTenant(1.5), undefined);
});

test('bearerToken', () => {
  const h = (v: string | null) => (name: string) => (name === 'authorization' ? v : null);
  assert.equal(bearerToken(h('Bearer abc')), 'abc');
  assert.equal(bearerToken(h('Basic abc')), '');
  assert.equal(bearerToken(h(null)), '');
});
