// quick-processor: tells the leaders of a group (Admins/Verantwortliche) that a
// member signed in or out, changed a note or paused themselves.
//
// The whole request handling lives here, without imports, so it can be tested
// with `node --test` (handler.test.ts). index.ts only wires it to Supabase,
// push, Telegram and the notification feed.
//
// Rules:
// - Only authenticated callers: the user JWT is verified here (Auth server),
//   the service role key only for internal calls (fecg-bridge, self-status).
// - A user must be a member of the group (tenantUsers, not Bewerber or
//   without role) and may only notify about their own row (person.appId) or,
//   as a parent (role Elternteil, parents.appId), about the row of their own
//   child in that group. Unconfirmed (pending) and archived persons, archived
//   Termine and a pause without "Selbst pausieren" are refused.
// - Every row is read with its tenant: the attendance and the person must
//   belong to the same tenant, a paused player is read by id AND tenantId.
// - The notification has to match the stored status and must be fresh (the
//   change was written just before), its texts (name, reason, note, pause
//   reason and end) come from the database, not from the request.
// - One notification per stored change (row, type, changed_at / pause entry)
//   within the cooldown, and a limit per account and hour (quick_processor_take, supabase/sql/quick_processor.sql).
// - Recipients are the Admins/Verantwortliche of exactly that tenant, without
//   archived ones (player.left set and no active player row there).
// - Responses carry error codes only, the log has no names, notes or ids.

export type Lang = string;

export interface I18n {
  t(lang: Lang, key: string, params?: Record<string, unknown>): string;
  formatDate(lang: Lang, value: string | null | undefined): string;
  normalizeLang(value: unknown): Lang;
}

export interface NotificationConfig {
  id: string;
  enabled: boolean | null;
  telegram_chat_id: string | null;
  signins: boolean | null;
  signouts: boolean | null;
  enabled_tenants: number[] | null;
  push_enabled: boolean | null;
  push_and_telegram?: boolean | null;
  language?: string | null;
  /// Switches per group: {"<tenantId>": {"signins": false, …}}; a missing
  /// value follows signins/signouts (same rule as _shared/notification-topics.ts,
  /// inlined because this file has no imports).
  tenant_settings?: unknown;
}

/// The group's own value of [topic], else [general].
export function wantsTopicIn(noti: NotificationConfig, tenantId: number, topic: 'signins' | 'signouts', general: boolean): boolean {
  const settings = noti.tenant_settings;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return general;
  const group = (settings as Record<string, unknown>)[String(Number(tenantId))];
  if (!group || typeof group !== 'object' || Array.isArray(group)) return general;
  const value = (group as Record<string, unknown>)[topic];
  return typeof value === 'boolean' ? value : general;
}

export interface PersonAttendanceRow {
  id: string;
  status: number | null;
  notes: string | null;
  changed_at?: string | null;
  attendance_id: number;
  attendance: {
    id: number;
    tenantId: number;
    date: string;
    type: string | null;
    typeInfo: string | null;
    archived?: boolean | null;
    tenant: { id: number; longName: string | null } | null;
  } | null;
  person: {
    id: number;
    tenantId: number;
    appId: string | null;
    parent_id: number | null;
    firstName: string | null;
    lastName: string | null;
    left?: string | null;
    pending?: boolean | null;
  } | null;
}

export interface PlayerRow {
  id: number;
  tenantId: number;
  appId: string | null;
  firstName: string | null;
  lastName: string | null;
  paused: boolean | null;
  paused_until: string | null;
  left: string | null;
  pending?: boolean | null;
  history?: unknown;
}

export interface ParentRow {
  id: number;
  tenantId: number;
  appId: string | null;
}

export interface TenantUserRow {
  userId: string;
  tenantId: number;
  role: number;
  parent_id?: number | null;
}

export interface MemberPlayerRow {
  appId: string | null;
  tenantId: number;
  left: string | null;
}

