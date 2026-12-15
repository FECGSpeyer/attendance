// node --experimental-strip-types --test supabase/functions/_shared/archived.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allPages, archivedUserIds, chunk, PAGE_SIZE, withoutArchived, type PlayerLinkRow, type PlayerPage } from './archived.ts';

/// A fake PostgREST: rows filtered by appId, then paged (max [maxRows] per request).
function fakePage(rows: PlayerLinkRow[], maxRows = PAGE_SIZE, calls: string[][] = []): PlayerPage {
  return async (appIds, from, to) => {
    calls.push(appIds);
    const hit = rows.filter((r) => r.appId && appIds.includes(r.appId));
    return { data: hit.slice(from, Math.min(to + 1, from + maxRows)), error: null };
  };
}

test('archived: only a left row and no active row', () => {
  const page = fakePage([
    { appId: 'a', left: '2026-01-01' },
    { appId: 'b', left: null },
    { appId: 'c', left: '2026-01-01' },
    { appId: 'c', left: null }, // archived once, active again
  ]);
  return archivedUserIds(page, ['a', 'b', 'c', 'd']).then((set) => {
    assert.deepEqual([...set], ['a']);
  });
});

test('withoutArchived keeps accounts without a player row and the order', async () => {
  const page = fakePage([{ appId: 'x', left: '2026-02-02' }]);
  assert.deepEqual(await withoutArchived(page, ['admin', 'x', 'y']), ['admin', 'y']);
});

test('ids are read in chunks of 100', async () => {
  const calls: string[][] = [];
  const ids = Array.from({ length: 250 }, (_, i) => `u${i}`);
  await archivedUserIds(fakePage([], PAGE_SIZE, calls), ids);
  // one (empty) page per chunk
  assert.deepEqual(calls.map((c) => c.length), [100, 100, 50]);
});

test('allPages reads past a server cap below the page size', async () => {
  const rows = Array.from({ length: 2500 }, (_, i) => i);
  const got = await allPages<number>(async (from, to) => ({ data: rows.slice(from, Math.min(to + 1, from + 300)), error: null }));
  assert.equal(got.length, 2500);
});

test('allPages throws errors, PGRST103 ends the data', async () => {
  await assert.rejects(allPages(async () => ({ data: null, error: { message: 'boom' } })));
  assert.deepEqual(await allPages(async () => ({ data: null, error: { code: 'PGRST103' } })), []);
});

test('chunk', () => {
  assert.deepEqual(chunk([1, 2, 3], 2), [[1, 2], [3]]);
  assert.deepEqual(chunk([], 2), []);
});
