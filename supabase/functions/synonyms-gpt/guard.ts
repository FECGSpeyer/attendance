// Caller check and limits of synonyms-gpt. Pure (no imports), tested with
// `node --experimental-strip-types --test` (guard.test.ts).
//
// Every call costs an OpenAI request, so before it:
// - a signed-in user (JWT checked against the Auth server; the anon key has
//   no user and is refused),
// - who edits groups somewhere: role Admin (1), Helfer (4), Verantwortlicher
//   (5) or Stimmführer-Helfer (9) – in the given tenant when the app sends
//   tenantId (newer apps), in any of the user's tenants otherwise (the apps
//   up to now send only the group),
// - within the limits below (edge_rate_take, supabase/sql/edge_rate_limit.sql).

export const EDIT_ROLES = [1, 4, 5, 9] as const;

export interface Membership {
  tenantId: number | string;
  role: number | string;
}

export interface Limit {
  bucket: string;
  limit: number;
  windowSeconds: number;
}

export const USER_HOUR_LIMIT = 30;
export const USER_DAY_LIMIT = 200;
export const TENANT_HOUR_LIMIT = 100;

/// The tenant ids in which the user may generate synonyms; when [tenantId]
/// is given only that one (or none).
export function allowedTenants(memberships: Membership[], tenantId: number | null): number[] {
  const ids = new Set<number>();
  for (const m of memberships) {
    if (!(EDIT_ROLES as readonly number[]).includes(Number(m.role))) continue;
    const id = Number(m.tenantId);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    if (tenantId !== null && id !== tenantId) continue;
    ids.add(id);
  }
  return [...ids];
}

/// The limits one call counts against: per account (hour, day) and, when
/// the app names its tenant, per tenant (hour).
export function limitsFor(userId: string, tenantId: number | null): Limit[] {
  const limits: Limit[] = [
    { bucket: `synonyms:user:${userId}:h`, limit: USER_HOUR_LIMIT, windowSeconds: 3600 },
    { bucket: `synonyms:user:${userId}:d`, limit: USER_DAY_LIMIT, windowSeconds: 86400 },
  ];
  if (tenantId !== null) {
    limits.push({ bucket: `synonyms:tenant:${tenantId}:h`, limit: TENANT_HOUR_LIMIT, windowSeconds: 3600 });
  }
  return limits;
}

/// tenantId of the request: a positive integer, null when not sent, undefined when invalid.
export function requestTenant(raw: unknown): number | null | undefined {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = typeof raw === 'string' ? Number(raw) : raw;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/// The token of an `Authorization: Bearer <token>` header, or '' (same as
/// _shared/caller.ts; kept here so the folder can be copied to attendix alone).
export function bearerToken(header: (name: string) => string | null): string {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header('authorization') ?? '');
  return m ? m[1] : '';
}