/// Database access. Every method that reads tenant data takes the tenant and
/// must filter by it (index.ts: `.eq('tenantId', …)`).
export interface Store {
  /// person_attendances has no tenantId column: the row comes with its
  /// attendance and person, both carry their tenantId.
  personAttendance(id: string): Promise<PersonAttendanceRow | null>;
  player(id: number, tenantId: number): Promise<PlayerRow | null>;
  tenantName(tenantId: number): Promise<string | null>;
  /// The tenantUsers rows of [userId] in [tenantId].
  tenantUsers(userId: string, tenantId: number): Promise<TenantUserRow[]>;
  /// tenantUsers of [tenantId] with role Admin or Verantwortliche.
  leadTenantUsers(tenantId: number): Promise<TenantUserRow[]>;
  /// All player rows of [tenantId] linked to an account (appId set), for the
  /// archive guard. Read without an appId filter so the ids are compared
  /// here (normalizeId), whatever spelling the database holds.
  linkedPlayers(tenantId: number): Promise<MemberPlayerRow[]>;
  notificationConfigs(userIds: string[]): Promise<NotificationConfig[]>;
  attendanceTypeName(attendanceId: number, tenantId: number): Promise<string>;
  membershipCounts(userIds: string[]): Promise<Map<string, number>>;
  /// The parents row [id] of [tenantId].
  parent(id: number, tenantId: number): Promise<ParentRow | null>;
  /// "Selbst pausieren" of the Spieler role in [tenantId]
  /// (tenant_role_permissions.player_self_pause, as both apps read it).
  selfPauseAllowed(tenantId: number): Promise<boolean>;
  /// Takes one send for [key] (row and type): false within the cooldown of
  /// [key] or when [userId] (null = internal caller) used up its hourly limit.
  take(key: string, userId: string | null): Promise<boolean>;
}

export interface PushPayload {
  title: string;
  body: string;
  data: Record<string, string>;
  layout?: { subtitle: string; threadId: string; quiet: boolean };
}

export interface FeedEntry {
  userId: string;
  tenantId: number;
  type: string;
  title: string;
  body: string;
  channels: string[];
  data: Record<string, string>;
}

export interface Deps {
  /// SUPABASE_SERVICE_ROLE_KEY: internal callers send it as Bearer token.
  serviceRoleKey: string;
  /// The user id of a valid user JWT, null otherwise (anon key, expired, …).
  userIdForToken(token: string): Promise<string | null>;
  store: Store;
  sendPush(userId: string, payload: PushPayload): Promise<number>;
  sendTelegram(chatId: string, text: string): Promise<boolean>;
  logNotification(entry: FeedEntry): Promise<void>;
  i18n: I18n;
  /// New push format (test) only for these user ids (PUSH_V2_USERS).
  pushV2Users?: Set<string>;
  /// Today in Europe/Berlin as YYYY-MM-DD.
  today?: () => string;
  /// The current time in ms (Date.now).
  now?: () => number;
  log?: (message: string) => void;
}

/// Role (lib/core/constants/enums.dart).
export const ADMIN_ROLE = 1;
export const RESPONSIBLE_ROLE = 5;
export const PARENT_ROLE = 6;
export const APPLICANT_ROLE = 7;
export const NO_ROLE = 99;
export const LEAD_ROLES = [ADMIN_ROLE, RESPONSIBLE_ROLE];

/// AttendanceStatus (lib/core/constants/enums.dart).
export const STATUS_PRESENT = 1;
export const STATUS_EXCUSED = 2;
export const STATUS_LATE = 3;
export const STATUS_LATE_EXCUSED = 5;
/// A note can be changed on these statuses (not Neutral or Abwesend).
export const NOTE_STATUSES = [STATUS_PRESENT, STATUS_EXCUSED, STATUS_LATE, STATUS_LATE_EXCUSED];

/// PlayerHistoryType.paused.
export const HISTORY_PAUSED = 1;

/// A user call must follow the change it reports: changed_at (or the pause
/// entry) at most this far from now, in both directions (device clocks).
export const FRESH_MS = 15 * 60 * 1000;

export const SIGNIN_TYPES = ['signin', 'lateSignin', 'neutralSignin'];
/// Older app versions (Ionic, Flutter before this fix) send "lateSignIn".
export const TYPE_ALIASES: Record<string, string> = { lateSignIn: 'lateSignin' };
export const SIGNOUT_TYPES = ['signout', 'lateSignout'];
export const ATTENDANCE_TYPES = [...SIGNIN_TYPES, ...SIGNOUT_TYPES, 'noteUpdate'];

/// Longest stored text put into a notification.
export const MAX_TEXT_LENGTH = 500;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: Record<string, unknown>, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });

