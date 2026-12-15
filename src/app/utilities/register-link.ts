import { Tenant } from './interfaces';

/**
 * Registration link (`tenants.register_id`) and the columns of `tenants`.
 *
 * The database protects the registration link in stages:
 * - `public.tenant_register_id(p_tenant_id)` hands the link only to admins
 *   and Verantwortliche of the group (missing until the function is installed:
 *   then the column is read directly, as before).
 * - The registration policies on `player` and `tenantUsers` accept a sign-up
 *   by link only with the link in the request header `x-register-id`.
 * - Accounts may no longer read `tenants.register_id` itself; a
 *   `select('*')` on `tenants` (also embedded as `tenantId(*)`) would then
 *   fail as a whole, so every read uses {@link TENANT_COLUMNS}.
 *
 * Everything here works before and after these steps.
 */

/** Fields of `Tenant` that are not columns read from `tenants`. */
export type NonColumnTenantField = 'register_id' | 'role' | 'perc' | 'percColor' | 'favorite';

/**
 * The columns of `tenants` the app reads for a `Tenant`, instead of `*`
 * (same list as the native app, plus the fields only this app uses).
 *
 * `register_id` is left out on purpose (read it with
 * `TenantService.getRegisterId`). Only columns that exist in production: one
 * unknown column makes PostgREST reject the whole query (42703). Add a column
 * here together with the field in `Tenant` (interfaces.ts) once it exists;
 * the type keeps the list to fields of `Tenant`.
 */
export const TENANT_COLUMN_LIST: ReadonlyArray<Exclude<keyof Tenant, NonColumnTenantField>> = [
  'id', 'created_at', 'shortName', 'longName', 'maintainTeachers', 'showHolidays', 'type',
  'withExcuses', 'practiceStart', 'practiceEnd', 'seasonStart', 'parents', 'betaProgram',
  'showMembersList', 'region', 'song_sharing_id', 'song_source_tenant_id', 'additional_fields',
  'auto_approve_registrations', 'registration_fields', 'critical_rules', 'timezone',
  'song_additional_fields', 'files_enabled', 'files_shared', 'files_max_bytes',
  'show_all_attendances', 'show_all_attendances_info_text', 'absence_reasons', 'late_reasons',
  'duty_view', 'shift_excused_as_present', 'logo_url', 'branding_text', 'plan_block_templates',
  'default_language',
];

/**
 * {@link TENANT_COLUMN_LIST} for `select(...)`. Typed as `string` so the typed
 * client does not try to parse it (callers pass the row type).
 */
export const TENANT_COLUMNS: string = TENANT_COLUMN_LIST.join(', ');

/** Embeds the tenant of a foreign key with {@link TENANT_COLUMNS}, e.g. `tenant:tenant_id(…)`. */
export function tenantEmbed(relation: string): string {
  return `${relation}(${TENANT_COLUMNS})`;
}

/** Columns the registration page needs (same as `public.public_register_tenant`). */
export const REGISTER_TENANT_COLUMNS =
  'id, shortName, longName, type, additional_fields, registration_fields, auto_approve_registrations';

/** Request header that proves the registration link of a sign-up. */
export const REGISTER_LINK_HEADER = 'x-register-id';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether `registerId` has the uuid format of `tenants.register_id`. */
export function isRegisterIdFormat(registerId: string | null | undefined): boolean {
  return typeof registerId === 'string' && UUID_PATTERN.test(registerId.trim());
}

/** The trimmed link id, or null when empty. */
export function normalizeRegisterId(registerId: unknown): string | null {
  if (typeof registerId !== 'string') {
    return null;
  }
  const id = registerId.trim();
  return id ? id : null;
}

interface HeaderBuilder {
  setHeader(name: string, value: string): unknown;
}

/**
 * Sends the registration link with this request ({@link REGISTER_LINK_HEADER});
 * unchanged without one (normal requests of signed-in members).
 */
export function withRegisterLink<Q extends HeaderBuilder>(query: Q, registerId?: string | null): Q {
  const id = normalizeRegisterId(registerId);
  if (!id) {
    return query;
  }
  query.setHeader(REGISTER_LINK_HEADER, id);
  return query;
}

/**
 * Whether a PostgREST error says the database function does not exist (yet):
 * PGRST202 (not in the schema cache) or 42883 (undefined function).
 */
export function isMissingFunctionError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return code === 'PGRST202' || code === '42883';
}
