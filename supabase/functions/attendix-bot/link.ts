// Linking a Telegram chat to an Attendix account (attendix-bot).
//
// The app asks the bot for a link (POST { action: 'link_token' } with the
// user's JWT). The bot creates a random one-time token for exactly that
// account, keeps only its SHA-256 hash in telegram_link_tokens
// (supabase/sql/telegram_link_tokens.sql) and answers
// https://t.me/<bot>?start=<token>. Telegram then posts "/start <token>" and
// the bot links the chat to the account the token was made for, once, and
// only within LINK_TOKEN_TTL_MS.
//
// Before, the link was https://t.me/<bot>?start=<userId>: anyone who knew an
// account id (members can read the appId of the other members) could move
// that account's Telegram notifications to their own chat. Such links (and
// every other parameter that is no token) are refused now; links that exist
// stay as they are.
//
// No Deno or Supabase imports here, so `node --test` can run link.test.ts.

export const LINK_TOKEN_TTL_MS = 15 * 60 * 1000;

/** Used and expired tokens are deleted this long after they expired (and count for the rate limit until then). */
export const LINK_TOKEN_KEEP_MS = 24 * 60 * 60 * 1000;

/** "l" + 32 random bytes, base64url: 44 of the 64 characters Telegram allows for start. */
const TOKEN_RE = /^l[A-Za-z0-9_-]{43}$/;
const START_RE = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/;

export type StartPayload =
  | { kind: 'none' }
  | { kind: 'token'; token: string }
  | { kind: 'invalid' };

