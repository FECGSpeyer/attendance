// node --experimental-strip-types --test supabase/functions/evaluate-critical-rules/period.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveStart, loadStart, rulePeriodStart, sinceTypeIds } from './period.ts';

const now = new Date('2026-12-22T10:00:00Z');

test('sinceTypeIds', () => {
  assert.equal(sinceTypeIds({ id: 'a' }), null);
  assert.equal(sinceTypeIds({ id: 'a', since_type_ids: [] }), null);
  assert.equal(sinceTypeIds({ id: 'a', since_type_ids: null }), null);
  assert.deepEqual(sinceTypeIds({ id: 'a', since_type_ids: ['t1', ''] }), ['t1']);
});

test('days, season, all, legacy', () => {
  assert.equal(
    rulePeriodStart({ id: 'a', period_type: 'days', period_days: 10 }, { now, seasonStart: null })?.toISOString(),
    '2026-12-12T10:00:00.000Z',
  );
  assert.equal(
    rulePeriodStart({ id: 'a', period_type: 'season' }, { now, seasonStart: '2026-09-01T00:00:00Z' })?.toISOString(),
    '2026-09-01T00:00:00.000Z',
  );
  assert.equal(rulePeriodStart({ id: 'a', period_type: 'season' }, { now, seasonStart: null }), null);
  assert.equal(rulePeriodStart({ id: 'a', period_type: 'all' }, { now, seasonStart: '2026-09-01' }), null);
  assert.equal(rulePeriodStart({ id: 'a' }, { now, seasonStart: null }), null);
});

test('since last Termin of a type', () => {
  const rule = { id: 'a', period_type: 'all', since_type_ids: ['vortrag'] };
  const last = new Date('2026-12-20T18:00:00Z');
  assert.equal(rulePeriodStart(rule, { now, seasonStart: '2026-09-01T00:00:00Z', sinceStart: last }), last);
  // none yet: season start, else all time
  assert.equal(
    rulePeriodStart(rule, { now, seasonStart: '2026-09-01T00:00:00Z', sinceStart: null })?.toISOString(),
    '2026-09-01T00:00:00.000Z',
  );
  assert.equal(rulePeriodStart(rule, { now, seasonStart: null }), null);
});

test('effectiveStart takes the later lastSolve', () => {
  const start = new Date('2026-12-01T00:00:00Z');
  assert.equal(effectiveStart(start, null), start);
  assert.equal(effectiveStart(start, '2026-11-01T00:00:00Z'), start);
  assert.equal(effectiveStart(start, '2026-12-05T00:00:00Z')?.toISOString(), '2026-12-05T00:00:00.000Z');
  assert.equal(effectiveStart(null, '2026-12-05T00:00:00Z')?.toISOString(), '2026-12-05T00:00:00.000Z');
});

test('loadStart', () => {
  const a = new Date('2026-12-01T00:00:00Z');
  const b = new Date('2026-11-01T00:00:00Z');
  assert.equal(loadStart([a, b]), b);
  assert.equal(loadStart([a, null]).toISOString(), '2000-01-01T00:00:00.000Z');
  assert.equal(loadStart([]).toISOString(), '2000-01-01T00:00:00.000Z');
});