/// Ids compared in this file: whitespace stripped (as in birthday-sync) and
/// lower case, so a stored id with stray whitespace or in upper case still
/// matches here. Lookups by id in the database (tenantUsers.userId,
/// notifications.id) use this form, too; an id stored differently is not found
/// there, which only leaves that account out (fails closed).
export const normalizeId = (id: unknown): string =>
  typeof id === 'string' ? id.replace(/\s+/g, '').toLowerCase() : '';

/// person_attendances.id, auth user ids and appIds are UUIDs.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (id: string): boolean => UUID.test(id);

/// player.left / dates: null or an empty string mean "not set".
export const isSet = (value: unknown): boolean =>
  value != null && !(typeof value === 'string' && value.trim() === '');

/// Compares two secrets without leaking the position of the first difference.
export function safeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length);
  }
  return diff === 0;
}

export type Caller = { kind: 'service' } | { kind: 'user'; userId: string };

/// The caller of [req]: the service role (internal calls) or the user of a
/// valid JWT. null for no token, the anon key or an invalid token.
export async function identifyCaller(req: Request, deps: Deps): Promise<Caller | null> {
  const header = req.headers.get('authorization') ?? '';
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const token = match[1];
  if (safeEqual(token, deps.serviceRoleKey)) return { kind: 'service' };
  let userId: string | null = null;
  try {
    userId = await deps.userIdForToken(token);
  } catch {
    userId = null;
  }
  return userId ? { kind: 'user', userId } : null;
}

/// Whether the notification [type] matches the stored [status].
export function statusMatchesType(type: string, status: unknown): boolean {
  const s = Number(status);
  if (SIGNIN_TYPES.includes(type)) return s === STATUS_PRESENT;
  if (type === 'signout') return s === STATUS_EXCUSED;
  if (type === 'lateSignout') return s === STATUS_LATE_EXCUSED;
  if (type === 'noteUpdate') return NOTE_STATUSES.includes(s);
  return false;
}

/// [value] (ISO timestamp) lies within [FRESH_MS] of [now].
export function isFresh(value: unknown, now: number): boolean {
  if (typeof value !== 'string' || !value) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && Math.abs(now - time) <= FRESH_MS;
}

/// The caller's membership in the tenant: a tenantUsers row with a role,
/// not Bewerber (7) and not "keine Rolle" (99).
export function isMember(userId: string, tenantId: number, rows: TenantUserRow[]): boolean {
  return rows.some((tu) => {
    const role = Number(tu.role);
    return normalizeId(tu.userId) === normalizeId(userId) &&
      Number(tu.tenantId) === Number(tenantId) &&
      Number.isFinite(role) && role > 0 && role !== APPLICANT_ROLE && role !== NO_ROLE;
  });
}

/// The newest pause entry of a player's history ({date, text, type: 1}).
export function latestPause(history: unknown): { date: string; text: string } | null {
  if (!Array.isArray(history)) return null;
  let best: { date: string; text: string } | null = null;
  let bestTime = -Infinity;
  for (const entry of history) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (Number(e.type) !== HISTORY_PAUSED) continue;
    const date = typeof e.date === 'string' ? e.date : '';
    const parsed = Date.parse(date);
    const time = Number.isFinite(parsed) ? parsed : -Infinity;
    // Entries are appended: on equal (or missing) dates the later one wins.
    if (!best || time >= bestTime) {
      best = { date, text: typeof e.text === 'string' ? e.text : '' };
      bestTime = time;
    }
  }
  return best;
}

/// The pause reason as written by the apps: "<Grund> (bis 31.01.2027)" –
/// the end is shown separately, so the suffix is removed.
export const pauseReasonOf = (text: string): string =>
  text.replace(/\s*\(bis \d{1,2}\.\d{1,2}\.\d{4}\)\s*$/, '').trim().slice(0, MAX_TEXT_LENGTH);

export type AttendanceAccess = 'service' | 'self' | 'parent';

