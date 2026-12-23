import { test } from 'node:test';
import assert from 'node:assert/strict';
import { topicOverride, wantsTopic } from './notification-topics.ts';

test('a group without own value follows the general switch', () => {
  assert.equal(wantsTopic({ tenant_settings: {} }, 1, 'reminders', true), true);
  assert.equal(wantsTopic({ tenant_settings: {} }, 1, 'reminders', false), false);
  assert.equal(wantsTopic({}, 1, 'reminders', true), true, 'column missing');
});

test('the own value of a group wins in both directions', () => {
  const c = { tenant_settings: { '1': { reminders: false }, '2': { reminders: true } } };
  assert.equal(wantsTopic(c, 1, 'reminders', true), false);
  assert.equal(wantsTopic(c, 2, 'reminders', false), true);
  assert.equal(wantsTopic(c, '2', 'reminders', false), true, 'tenant id as string');
  assert.equal(wantsTopic(c, 3, 'reminders', true), true);
  assert.equal(wantsTopic(c, 1, 'messages', true), true, 'other topic');
});

test('malformed settings are ignored', () => {
  assert.equal(topicOverride(null, 1, 'tasks'), undefined);
  assert.equal(topicOverride([], 1, 'tasks'), undefined);
  assert.equal(topicOverride({ '1': [] }, 1, 'tasks'), undefined);
  assert.equal(topicOverride({ '1': { tasks: 'no' } }, 1, 'tasks'), undefined);
});
