// node --experimental-strip-types --test supabase/functions/synonyms-gpt/guard.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedTenants, bearerToken, callTenant, limitsFor, rateArgs, requestTenant, TENANT_HOUR_LIMIT, USER_DAY_LIMIT, USER_HOUR_LIMIT } from './guard.ts';

test('allowedTenants: only Admin and Verantwortlicher, as in both apps', () => {
  const m = [
    { tenantId: 1, role: 2 }, // Spieler
    { tenantId: 2, role: 5 },
    { tenantId: '3', role: '1' },
    { tenantId: 4, role: 3 }, // Beobachter
    { tenantId: 5, role: 9 }, // Stimmführer-Helfer
    { tenantId: 6, role: 4 }, // Helfer
    { tenantId: 7, role: 7 }, // Bewerber
  ];
  assert.deepEqual(allowedTenants(m, null), [2, 3]);
});

test('allowedTenants: with tenantId only that tenant', () => {
  const m = [{ tenantId: 2, role: 5 }, { tenantId: 8, role: 2 }];
  assert.deepEqual(allowedTenants(m, 2), [2]);
  assert.deepEqual(allowedTenants(m, 8), []);
  assert.deepEqual(allowedTenants(m, 9), []);
  assert.deepEqual(allowedTenants([], null), []);
});

test('limitsFor: account per hour and day and always the tenant', () => {
  assert.deepEqual(limitsFor('u1', 4).map((l) => [l.bucket, l.limit, l.windowSeconds]), [
    ['synonyms:user:u1:h', USER_HOUR_LIMIT, 3600],
    ['synonyms:user:u1:d', USER_DAY_LIMIT, 86400],
    ['synonyms:tenant:4:h', TENANT_HOUR_LIMIT, 3600],
  ]);
  assert.deepEqual(rateArgs(limitsFor('u1', 4)), {
    p_buckets: ['synonyms:user:u1:h', 'synonyms:user:u1:d', 'synonyms:tenant:4:h'],
    p_limits: [USER_HOUR_LIMIT, USER_DAY_LIMIT, TENANT_HOUR_LIMIT],
    p_window_seconds: [3600, 86400, 3600],
  });
});

test('callTenant: requested tenant only when the user edits groups there', () => {
  const m = [{ tenantId: 2, role: 5 }, { tenantId: 8, role: 2 }, { tenantId: 9, role: 1 }];
  assert.equal(callTenant(m, 2, 9), 2);
  assert.equal(callTenant(m, 8, null), null);
  assert.equal(callTenant(m, 77, null), null);
});

test('callTenant: without a request never null when allowed somewhere (no bucket bypass)', () => {
  const m = [{ tenantId: 9, role: 1 }, { tenantId: 2, role: 5 }, { tenantId: 8, role: 2 }];
  assert.equal(callTenant(m, null, 9), 9); // current tenant
  assert.equal(callTenant(m, null, '9'), 9);
  assert.equal(callTenant(m, null, 8), 2); // current tenant without the role: lowest allowed
  assert.equal(callTenant(m, null, undefined), 2);
  assert.equal(callTenant([{ tenantId: 8, role: 2 }], null, 8), null);
  assert.equal(callTenant([], null, null), null);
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