/// Whether [caller] may notify about [row]: the service role, the person
/// themselves (appId, as a member of the tenant) or a parent of exactly this
/// person in its tenant: tenantUsers role Elternteil with that parent_id and
/// the parents row of that id belonging to the caller ([parent]).
/// [callerTenantUsers] = the caller's tenantUsers rows in that tenant.
export function attendanceAccess(
  caller: Caller,
  row: PersonAttendanceRow,
  callerTenantUsers: TenantUserRow[],
  parent: ParentRow | null,
): AttendanceAccess | null {
  if (caller.kind === 'service') return 'service';
  const person = row.person;
  if (!person) return null;
  const tenant = Number(person.tenantId);
  if (!isMember(caller.userId, tenant, callerTenantUsers)) return null;
  if (normalizeId(person.appId) !== '' && normalizeId(person.appId) === normalizeId(caller.userId)) {
    return 'self';
  }
  const parentId = positiveInt(person.parent_id);
  if (parentId == null) return null;
  const isParent = callerTenantUsers.some((tu) =>
    normalizeId(tu.userId) === normalizeId(caller.userId) &&
    Number(tu.tenantId) === tenant &&
    Number(tu.role) === PARENT_ROLE &&
    positiveInt(tu.parent_id) === parentId
  );
  if (!isParent || !parent) return null;
  const ownParentRow = positiveInt(parent.id) === parentId &&
    Number(parent.tenantId) === tenant &&
    normalizeId(parent.appId) !== '' &&
    normalizeId(parent.appId) === normalizeId(caller.userId);
  return ownParentRow ? 'parent' : null;
}

/// The row is complete and its attendance and person belong to one tenant.
export function rowTenant(row: PersonAttendanceRow | null): number | null {
  if (!row?.attendance || !row.person || !row.attendance.tenant) return null;
  const tenant = positiveInt(row.attendance.tenantId);
  if (tenant == null) return null;
  if (positiveInt(row.person.tenantId) !== tenant) return null;
  if (positiveInt(row.attendance.tenant.id) !== tenant) return null;
  // Archived and unconfirmed persons do not sign in or out.
  if (isSet(row.person.left) || row.person.pending === true) return null;
  return tenant;
}

/// The Admins/Verantwortliche of [tenantId] who are not archived there: a
/// user is left out when they have player rows in that tenant and all of them
/// are archived (left set). Leads without a player row stay.
export function activeLeadIds(
  tenantId: number,
  tenantUsers: TenantUserRow[],
  players: MemberPlayerRow[],
): string[] {
  const tenant = Number(tenantId);
  const leads = new Set<string>();
  for (const tu of tenantUsers) {
    if (Number(tu.tenantId) !== tenant) continue;
    if (!LEAD_ROLES.includes(Number(tu.role))) continue;
    const id = normalizeId(tu.userId);
    if (id) leads.add(id);
  }
  const hasActive = new Set<string>();
  const hasArchived = new Set<string>();
  for (const p of players) {
    if (Number(p.tenantId) !== tenant) continue;
    const id = normalizeId(p.appId);
    if (!id) continue;
    if (!isSet(p.left)) hasActive.add(id);
    else hasArchived.add(id);
  }
  return [...leads].filter((id) => hasActive.has(id) || !hasArchived.has(id));
}

export interface Recipient {
  userId: string;
  chatId: string | null;
  pushEnabled: boolean;
  parallelMode: boolean;
  lang: Lang;
}

/// The notification configs of [leadIds] that want a notification of [kind]
/// for [tenantId] (enabled, tenant allowed, signins/signouts switched on).
export function selectRecipients(
  tenantId: number,
  leadIds: string[],
  configs: NotificationConfig[],
  kind: string,
  i18n: I18n,
): Recipient[] {
  const tenant = Number(tenantId);
  const leads = new Set(leadIds.map(normalizeId));
  const isSignin = SIGNIN_TYPES.includes(kind) || kind === 'noteUpdate' || kind === 'playerPaused';
  const isSignout = SIGNOUT_TYPES.includes(kind) || kind === 'noteUpdate';
  const seen = new Set<string>();
  const result: Recipient[] = [];
  for (const noti of configs) {
    const userId = normalizeId(noti.id);
    if (!userId || !leads.has(userId) || seen.has(userId)) continue;
    if (!noti.enabled) continue;
    if (Array.isArray(noti.enabled_tenants) && !noti.enabled_tenants.map(Number).includes(tenant)) continue;
    const signins = wantsTopicIn(noti, tenant, 'signins', !!noti.signins);
    const signouts = wantsTopicIn(noti, tenant, 'signouts', !!noti.signouts);
    if (!((signins && isSignin) || (signouts && isSignout))) continue;
    seen.add(userId);
    const hasPush = !!noti.push_enabled;
    const chatId = noti.telegram_chat_id ? String(noti.telegram_chat_id) : null;
    result.push({
      userId,
      chatId,
      pushEnabled: hasPush,
      parallelMode: !!noti.push_and_telegram && hasPush && !!chatId,
      lang: i18n.normalizeLang(noti.language),
    });
  }
  return result;
}

