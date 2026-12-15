// Request checks and the e-mail body of send-ad-hoc-reminder. Pure (no
// imports), tested with `node --experimental-strip-types --test` (guard.test.ts).

/// Roles that may send a reminder for a Termin of their tenant: Admin (1),
/// Verantwortlicher (5) and Stimmführer-Helfer (9), as the apps show it
/// (Flutter canMutateAttendanceDetail, Ionic attendance page without Helfer).
export const SEND_ROLES = [1, 5, 9] as const;
/// Helfer (4) see the reminder only in the action sheet of one person (Ionic),
/// so they may remind exactly one person.
export const SINGLE_PERSON_ROLES = [4] as const;

export const MAX_TITLE = 500;
export const MAX_MESSAGE = 4000;
export const MAX_TARGETS = 5000;

/// True when the request names a list of persons that is empty: nobody is
/// reminded then (the apps send it when no selected person has an account).
export function targetsNobody(req: Pick<ReminderRequest, 'playerAppId' | 'playerAppIds'>): boolean {
  return !req.playerAppId && Array.isArray(req.playerAppIds) && req.playerAppIds.length === 0;
}

export interface ReminderRequest {
  attendanceId: number;
  tenantId: number;
  title: string | null;
  message: string | null;
  playerAppId: string | null;
  playerAppIds: string[] | null;
}

export type Parsed = { ok: true; req: ReminderRequest } | { ok: false; error: string };

function id(raw: unknown): number | null {
  const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null;
}

function text(raw: unknown, max: number): string | null | undefined {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim();
  if (s.length > max) return undefined;
  return s || null;
}

const APP_ID = /^[0-9a-f-]{1,64}$/i;

/// Validates the body the apps send ({ attendanceId, tenantId, title?,
/// message?, playerAppId?, playerAppIds? }).
export function parseRequest(body: unknown): Parsed {
  if (!body || typeof body !== 'object') return { ok: false, error: 'invalid_body' };
  const b = body as Record<string, unknown>;
  const attendanceId = id(b.attendanceId);
  const tenantId = id(b.tenantId);
  if (!attendanceId || !tenantId) return { ok: false, error: 'Missing attendanceId or tenantId' };
  const title = text(b.title, MAX_TITLE);
  const message = text(b.message, MAX_MESSAGE);
  if (title === undefined) return { ok: false, error: 'invalid_title' };
  if (message === undefined) return { ok: false, error: 'invalid_message' };

  let playerAppId: string | null = null;
  if (b.playerAppId !== undefined && b.playerAppId !== null && b.playerAppId !== '') {
    if (typeof b.playerAppId !== 'string' || !APP_ID.test(b.playerAppId)) return { ok: false, error: 'invalid_player' };
    playerAppId = b.playerAppId.toLowerCase();
  }
  let playerAppIds: string[] | null = null;
  if (b.playerAppIds !== undefined && b.playerAppIds !== null) {
    if (!Array.isArray(b.playerAppIds) || b.playerAppIds.length > MAX_TARGETS) return { ok: false, error: 'invalid_players' };
    // Persons without an account (null / '') are left out, as before. A list
    // that ends up empty means nobody (never "everyone").
    const list = b.playerAppIds.filter((x) => x !== null && x !== undefined && x !== '');
    if (!list.every((x) => typeof x === 'string' && APP_ID.test(x))) return { ok: false, error: 'invalid_players' };
    playerAppIds = [...new Set((list as string[]).map((x) => x.toLowerCase()))];
  }
  return { ok: true, req: { attendanceId, tenantId, title, message, playerAppId, playerAppIds } };
}

/// Whether one of the caller's roles in the tenant may send this reminder.
export function maySend(roles: number[], req: Pick<ReminderRequest, 'playerAppId' | 'playerAppIds'>): boolean {
  const r = roles.map(Number);
  if (r.some((x) => (SEND_ROLES as readonly number[]).includes(x))) return true;
  const single = !!req.playerAppId && !req.playerAppIds;
  return single && r.some((x) => (SINGLE_PERSON_ROLES as readonly number[]).includes(x));
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/// The reminder mail: the (escaped) text with line breaks, and the link.
export function reminderEmailHtml(body: string, attendanceId: number, tenantId: number, linkLabel: string): string {
  const href = `https://attendix.de/open-attendance?id=${encodeURIComponent(String(attendanceId))}&tenantId=${encodeURIComponent(String(tenantId))}`;
  return `<p>${escapeHtml(body).replace(/\r?\n/g, '<br>')}</p>` +
    `<p><a href="${escapeHtml(href)}">${escapeHtml(linkLabel)}</a></p>`;
}

/// The Telegram message (parse_mode HTML): every text from the sender or the
/// database escaped, so it cannot add formatting or links.
export function reminderTelegramHtml(title: string, body: string, attendanceId: number, tenantId: number, linkLabel: string): string {
  const href = `https://attendix.de/open-attendance?id=${encodeURIComponent(String(attendanceId))}&tenantId=${encodeURIComponent(String(tenantId))}`;
  return `<b>${escapeHtml(title)}</b>\n\n${escapeHtml(body)}\n\n<a href="${escapeHtml(href)}">${escapeHtml(linkLabel)}</a>`;
}

/// Subject line: one line, no control characters.
export function plainSubject(value: string): string {
  // deno-lint-ignore no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 300);
}
