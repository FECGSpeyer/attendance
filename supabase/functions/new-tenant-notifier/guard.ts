// Pure checks and texts of new-tenant-notifier (no imports), tested with
// `node --experimental-strip-types --test` (guard.test.ts).

/// The trigger call arrives seconds after the insert; older tenants are refused.
export const TENANT_WINDOW_MINUTES = 15;
/// Clock difference between database and functions container that is still
/// accepted for a created_at "in the future".
export const CLOCK_SKEW_MS = 60_000;
/// Marker so one tenant is announced once (edge_rate_take bucket).
export const NOTICE_MARKER_SECONDS = 24 * 3600;

/// Auth user of developer@attendix.de. Both apps add it as ADMIN to every new
/// tenant (Ionic instance.service createInstance, Flutter tenant_defaults.dart).
export const DEVELOPER_USER_ID = '665fe2b4-d53f-4f17-a66b-46c0949af99a';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StoredTenant {
  created_at: string | null;
}

/// Whether the stored tenant was created in the last TENANT_WINDOW_MINUTES
/// (and not in the future).
export function isFreshTenant<T extends StoredTenant>(tenant: T | null, now: number): tenant is T {
  if (!tenant) return false;
  const createdAt = Date.parse(String(tenant.created_at ?? ''));
  if (!Number.isFinite(createdAt)) return false;
  if (createdAt - now > CLOCK_SKEW_MS) return false;
  return now - createdAt <= TENANT_WINDOW_MINUTES * 60_000;
}

/// The creator's auth user id from the payload, or null (created by SQL or
/// the service role, or not a uuid).
export function creatorId(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value.trim()) ? value.trim().toLowerCase() : null;
}

/// edge_rate_take bucket of the "already announced" marker of one tenant.
export function noticeBucket(tenantId: number): string {
  return `tenant-notice:${tenantId}`;
}

export interface CreatorPerson {
  firstName: string | null;
  lastName: string | null;
}

/// First non-empty "First Last" of the creator's person rows (newest first),
/// or '' when the account has no person with a name yet.
export function creatorName(persons: CreatorPerson[] | null | undefined): string {
  for (const p of persons ?? []) {
    const name = `${p.firstName ?? ''} ${p.lastName ?? ''}`.replace(/\s+/g, ' ').trim();
    if (name) return name;
  }
  return '';
}
