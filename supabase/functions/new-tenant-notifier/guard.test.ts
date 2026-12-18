// node --experimental-strip-types --test supabase/functions/new-tenant-notifier/guard.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creatorId, creatorName, isFreshTenant, noticeBucket, TENANT_WINDOW_MINUTES } from './guard.ts';

const NOW = Date.parse('2026-12-18T08:00:00Z');
const tenant = (createdAt: string | null) => ({ created_at: createdAt });

test('a tenant created a moment ago is announced', () => {
  assert.equal(isFreshTenant(tenant(new Date(NOW - 20_000).toISOString()), NOW), true);
  // a few seconds ahead (clock difference) is fine
  assert.equal(isFreshTenant(tenant(new Date(NOW + 10_000).toISOString()), NOW), true);
});

test('old, future, broken or missing tenant: no notice', () => {
  const old = new Date(NOW - (TENANT_WINDOW_MINUTES * 60_000 + 1)).toISOString();
  assert.equal(isFreshTenant(tenant(old), NOW), false);
  assert.equal(isFreshTenant(tenant(new Date(NOW + 5 * 60_000).toISOString()), NOW), false);
  assert.equal(isFreshTenant(tenant(null), NOW), false);
  assert.equal(isFreshTenant(tenant('gestern'), NOW), false);
  assert.equal(isFreshTenant(null, NOW), false);
});

test('creator id must be a uuid', () => {
  assert.equal(creatorId('665FE2B4-D53F-4F17-A66B-46C0949AF99A'), '665fe2b4-d53f-4f17-a66b-46c0949af99a');
  assert.equal(creatorId(null), null);
  assert.equal(creatorId(''), null);
  assert.equal(creatorId("x' or 1=1"), null);
  assert.equal(creatorId(42), null);
});

test('creator name: first person with a name, else empty', () => {
  assert.equal(creatorName([{ firstName: ' ', lastName: null }, { firstName: 'Max', lastName: ' Muster ' }]), 'Max Muster');
  assert.equal(creatorName([{ firstName: 'Anna', lastName: null }]), 'Anna');
  assert.equal(creatorName([]), '');
  assert.equal(creatorName(null), '');
});

test('one marker per tenant', () => {
  assert.equal(noticeBucket(42), 'tenant-notice:42');
  assert.notEqual(noticeBucket(42), noticeBucket(43));
});
