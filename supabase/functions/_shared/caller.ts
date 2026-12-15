// Caller checks shared by several Edge Functions. Pure (no imports, no Deno
// globals), so it can be tested with `node --experimental-strip-types --test`
// (caller.test.ts). Each function reads its secrets from Deno.env and passes
// them in; a missing or too short secret never matches.
//
// The gateway (verify_jwt) lets every valid JWT through, and the anon key is
// one: it ships in every app bundle. So a function that must only run for
// cron jobs or for a signed-in user has to check that itself.

/// Header the pg_cron jobs send (value: Function secret CRON_SECRET, vault
/// secret `cron_secret`). See the PR / supabase/sql/cron_secret.sql.
export const CRON_SECRET_HEADER = 'x-cron-secret';

/// Shorter secrets are treated as "not configured".
export const MIN_SECRET_LENGTH = 16;

/// Compares two strings without returning early on the first difference.
export function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export type HeaderGetter = (name: string) => string | null;

/// The token of an `Authorization: Bearer <token>` header, or ''.
export function bearerToken(header: HeaderGetter): string {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header('authorization') ?? '');
  return m ? m[1] : '';
}

/// True when the request carries the service role key as Bearer token
/// (internal calls between functions, the dashboard, scripts).
export function isServiceRole(header: HeaderGetter, serviceRoleKey: string | null | undefined): boolean {
  const key = serviceRoleKey ?? '';
  const token = bearerToken(header);
  return key.length >= MIN_SECRET_LENGTH && token.length > 0 && safeEqual(token, key);
}

export interface CronSecrets {
  /// CRON_SECRET (empty/undefined = not configured, every cron call is refused).
  cronSecret?: string | null;
  /// SUPABASE_SERVICE_ROLE_KEY.
  serviceRoleKey?: string | null;
}

export type CronCheck =
  | { ok: true; via: 'cron-secret' | 'service-role' }
  | { ok: false; status: 401 };

/// Only the cron secret header or the service role key as Bearer token. The
/// anon key or a user JWT is refused.
export function checkCronCaller(header: HeaderGetter, secrets: CronSecrets): CronCheck {
  const cronSecret = secrets.cronSecret ?? '';
  const sent = header(CRON_SECRET_HEADER) ?? '';
  if (cronSecret.length >= MIN_SECRET_LENGTH && sent.length > 0 && safeEqual(sent, cronSecret)) {
    return { ok: true, via: 'cron-secret' };
  }
  if (isServiceRole(header, secrets.serviceRoleKey)) {
    return { ok: true, via: 'service-role' };
  }
  return { ok: false, status: 401 };
}

/// A positive safe integer id (number or numeric string), else null.
export function positiveId(raw: unknown): number | null {
  const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null;
}

/// Same spelling for ids that come as string or number (Telegram chat ids,
/// bigint columns PostgREST returns as strings).
export function sameId(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  const x = String(a).trim();
  const y = String(b).trim();
  return x.length > 0 && x === y;
}
