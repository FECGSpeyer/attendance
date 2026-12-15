// node --experimental-strip-types --test supabase/functions/_shared/archived.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allPages, archivedUserIds, chunk, isArchivedUser, normalizeUserId, PAGE_SIZE, withoutArchived, type PlayerLinkRow, type PlayerPage } from './archived.ts';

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

test('ids are compared trimmed and lowercase', async () => {
  const id = '8F14E45F-CEEA-467A-9575-5B8A1B2C3D4E';
  const calls: string[][] = [];
  const page = fakePage([{ appId: id.toLowerCase(), left: '2026-03-03' }], PAGE_SIZE, calls);
  const set = await archivedUserIds(page, [` ${id} `]);
  // queried as stored (lowercase), found under both spellings
  assert.deepEqual(calls[0], [id.toLowerCase()]);
  assert.ok(set.has(id.toLowerCase()));
  assert.ok(set.has(` ${id} `));
  assert.deepEqual(await withoutArchived(page, [id, 'other']), ['other']);
});

test('a row stored in upper case still counts', async () => {
  // Postgres compares uuid values case-insensitively; this fake does too.
  const rows: PlayerLinkRow[] = [{ appId: 'ABC-1', left: '2026-03-03' }];
  const loose: PlayerPage = async (appIds, from, to) => ({
    data: rows.filter((r) => appIds.includes(normalizeUserId(r.appId))).slice(from, to + 1),
    error: null,
  });
  assert.equal(await isArchivedUser(loose, 'abc-1'), true);
  assert.equal(await isArchivedUser(loose, ''), false);
});

test('an active row in the same tenant wins, whatever the spelling', async () => {
  const page: PlayerPage = async (_ids, from, to) => ({
    data: [{ appId: 'aa-1', left: '2026-01-01' }, { appId: 'AA-1 ', left: null }].slice(from, to + 1),
    error: null,
  });
  assert.equal(await isArchivedUser(page, 'aa-1'), false);
});

test('isArchivedUser throws when the read fails (fail closed)', async () => {
  await assert.rejects(isArchivedUser(async () => ({ data: null, error: { message: 'down' } }), 'u1'));
});

test('normalizeUserId', () => {
  assert.equal(normalizeUserId(' AbC '), 'abc');
  assert.equal(normalizeUserId(null), '');
  assert.equal(normalizeUserId(42), '');
});