/** "/start" alone, "/start <token>", or anything else after /start (old userId links). */
export function parseStartPayload(text: string): StartPayload {
  const m = START_RE.exec(text.trim());
  if (!m) { return { kind: 'invalid' }; }
  const param = m[1];
  if (!param) { return { kind: 'none' }; }
  return TOKEN_RE.test(param) ? { kind: 'token', token: param } : { kind: 'invalid' };
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function newLinkToken(): string {
  return 'l' + base64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashLinkToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

/** At most this many links per account within LINK_TOKEN_WINDOW_MS (used, expired or open). */
export const LINK_TOKEN_MAX_PER_WINDOW = 5;
export const LINK_TOKEN_WINDOW_MS = 15 * 60 * 1000;

/** Database access of the link flow (service role); index.ts implements it with supabase-js. */
export interface LinkTokenStore {
  /**
   * In one transaction per account (RPC telegram_link_token_issue): refuses
   * when the account already made [max] links within [windowMs]; otherwise
   * ends the account's open links, stores the new hash valid for [ttlMs],
   * deletes rows that expired more than LINK_TOKEN_KEEP_MS ago and returns
   * the expiry. null = refused (rate limit). The database clock counts;
   * [now] is only for the tests' memory store.
   */
  issueToken(args: {
    userId: string;
    tokenHash: string;
    ttlMs: number;
    max: number;
    windowMs: number;
    now: Date;
  }): Promise<string | null>;
  /**
   * Marks the token as used in one statement, but only when it is unused and
   * not expired at [now]; returns its account, else null.
   */
  consumeToken(tokenHash: string, now: string): Promise<string | null>;
  /** Stores the chat for the account; found = the account has a notifications row. */
  setChatId(userId: string, chatId: string): Promise<{ found: boolean; language: string | null }>;
  /** Clears the chat on every account linked to it; returns how many. */
  clearChat(chatId: string): Promise<number>;
}

export type IssueResult =
  | { ok: true; url: string; expiresAt: string }
  | { ok: false; error: 'rate_limited' };

export async function issueLinkToken(
  store: LinkTokenStore,
  userId: string,
  botUsername: string,
  now: Date = new Date(),
): Promise<IssueResult> {
  if (!userId) { throw new Error('userId required'); }
  const token = newLinkToken();
  const expiresAt = await store.issueToken({
    userId,
    tokenHash: await hashLinkToken(token),
    ttlMs: LINK_TOKEN_TTL_MS,
    max: LINK_TOKEN_MAX_PER_WINDOW,
    windowMs: LINK_TOKEN_WINDOW_MS,
    now,
  });
  if (!expiresAt) { return { ok: false, error: 'rate_limited' }; }
  return { ok: true, url: `https://t.me/${botUsername}?start=${token}`, expiresAt };
}

const UNLINK_RE = /^\/(?:trennen|unlink|stop)(?:@\w+)?\s*$/i;

/** "/trennen" (also "/unlink", "/stop"): disconnects this chat from every account. */
export function isUnlinkCommand(text: string): boolean {
  return UNLINK_RE.test(text.trim());
}

/**
 * Disconnects the chat from all accounts it is linked to, also from an
 * account whose link someone else opened (a forwarded link): the person in
 * the chat can always undo a link, without access to that account.
 */
export async function unlinkTelegramChat(store: LinkTokenStore, chatId: number): Promise<number> {
  return store.clearChat(String(chatId));
}

export type LinkOutcome = 'welcome' | 'invalid' | 'linked' | 'notFound';

/** Handles "/start …" in a private chat. Database errors are thrown. */
export async function linkTelegramChat(
  store: LinkTokenStore,
  text: string,
  chatId: number,
  now: Date = new Date(),
): Promise<{ outcome: LinkOutcome; language: string | null; userId: string | null }> {
  const payload = parseStartPayload(text);
  if (payload.kind === 'none') { return { outcome: 'welcome', language: null, userId: null }; }
  if (payload.kind === 'invalid') { return { outcome: 'invalid', language: null, userId: null }; }
  const userId = await store.consumeToken(await hashLinkToken(payload.token), now.toISOString());
  if (!userId) { return { outcome: 'invalid', language: null, userId: null }; }
  const { found, language } = await store.setChatId(userId, String(chatId));
  return { outcome: found ? 'linked' : 'notFound', language, userId: found ? userId : null };
}

/** "anna@example.org" → "an***@example.org"; null when it is no e-mail address. */
export function maskEmail(email: string | null | undefined): string | null {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(String(email ?? '').trim());
  if (!m) { return null; }
  return `${m[1].slice(0, Math.min(2, m[1].length - 1 || 1))}***@${m[2]}`;
}

const LINKED_ACCOUNT: Record<string, string> = {
  de: 'Konto: {email}. Nicht dein Konto? Sende /trennen, dann ist dieser Chat von allen Konten getrennt.',
  en: 'Account: {email}. Not your account? Send /trennen to disconnect this chat from every account.',
};

const UNLINKED: Record<string, (count: number) => string> = {
  de: count => `Dieser Chat ist von ${count === 1 ? 'einem Attendix-Konto' : `${count} Attendix-Konten`} getrennt. `
    + 'Du bekommst hier keine Benachrichtigungen mehr. Verbinden kannst du ihn jederzeit wieder in der App.',
  en: count => `This chat is disconnected from ${count === 1 ? 'one Attendix account' : `${count} Attendix accounts`}. `
    + 'You no longer get notifications here. You can connect it again in the app at any time.',
};

const NOT_LINKED: Record<string, string> = {
  de: 'Dieser Chat ist mit keinem Attendix-Konto verbunden.',
  en: 'This chat is not connected to any Attendix account.',
};

export function unlinkedText(lang: string, count: number): string {
  if (count <= 0) { return NOT_LINKED[lang] ?? NOT_LINKED.de; }
  return (UNLINKED[lang] ?? UNLINKED.de)(count);
}

/**
 * Names the linked account in the bot's answer, so whoever opened a link
 * that was forwarded to them sees whose notifications they now get, and how
 * to undo it (/trennen).
 */
export function linkedAccountText(lang: string, maskedEmail: string): string {
  return (LINKED_ACCOUNT[lang] ?? LINKED_ACCOUNT.de).replace('{email}', () => maskedEmail);
}

/** Constant time, also for different lengths (no early return on the length). */
export function sameText(a: string, b: string): boolean {
  const n = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < n; i++) { diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); }
  return diff === 0;
}

/**
 * Telegram updates must carry X-Telegram-Bot-Api-Secret-Token (secret_token of
 * setWebhook). Without a configured TELEGRAM_WEBHOOK_SECRET every update is
 * refused: otherwise anyone could post forged updates (e.g. card taps in the
 * name of another Telegram user).
 */
export function webhookAuthorized(secret: string | undefined | null, header: string | null): boolean {
  if (!secret || !header) { return false; }
  return sameText(secret, header);
}

const LINK_INVALID: Record<string, string> = {
  de: 'Dieser Link ist ungültig, abgelaufen oder wurde schon benutzt. Öffne in Attendix die Benachrichtigungen, '
    + 'tippe bei Telegram auf „Verbinden“ und dann auf „Telegram öffnen“. Der Link gilt 15 Minuten. '
    + 'Nutzt du eine ältere Version von Attendix, aktualisiere sie bitte zuerst.',
  en: 'This link is invalid, has expired or was already used. In Attendix, open Notifications, tap “Connect” '
    + 'next to Telegram and then “Open Telegram”. The link is valid for 15 minutes. '
    + 'If you use an older version of Attendix, please update it first.',
};

export function linkInvalidText(lang: string): string {
  return LINK_INVALID[lang] ?? LINK_INVALID.de;
}
