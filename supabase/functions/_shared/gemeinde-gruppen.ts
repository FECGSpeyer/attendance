// supabase/functions/_shared/gemeinde-gruppen.ts
// Pure rules for the group management of the Gemeinde App (2026-12-18): the Gemeinde App
// manages Attendix instances through fecg-bridge without the Attendix app. Same role rules
// as the Attendix app (Role in src/app/utilities/constants.ts, tenant_role_permissions).
// No Deno or Supabase imports, so `node --experimental-strip-types --test` can run the tests.

// deno-lint-ignore-file no-explicit-any

export const ROLE_ADMIN = 1;
export const ROLE_PLAYER = 2;
export const ROLE_VIEWER = 3;
export const ROLE_HELPER = 4;
export const ROLE_RESPONSIBLE = 5;
export const ROLE_PARENT = 6;
export const ROLE_APPLICANT = 7;
export const ROLE_VOICE_LEADER = 8;
export const ROLE_VOICE_LEADER_HELPER = 9;

/** Roles the Gemeinde App hands out (Matthias, 18.12.2026). Admin stays developer@attendix.de. */
export const GEMEINDE_ROLES: Record<string, number> = {
  responsible: ROLE_RESPONSIBLE,
  helper: ROLE_HELPER,
  member: ROLE_PLAYER,
};

export function gemeindeRoleName(role: number | null | undefined): string | null {
  switch (role) {
    case ROLE_ADMIN: return 'admin';
    case ROLE_RESPONSIBLE: return 'responsible';
    case ROLE_HELPER:
    case ROLE_VOICE_LEADER:
    case ROLE_VOICE_LEADER_HELPER: return 'helper';
    case ROLE_PLAYER: return 'member';
    case ROLE_VIEWER: return 'viewer';
    case ROLE_PARENT: return 'parent';
    default: return null;
  }
}

/** Same values as AttendanceStatus. */
export const STATUS = { neutral: 0, present: 1, excused: 2, late: 3, absent: 4, lateExcused: 5 } as const;
export const STATUS_VALUES = [0, 1, 2, 3, 4, 5];

export interface RolePermission {
  attendance_create?: boolean | null;
  attendance_all_groups?: boolean | null;
}

/**
 * manage  = persons, sub-groups, roles, instance settings
 * events  = create, change and delete Termine
 * record  = set the attendance of others
 * view    = see the instance
 */
export type Ability = 'manage' | 'events' | 'record' | 'view';

const LEADERS = [ROLE_ADMIN, ROLE_RESPONSIBLE];
const RECORDERS = [ROLE_HELPER, ROLE_VOICE_LEADER, ROLE_VOICE_LEADER_HELPER];

export function can(role: number | null | undefined, ability: Ability, perm?: RolePermission | null): boolean {
  if (role == null) { return false; }
  if (LEADERS.includes(role)) { return true; }
  switch (ability) {
    case 'manage': return false;
    // Like att-list.page.ts: `perm?.attendance_create !== false`.
    case 'events': return RECORDERS.includes(role) && perm?.attendance_create !== false;
    case 'record': return RECORDERS.includes(role);
    case 'view': return role !== ROLE_APPLICANT;
  }
}

/**
 * Groups whose persons the actor may record, or null for all. Like attendance.page.ts: a helper
 * (or voice leader) without "Alle Gruppen pflegen" only records the groups they are in themself.
 */
export function recordGroups(role: number | null | undefined, perm: RolePermission | null | undefined, ownGroups: number[]): number[] | null {
  if (role == null || LEADERS.includes(role)) { return null; }
  if (role === ROLE_VOICE_LEADER || role === ROLE_VOICE_LEADER_HELPER) { return ownGroups; }
  return perm && perm.attendance_all_groups === false ? ownGroups : null;
}

export function cleanText(raw: unknown, max: number): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function multilineText(raw: unknown, max: number): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : '';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanEmail(raw: unknown): string | null {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return email.length <= 200 && EMAIL_RE.test(email) ? email : null;
}

/**
 * Technical address for a silent account of somebody who only has a phone number in the
 * Gemeinde App. It anchors the account and the role; no mail is ever sent there.
 */
export function technicalEmail(appUserId: string): string | null {
  return /^[0-9a-f-]{36}$/i.test(appUserId) ? `gemeinde-${appUserId.toLowerCase()}@konto.attendix.de` : null;
}

export function isTechnicalEmail(email: string | null | undefined): boolean {
  return !!email && /@konto\.attendix\.de$/i.test(email);
}

