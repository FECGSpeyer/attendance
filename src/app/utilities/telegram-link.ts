import { Role } from './constants';

/** Username of the Attendix Telegram bot (same as TelegramService.botUsername in the new app). */
export const TELEGRAM_BOT_USERNAME = 'attendix_bot';

/**
 * Roles that may post a Termin card to a Telegram group. Must match
 * CARD_POST_ROLES in supabase/functions/attendix-bot/card.ts: the bot answers
 * every other role with 404, so the button is hidden for them.
 */
export const TELEGRAM_CARD_ROLES: readonly Role[] = [Role.ADMIN, Role.RESPONSIBLE, Role.VOICE_LEADER_HELPER];

export function canPostTelegramCard(role: Role | number | undefined | null): boolean {
  return role !== undefined && role !== null && TELEGRAM_CARD_ROLES.includes(Number(role) as Role);
}

/**
 * Checks the answer of attendix-bot `link_token` and returns the one-time link
 * `https://t.me/attendix_bot?start=<token>`, or null for anything else (same
 * check as TelegramService.parseLinkUrl in the new app; token format as
 * TOKEN_RE in supabase/functions/attendix-bot/link.ts).
 */
export function parseTelegramLinkUrl(data: unknown): string | null {
  const url = data && typeof data === 'object' ? (data as { url?: unknown }).url : null;
  if (typeof url !== 'string') { return null; }
  let uri: URL;
  try {
    uri = new URL(url);
  } catch {
    return null;
  }
  if (uri.protocol !== 'https:' || uri.hostname !== 't.me' || uri.port !== '') { return null; }
  if (uri.username || uri.password || uri.pathname !== `/${TELEGRAM_BOT_USERNAME}`) { return null; }
  if (uri.hash) { return null; }
  const keys = [...uri.searchParams.keys()];
  if (keys.length !== 1 || keys[0] !== 'start') { return null; }
  const token = uri.searchParams.get('start') ?? '';
  if (!/^l[A-Za-z0-9_-]{43}$/.test(token)) { return null; }
  // Build the link ourselves from the validated token instead of passing on the bot's raw URL.
  return `https://t.me/${TELEGRAM_BOT_USERNAME}?start=${token}`;
}