/** Today in Europe/Berlin as YYYY-MM-DD. */
export function berlinToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
}

/** "Heute" / "Morgen" / "Gestern" / "So 6.12."; days = Termin minus today. */
export function relativeDay(i18n: I18n, lang: Lang, date: string, today: string): { label: string; days: number } {
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return { label: i18n.formatDate(lang, date), days: 99 };
  const day = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const t0 = today.split('-').map(Number);
  const days = Math.round((day - Date.UTC(t0[0], t0[1] - 1, t0[2])) / 86400000);
  if (days === 0) return { label: i18n.t(lang, 'qp2.today'), days };
  if (days === 1) return { label: i18n.t(lang, 'qp2.tomorrow'), days };
  if (days === -1) return { label: i18n.t(lang, 'qp2.yesterday'), days };
  const weekday = new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', { weekday: 'short', timeZone: 'UTC' })
    .format(new Date(day)).replace('.', '');
  return { label: `${weekday} ${+m[3]}.${+m[2]}.`, days };
}

/// Sends to every recipient (push and/or Telegram) and writes the feed entry.
async function deliver(
  deps: Deps,
  recipients: Recipient[],
  build: (r: Recipient) => { push: PushPayload; telegram: string; feedTitle: string; feedBody: string },
  feed: { tenantId: number; type: string; data: Record<string, string> },
): Promise<number> {
  let delivered = 0;
  for (const r of recipients) {
    let pushSent = 0;
    let telegramSent = false;
    const texts = build(r);
    if (r.pushEnabled) {
      try {
        pushSent = await deps.sendPush(r.userId, texts.push);
      } catch {
        pushSent = 0;
      }
    }
    if (r.chatId && (r.parallelMode || pushSent === 0)) {
      try {
        telegramSent = await deps.sendTelegram(r.chatId, texts.telegram);
      } catch {
        telegramSent = false;
      }
    }
    if (pushSent > 0 || telegramSent) {
      delivered++;
      const channels: string[] = [];
      if (pushSent > 0) channels.push('push');
      if (telegramSent) channels.push('telegram');
      try {
        await deps.logNotification({
          userId: r.userId,
          tenantId: feed.tenantId,
          type: feed.type,
          title: texts.feedTitle,
          body: texts.feedBody,
          channels,
          data: feed.data,
        });
      } catch {
        // The feed entry is best effort: the other recipients still get theirs.
      }
    }
  }
  return delivered;
}

async function recipientsFor(deps: Deps, tenantId: number, kind: string): Promise<Recipient[]> {
  // Only Admins/Verantwortliche of this tenant with a UUID as id: anything
  // else never reaches a lookup.
  const leads = (await deps.store.leadTenantUsers(tenantId)).filter((tu) =>
    Number(tu.tenantId) === tenantId && LEAD_ROLES.includes(Number(tu.role)) && isUuid(normalizeId(tu.userId))
  );
  if (!leads.length) return [];
  const players = await deps.store.linkedPlayers(tenantId);
  const active = activeLeadIds(tenantId, leads, players);
  if (!active.length) return [];
  const configs = await deps.store.notificationConfigs(active);
  return selectRecipients(tenantId, active, configs, kind, deps.i18n);
}

const positiveInt = (value: unknown): number | null => {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null;
};

const attIdOf = (value: unknown): string | null =>
  typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null;

