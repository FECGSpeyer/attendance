// Pure checks and texts of new-registration-notifier (no imports), tested
// with `node --experimental-strip-types --test` (guard.test.ts).

/// A webhook call arrives seconds after the insert; older rows are refused.
export const REGISTRATION_WINDOW_MINUTES = 15;
/// Clock difference between database and functions container that is still
/// accepted for a created_at "in the future".
export const CLOCK_SKEW_MS = 60_000;
/// Marker so one registration is announced once (edge_rate_take bucket).
export const NOTICE_MARKER_SECONDS = 24 * 3600;

export interface StoredPerson {
  self_register: boolean | null;
  left: string | null;
  created_at: string | null;
}

/// Whether the stored person is a fresh self-registration that may be
/// announced: self-registered, not archived, created_at within the window
/// and not in the future.
export function isFreshRegistration<T extends StoredPerson>(person: T | null, now: number): person is T {
  if (!person || !person.self_register || person.left) return false;
  const createdAt = Date.parse(String(person.created_at ?? ''));
  if (!Number.isFinite(createdAt)) return false;
  if (createdAt - now > CLOCK_SKEW_MS) return false;
  return now - createdAt <= REGISTRATION_WINDOW_MINUTES * 60_000;
}

/// edge_rate_take bucket of the "already announced" marker of one person.
export function noticeBucket(tenantId: number, playerId: number): string {
  return `registration-notice:${tenantId}:${playerId}`;
}

export function escapeTelegramHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/// The Telegram message (parse_mode HTML). Name, phone and group come from
/// the registration form, so every line is escaped.
export function registrationTelegramHtml(tenantName: string, heading: string, lines: (string | null | undefined)[]): string {
  const details = lines.filter((l) => l && String(l).trim().length).map(escapeTelegramHtml).join('\n');
  return `<b>${escapeTelegramHtml(tenantName)}</b>\n${escapeTelegramHtml(heading)}\n${details}`;
}
