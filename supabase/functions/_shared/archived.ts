// Archived (departed) people must not get messages: their app account keeps
// its tenantUsers row after the person was archived (player.left set), and
// every recipient list that starts from tenantUsers or notifications would
// still reach them. Pure (only ./paging.ts), tested in archived.test.ts.
//
// Rule (same as quick-processor): an account counts as archived in a tenant
// when it has at least one player row there with `left` set and no active
// one. Accounts without any player row (pure admin accounts) stay in.

import { allPages, chunk, type PageResult } from './paging.ts';

export { allPages, chunk, ID_CHUNK, PAGE_SIZE, type PageResult } from './paging.ts';

export interface PlayerLinkRow {
  appId: string | null;
  left: string | null;
}

/// One page of the player rows of [appIds] in the tenant, rows [from]..[to].
export type PlayerPage = (appIds: string[], from: number, to: number) => PromiseLike<PageResult<PlayerLinkRow>>;

/// An account id as the database stores it (auth UUIDs are lowercase); ''
/// for anything that is not a non-empty string.
export function normalizeUserId(id: unknown): string {
  return typeof id === 'string' ? id.trim().toLowerCase() : '';
}

/// The accounts of [userIds] that are archived in the tenant [page] reads.
/// Ids are compared trimmed and lowercase; the set holds the normalized id
/// and the id as passed in, so `.has()` works with either spelling.
/// A failed read throws (callers must not send then).
export async function archivedUserIds(page: PlayerPage, userIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(userIds.map(normalizeUserId).filter((id) => id.length > 0))];
  const archived = new Set<string>();
  const active = new Set<string>();
  for (const part of chunk(ids)) {
    const rows = await allPages<PlayerLinkRow>((from, to) => page(part, from, to));
    for (const row of rows) {
      const appId = normalizeUserId(row.appId);
      if (!appId) continue;
      if (row.left) archived.add(appId);
      else active.add(appId);
    }
  }
  for (const id of active) archived.delete(id);
  for (const id of userIds) {
    if (typeof id === 'string' && archived.has(normalizeUserId(id))) archived.add(id);
  }
  return archived;
}

/// [userIds] without the ones archived in the tenant.
export async function withoutArchived(page: PlayerPage, userIds: string[]): Promise<string[]> {
  const archived = await archivedUserIds(page, userIds);
  return userIds.filter((id) => !archived.has(normalizeUserId(id)));
}

/// Whether the account [userId] is archived in the tenant [page] reads (a
/// caller check: an archived person keeps the rights of their old role in
/// tenantUsers). Throws when the read fails.
export async function isArchivedUser(page: PlayerPage, userId: string): Promise<boolean> {
  const id = normalizeUserId(userId);
  if (!id) return false;
  return (await archivedUserIds(page, [id])).has(id);
}

/// A [PlayerPage] for a supabase-js client (esm.sh or npm build, typed
/// loosely so every function's client fits) and one tenant.
// deno-lint-ignore no-explicit-any
export function playerPageFor(client: any, tenantId: number): PlayerPage {
  return (appIds, from, to) => client
    .from('player')
    .select('appId, left')
    .eq('tenantId', tenantId)
    .in('appId', appIds)
    .order('id')
    .range(from, to);
}

/// Shortcut: [userIds] without the ones archived in [tenantId].
// deno-lint-ignore no-explicit-any
export function dropArchived(client: any, tenantId: number, userIds: string[]): Promise<string[]> {
  return withoutArchived(playerPageFor(client, tenantId), userIds);
}

/// Shortcut: whether the caller [userId] is archived in [tenantId].
// deno-lint-ignore no-explicit-any
export function callerArchived(client: any, tenantId: number, userId: string): Promise<boolean> {
  return isArchivedUser(playerPageFor(client, tenantId), userId);
}