/// Telegram (parse_mode markdown): stored texts must not add links or break
/// the formatting, so its special characters are escaped (legacy Markdown
/// knows `\` before _ * ` [ outside of an entity).
export const escapeMarkdown = (text: string): string => text.replace(/([_*`[])/g, '\\$1');

/// The first Telegram line: the group name in bold. Inside it nothing can be
/// escaped (a `*` would end it); without a name there is no such line.
export const titleLine = (text: string | null | undefined): string => {
  const name = String(text ?? '').replace(/\*/g, '').trim();
  return name ? `*${name}*\n` : '';
};

const plain = (text: string): string => text;

const fullName = (p: { firstName: string | null; lastName: string | null }): string =>
  `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim();

async function handlePause(
  deps: Deps,
  caller: Caller,
  body: Record<string, unknown>,
): Promise<Response> {
  const log = deps.log ?? (() => {});
  const playerId = positiveInt(body.playerId);
  const tenantId = positiveInt(body.tenantId);
  if (!playerId || !tenantId) return json({ error: 'missing_parameters' }, 400);

  const player = await deps.store.player(playerId, tenantId);
  // Unknown, of another tenant, unconfirmed or not the caller's own row: the
  // same answer.
  if (!player || positiveInt(player.tenantId) !== tenantId || player.pending === true) {
    return json({ error: 'forbidden' }, 403);
  }
  if (caller.kind === 'user') {
    if (normalizeId(player.appId) === '' || normalizeId(player.appId) !== normalizeId(caller.userId)) {
      return json({ error: 'forbidden' }, 403);
    }
    if (!isMember(caller.userId, tenantId, await deps.store.tenantUsers(caller.userId, tenantId))) {
      return json({ error: 'forbidden' }, 403);
    }
  }
  if (player.paused !== true || isSet(player.left)) return json({ error: 'not_paused' }, 409);
  if (caller.kind === 'user' && !(await deps.store.selfPauseAllowed(tenantId))) {
    return json({ error: 'forbidden' }, 403);
  }
  const pause = latestPause(player.history);
  if (caller.kind === 'user' && !isFresh(pause?.date, (deps.now ?? Date.now)())) {
    return json({ error: 'stale' }, 409);
  }

  const tenantName = await deps.store.tenantName(tenantId);
  if (tenantName == null) return json({ error: 'forbidden' }, 403);

  if (!(await deps.store.take(`pause:${tenantId}:${playerId}:${pause?.date ?? ''}`, caller.kind === 'user' ? normalizeId(caller.userId) : null))) {
    return json({ error: 'rate_limited' }, 429);
  }

  const recipients = await recipientsFor(deps, tenantId, 'playerPaused');
  if (!recipients.length) {
    log('[quick-processor] playerPaused no recipients');
    return json({ message: 'No recipients' });
  }

  const { t, formatDate } = deps.i18n;
  const name = fullName(player);
  // The stored reason, not the one of the request.
  const reason = pause ? pauseReasonOf(pause.text) : '';
  const pauseUntil = player.paused_until;
  const data = { type: 'pause', tenantId: String(tenantId) };
  const pauseTexts = (lang: Lang, e: (s: string) => string) => {
    const until = pauseUntil ? t(lang, 'qp.untilSuffix', { date: e(formatDate(lang, pauseUntil)) }) : '';
    const paused = t(lang, 'qp.paused', { name: e(name), until });
    return {
      pushBody: `${paused}${reason ? t(lang, 'qp.reasonInline', { reason: e(reason) }) : ''}`,
      messageText: `${titleLine(tenantName)}${paused}${reason ? t(lang, 'qp.reasonLine', { reason: e(reason) }) : ''}`,
    };
  };
  const sent = await deliver(deps, recipients, (r) => {
    const { pushBody } = pauseTexts(r.lang, plain);
    return {
      push: { title: tenantName, body: pushBody, data },
      telegram: pauseTexts(r.lang, escapeMarkdown).messageText,
      feedTitle: tenantName,
      feedBody: pushBody,
    };
  }, { tenantId, type: 'pause', data });

  log(`[quick-processor] playerPaused recipients=${recipients.length} delivered=${sent}`);
  return json({ message: 'Pause notifications sent' });
}

async function handleAttendance(
  deps: Deps,
  caller: Caller,
  body: Record<string, unknown>,
): Promise<Response> {
  const log = deps.log ?? (() => {});
  const attId = attIdOf(body.attId);
  const rawType = typeof body.type === 'string' ? body.type : '';
  const type = Object.hasOwn(TYPE_ALIASES, rawType) ? TYPE_ALIASES[rawType] : rawType;
  if (!attId || !type) return json({ error: 'missing_parameters' }, 400);
  if (!ATTENDANCE_TYPES.includes(type)) return json({ error: 'invalid_type' }, 400);

  const row = await deps.store.personAttendance(attId);
  const tenantId = rowTenant(row);
  if (!row || tenantId == null) return json({ error: 'forbidden' }, 403);

  let callerTenantUsers: TenantUserRow[] = [];
  let parent: ParentRow | null = null;
  if (caller.kind === 'user') {
    callerTenantUsers = await deps.store.tenantUsers(caller.userId, tenantId);
    const parentId = positiveInt(row.person!.parent_id);
    if (normalizeId(row.person!.appId) !== normalizeId(caller.userId) && parentId != null) {
      parent = await deps.store.parent(parentId, tenantId);
    }
  }
  const access = attendanceAccess(caller, row, callerTenantUsers, parent);
  if (!access) return json({ error: 'forbidden' }, 403);
  if (row.attendance!.archived === true) return json({ error: 'archived' }, 409);
  if (!statusMatchesType(type, row.status)) return json({ error: 'status_mismatch' }, 409);
  if (type === 'noteUpdate' && !(row.notes ?? '').trim()) return json({ error: 'status_mismatch' }, 409);
  if (caller.kind === 'user' && !isFresh(row.changed_at, (deps.now ?? Date.now)())) {
    return json({ error: 'stale' }, 409);
  }
  // One send per stored change (row, type and changed_at), taken before
  // sending: a repeat of the same change is dropped, even when nobody
  // received it; a new change (new changed_at) is announced again.
  if (!(await deps.store.take(`att:${row.id}:${type}:${row.changed_at ?? ''}`, caller.kind === 'user' ? normalizeId(caller.userId) : null))) {
    return json({ error: 'rate_limited' }, 429);
  }

  const recipients = await recipientsFor(deps, tenantId, type);
  if (!recipients.length) {
    log(`[quick-processor] ${type} no recipients`);
    return json({ message: 'No recipients' });
  }

  const { t, formatDate } = deps.i18n;
  const att = row.attendance!;
  const tenantTitle = att.tenant?.longName ?? '';
  // The stored note is the reason of a sign-out and the note of a sign-in.
  const stored = (row.notes ?? '').trim().slice(0, MAX_TEXT_LENGTH);
  const storedReason = SIGNOUT_TYPES.includes(type) || type === 'noteUpdate' ? stored : '';
  const storedNotes = SIGNIN_TYPES.includes(type) && type !== 'neutralSignin' ? stored : '';
  // The parent hint only for a parent (or an internal caller that says so).
  const isParents = body.isParents === true && (access === 'parent' || access === 'service');
  const attendanceId = String(row.attendance_id);
  const data = { type: 'attendance', attendanceId, tenantId: String(tenantId) };

  /// [e] escapes the stored texts (identity for push, Markdown for Telegram).
  const buildTexts = (lang: Lang, e: (s: string) => string) => {
    const name = e(fullName(row.person!));
    const reason = e(storedReason);
    const notes = e(storedNotes);
    const typeText = att.typeInfo ? ' ' + e(att.typeInfo) : att.type === 'vortrag' ? t(lang, 'qp.lecture') : '';
    const date = e(formatDate(lang, `${att.date}`)) + typeText;
    // The Telegram text starts with the group name in bold.
    const title = titleLine(tenantTitle);
    const suffix = isParents ? t(lang, 'qp.byParent') : '';
    const link = `\n\n[${t(lang, 'qp.openAttendance')}](https://attendix.de/open-attendance?id=${encodeURIComponent(attendanceId)}&tenantId=${tenantId})`;
    const noteLine = notes ? t(lang, 'qp.noteLine', { notes }) : '';
    const noteInline = notes ? t(lang, 'qp.noteInline', { notes }) : '';
    let main: string;
    let line = '';
    let inline = '';
    switch (type) {
      case 'neutralSignin':
        main = t(lang, 'qp.signin', { name, date });
        break;
      case 'signin':
        main = t(lang, 'qp.signin', { name, date });
        line = noteLine;
        inline = noteInline;
        break;
      case 'lateSignout':
        main = t(lang, 'qp.late', { name, date });
        line = t(lang, 'qp.reasonLine', { reason });
        inline = t(lang, 'qp.reasonInline', { reason });
        break;
      case 'lateSignin':
        main = t(lang, 'qp.onTime', { name, date });
        line = noteLine;
        inline = noteInline;
        break;
      case 'noteUpdate':
        main = t(lang, 'qp.noteUpdate', { name, date, reason });
        return { messageText: `${title}${main}${link}`, pushBody: main };
      default:
        main = t(lang, 'qp.signout', { name, date });
        line = t(lang, 'qp.reasonLine', { reason });
        inline = t(lang, 'qp.reasonInline', { reason });
    }
    return {
      messageText: `${title}${main}${line}${suffix}${link}`,
      pushBody: `${main}${inline}${suffix}`,
    };
  };

  // New push format (test): event name and group count, only when needed.
  const v2Set = deps.pushV2Users ?? new Set<string>();
  const v2Users = recipients.filter((r) => r.pushEnabled && v2Set.has(r.userId)).map((r) => r.userId);
  let v2TypeName = '';
  let v2Counts = new Map<string, number>();
  if (v2Users.length) {
    try {
      v2TypeName = await deps.store.attendanceTypeName(row.attendance_id, tenantId);
      v2Counts = await deps.store.membershipCounts(v2Users);
    } catch {
      log('[quick-processor] v2 lookup failed');
    }
  }
  const today = (deps.today ?? berlinToday)();
  const buildV2 = (lang: Lang, userId: string) => {
    const key = type === 'lateSignout' ? 'qp2.late'
      : type === 'lateSignin' ? 'qp2.onTime'
      : type === 'signin' || type === 'neutralSignin' ? 'qp2.signin'
      : type === 'noteUpdate' ? 'qp2.noteUpdate'
      : 'qp2.signout';
    const title = t(lang, key, { name: fullName(row.person!) });
    const { label, days } = relativeDay(deps.i18n, lang, `${att.date}`, today);
    const event = att.typeInfo || v2TypeName || (att.type === 'vortrag' ? t(lang, 'qp2.lecture') : '');
    const multiGroup = (v2Counts.get(userId) ?? 0) > 1;
    const subtitle = [label, event, multiGroup ? tenantTitle : ''].filter(Boolean).join(' · ');
    const detail = type === 'noteUpdate' ? storedReason
      : type === 'signin' || type === 'lateSignin' ? storedNotes
      : type === 'neutralSignin' ? ''
      : storedReason;
    const text = [detail, isParents && type !== 'noteUpdate' ? t(lang, 'qp2.byParent') : '']
      .filter(Boolean).join(' · ');
    return { title, subtitle, body: text, quiet: days > 1 || days < 0 };
  };

  const sent = await deliver(deps, recipients, (r) => {
    const { pushBody } = buildTexts(r.lang, plain);
    const { messageText } = buildTexts(r.lang, escapeMarkdown);
    let push: PushPayload = { title: tenantTitle, body: pushBody, data };
    if (r.pushEnabled && v2Set.has(r.userId)) {
      try {
        const v2 = buildV2(r.lang, r.userId);
        push = {
          title: v2.title,
          body: v2.body,
          data,
          layout: { subtitle: v2.subtitle, threadId: `att-${attendanceId}`, quiet: v2.quiet },
        };
      } catch {
        log('[quick-processor] v2 text failed, sending the old one');
      }
    }
    return { push, telegram: messageText, feedTitle: tenantTitle, feedBody: pushBody };
  }, { tenantId, type: 'attendance', data });

  log(`[quick-processor] ${type} access=${access} recipients=${recipients.length} delivered=${sent}`);
  return json({ message: 'Notifications sent successfully', attId });
}

export async function handleRequest(req: Request, deps: Deps): Promise<Response> {
  const log = deps.log ?? (() => {});
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const caller = await identifyCaller(req, deps);
  if (!caller) return json({ error: 'unauthorized' }, 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'invalid_body' }, 400);
  const input = body as Record<string, unknown>;

  try {
    if (input.type === 'playerPaused') return await handlePause(deps, caller, input);
    return await handleAttendance(deps, caller, input);
  } catch (error) {
    // No raw database or runtime details, neither in the answer nor the log.
    const code = (error as { code?: unknown })?.code;
    log(`[quick-processor] failed${typeof code === 'string' && /^[A-Za-z0-9_]{1,16}$/.test(code) ? ` code=${code}` : ''}`);
    return json({ error: 'internal_error' }, 500);
  }
}
