// Caller check and limits of synonyms-gpt. Pure (no imports), tested with
// `node --experimental-strip-types --test` (guard.test.ts).
//
// Every call costs an OpenAI request, so before it:
// - a signed-in user (JWT checked against the Auth server; the anon key has
//   no user and is refused),
// - who edits groups in the tenant: role Admin (1) or Verantwortlicher (5),
//   as both apps show "Synonyme generieren". The tenant is the one the app
//   sends (Ionic); without it (Flutter) the account's current tenant
//   (user_metadata.currentTenantId) when the user edits groups there, else the
//   lowest such tenant id – so every call counts against a tenant bucket,
// - not archived in that tenant (index.ts),
// - within all limits below at once (edge_rate_take_all,
//   supabase/sql/edge_rate_limit.sql).

export const EDIT_ROLES = [1, 5] as const;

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

/// The tenant a call runs in: [requested] when the user edits groups there;
/// without a request the current tenant from the account's metadata, else
/// the lowest allowed id. null = not allowed anywhere (403).
export function callTenant(memberships: Membership[], requested: number | null, current: unknown): number | null {
  if (requested !== null) return allowedTenants(memberships, requested)[0] ?? null;
  const allowed = allowedTenants(memberships, null).sort((a, b) => a - b);
  const cur = requestTenant(current);
  if (typeof cur === 'number' && allowed.includes(cur)) return cur;
  return allowed[0] ?? null;
}

/// The limits one call counts against (all of them, edge_rate_take_all):
/// per account (hour, day) and per tenant (hour).
export function limitsFor(userId: string, tenantId: number): Limit[] {
  return [
    { bucket: `synonyms:user:${userId}:h`, limit: USER_HOUR_LIMIT, windowSeconds: 3600 },
    { bucket: `synonyms:user:${userId}:d`, limit: USER_DAY_LIMIT, windowSeconds: 86400 },
    { bucket: `synonyms:tenant:${tenantId}:h`, limit: TENANT_HOUR_LIMIT, windowSeconds: 3600 },
  ];
}

/// Arguments of edge_rate_take_all for [limits].
export function rateArgs(limits: Limit[]): { p_buckets: string[]; p_limits: number[]; p_window_seconds: number[] } {
  return {
    p_buckets: limits.map((l) => l.bucket),
    p_limits: limits.map((l) => l.limit),
    p_window_seconds: limits.map((l) => l.windowSeconds),
  };
}

/// tenantId of the request: a positive integer, null when not sent, undefined when invalid.
export function requestTenant(raw: unknown): number | null | undefined {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = typeof raw === 'string' ? Number(raw) : raw;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/// The token of an `Authorization: Bearer <token>` header, or '' (same as
/// _shared/caller.ts).
export function bearerToken(header: (name: string) => string | null): string {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header('authorization') ?? '');
  return m ? m[1] : '';
}