export function validDate(raw: unknown): string | null {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) { return null; }
  const d = new Date(`${raw}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === raw ? raw : null;
}

export function validTime(raw: unknown): string | null {
  if (typeof raw !== 'string') { return null; }
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  return m ? `${m[1]}:${m[2]}` : null;
}

export function positiveInt(raw: unknown): number | null {
  const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Offset of Europe/Berlin to UTC in minutes on that day (60 or 120). */
function berlinOffsetMinutes(date: string): number {
  const probe = new Date(`${date}T12:00:00Z`);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(probe);
  const hour = Number(parts.find(p => p.type === 'hour')?.value ?? '13');
  return (hour - 12) * 60;
}

/**
 * The Attendix app stores a Termin's date at 12:00 local time (createAttendanceForType); the
 * bridge does the same for Europe/Berlin so both apps read the same day.
 */
export function berlinNoonIso(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() - berlinOffsetMinutes(date));
  return d.toISOString();
}

export interface TypeLike {
  id: string;
  default_status: number;
  relevant_groups?: number[] | null;
  additional_fields_filter?: { key?: string; option?: unknown } | null;
  available_statuses?: number[] | null;
  all_day?: boolean | null;
  duration_days?: number | null;
  start_time?: string | null;
  end_time?: string | null;
}

export interface PersonLike {
  id: number;
  instrument: number | null;
  paused?: boolean | null;
  left?: string | null;
  pending?: boolean | null;
  additional_fields?: Record<string, unknown> | null;
}

/** Like personsForAttendanceType in src/app/utilities/attendance-create.ts. */
export function personsForType<T extends PersonLike>(persons: T[], type: TypeLike, extraFields: any[] = []): T[] {
  let list = persons.filter(p => !p.left && !p.pending && !p.paused);
  if (type.relevant_groups?.length) {
    list = list.filter(p => p.instrument != null && type.relevant_groups!.includes(p.instrument));
  }
  const filter = type.additional_fields_filter;
  const field = filter?.key ? extraFields.find(f => f?.id === filter.key) : undefined;
  if (field && filter?.option != null) {
    list = list.filter(p => (p.additional_fields?.[filter.key!] ?? field.defaultValue) === filter.option);
  }
  return list;
}

export interface AbsenceLike { person_id: number; from_date: string; until_date: string; reason?: string | null }

/** Initial status of a person in a new Termin: type default, planned absence excuses. */
export function initialStatus(type: TypeLike, personId: number, date: string, absences: AbsenceLike[]): { status: number; notes: string } {
  const canExcuse = type.available_statuses?.includes(STATUS.excused) ?? true;
  const absence = canExcuse
    ? absences.find(a => a.person_id === personId && a.from_date.slice(0, 10) <= date && a.until_date.slice(0, 10) >= date)
    : undefined;
  return absence ? { status: STATUS.excused, notes: absence.reason ?? '' } : { status: type.default_status, notes: '' };
}

export interface StatusChange { personId: number; status: number; notes?: string; expected?: number | null }

export interface CurrentStatus { status: number; notes: string | null }

export interface PlannedChanges {
  updates: { personId: number; status: number; notes: string }[];
  inserts: { personId: number; status: number; notes: string }[];
  conflicts: { personId: number; current: number; wanted: number }[];
  denied: number[];
}

/**
 * Checks a batch of attendance changes against the current rows.
 * - `expected` given and different from the current status → conflict (somebody changed it meanwhile)
 * - person not allowed for the actor (groups) → denied
 * - person without a row in this Termin → insert (a person added later), like the app's "hinzufügen"
 */
export function planAttendance(
  changes: StatusChange[],
  current: Map<number, CurrentStatus>,
  allowedPersons: Set<number>,
): PlannedChanges {
  const out: PlannedChanges = { updates: [], inserts: [], conflicts: [], denied: [] };
  for (const c of changes) {
    if (!allowedPersons.has(c.personId)) { out.denied.push(c.personId); continue; }
    const row = current.get(c.personId);
    const notes = c.notes ?? row?.notes ?? '';
    if (!row) { out.inserts.push({ personId: c.personId, status: c.status, notes }); continue; }
    if (c.expected != null && c.expected !== row.status) {
      out.conflicts.push({ personId: c.personId, current: row.status, wanted: c.status });
      continue;
    }
    if (row.status !== c.status || (row.notes ?? '') !== notes) {
      out.updates.push({ personId: c.personId, status: c.status, notes });
    }
  }
  return out;
}

/** Parses `changes` of attendance_set; null when anything is malformed. */
export function parseChanges(raw: unknown): StatusChange[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > 500) { return null; }
  const seen = new Set<number>();
  const out: StatusChange[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') { return null; }
    const personId = positiveInt((item as any).personId);
    const status = (item as any).status;
    if (!personId || !STATUS_VALUES.includes(status) || seen.has(personId)) { return null; }
    const expected = (item as any).expected;
    if (expected != null && !STATUS_VALUES.includes(expected)) { return null; }
    seen.add(personId);
    out.push({
      personId,
      status,
      notes: (item as any).notes === undefined ? undefined : multilineText((item as any).notes, 300),
      expected: expected ?? null,
    });
  }
  return out;
}

/** Name of the acting person for histories ("über die Gemeinde App"). */
export function actorLabel(name: unknown): string {
  const n = cleanText(name, 120);
  return n ? `${n} (Gemeinde App)` : 'Gemeinde App';
}

/** Default Termin types of a Gemeinde App instance (type "general"). */
/** relevant_groups stays empty: every sub-group, also ones added later, is invited. */
export function defaultTypes(tenantId: number): any[] {
  const base = {
    tenant_id: tenantId,
    include_in_average: true,
    available_statuses: [STATUS.present, STATUS.excused, STATUS.late, STATUS.absent, STATUS.neutral],
    hide_name: false,
    highlight: false,
    visible: true,
    manage_songs: false,
    relevant_groups: [],
    reminders: [],
  };
  return [
    { ...base, name: 'Gruppenstunde', planning_title: 'Gruppenstunde', color: 'primary', default_status: STATUS.neutral, hide_name: true },
    { ...base, name: 'Sonderstunde', planning_title: 'Sonderstunde', color: 'secondary', default_status: STATUS.neutral },
    { ...base, name: 'Putzen', planning_title: 'Putzen', color: 'tertiary', default_status: STATUS.neutral, include_in_average: false },
  ];
}
