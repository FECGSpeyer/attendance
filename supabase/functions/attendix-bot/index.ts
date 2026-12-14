// supabase/functions/attendix-bot/index.ts
// Deploy: supabase functions deploy attendix-bot --no-verify-jwt (the flag is required;
// config.toml records the same for deploys from a project with this folder)
// Telegram webhook for @attendix_bot.
//
// Taken over from FECGSpeyer/attendance (state a6099c6) to fix the account
// link (link.ts, tests: link.test.ts). It needs the `_shared` modules of that
// repo, so it is still deployed from there (see the PR / docs for the steps).
//
// Account link (link.ts, table telegram_link_tokens, supabase/sql/telegram_link_tokens.sql):
// POST { action: 'link_token' }  (app, with the user's JWT) → { url, expiresAt }:
//      https://t.me/<bot>?start=<one-time token>, valid 15 minutes. Telegram then posts
//      "/start <token>" here and we store the chat id in notifications.telegram_chat_id of
//      the account the token was made for. The old links ?start=<userId> are refused.
//      At most 5 links per account in 15 minutes (429 rate_limited; RPC telegram_link_token_issue).
// "/trennen" (also /unlink, /stop) in the private chat disconnects it from every account.
//
// Required secret TELEGRAM_WEBHOOK_SECRET: Telegram updates must carry the same value in
// X-Telegram-Bot-Api-Secret-Token (pass it as secret_token to setWebhook); without it
// every update is refused.
//
// Termin card in Telegram groups (22.11.2026, table telegram_cards, supabase/sql/telegram_cards.sql):
// POST { action: 'card_link', attendanceId }  (app, with the user's JWT) → { url }:
//      https://t.me/<bot>?startgroup=c<attendanceId>_<expiry>_<signature>, valid 30 minutes and
//      once (table telegram_card_link_uses). Telegram lets the leader pick a group, adds the bot
//      and posts "/start@<bot> c…" there; the bot then posts the card.
// Card buttons: "Zusagen" (callback p:<key>) signs in right away, "Später" / "Absagen" open the
//      Mini App (t.me/<bot>/<app>?startapp=<key>-l|x) to give a reason, "Aktualisieren" (r:<key>).
// GET                                          the Mini App page (miniapp.ts).
// POST { action: 'webapp_load' | 'webapp_submit', initData, … }   Mini App calls, signed by Telegram.
// A Telegram user is a person when an account with notifications.telegram_chat_id = their
// Telegram id has a person in the Termin's tenant (the normal Telegram link in the app).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { Lang, normalizeLang, t } from '../_shared/i18n.ts';
import { applySelfStatus, LoadedAttendance, reasonsOf, SelfStatus } from '../_shared/self-status.ts';
import {
  BOT_USERNAME,
  CARD_POST_ROLES,
  CardRow,
  cardTitle,
  cardWhen,
  counts,
  LinkedPerson,
  loadCardAttendance,
  personsForTelegramUser,
  renderCard,
} from './card.ts';
import {
  isUnlinkCommand,
  issueLinkToken,
  linkedAccountText,
  linkInvalidText,
  linkTelegramChat,
  type LinkTokenStore,
  maskEmail,
  unlinkedText,
  unlinkTelegramChat,
  webhookAuthorized,
} from './link.ts';
import { MINIAPP_HTML } from './miniapp.ts';
import { CARD_LINK_TTL_MS, cardLinkPayload, randomKey, tg, verifyCardStart, verifyInitData } from './telegram.ts';

// Card links from before the expiry (c<id>_<signature>): answered as invalid.
const OLD_CARD_START_RE = /^\/start(?:@\w+)?\s+c\d{1,15}_[A-Za-z0-9_-]{16}$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function reply(token: string, chatId: number, text: string): Promise<void> {
  await tg(token, 'sendMessage', { chat_id: chatId, text });
}

// ---------------------------------------------------------------------------
// Account link (private chat), see link.ts

const linkStore: LinkTokenStore = {
  async issueToken({ userId, tokenHash, ttlMs, max, windowMs }) {
    // RPC: rate limit, end the open links, insert and clean up in one transaction
    // per account (supabase/sql/telegram_link_tokens.sql).
    const { data, error } = await supabase.rpc('telegram_link_token_issue', {
      p_user_id: userId,
      p_token_hash: tokenHash,
      p_ttl_seconds: Math.round(ttlMs / 1000),
      p_max: max,
      p_window_seconds: Math.round(windowMs / 1000),
    });
    if (error) { throw error; }
    return data ? String(data) : null;
  },
  async consumeToken(tokenHash, now) {
    // One UPDATE: two parallel "/start <token>" can never both get the account.
    const { data, error } = await supabase
      .from('telegram_link_tokens')
      .update({ used_at: now })
      .eq('token_hash', tokenHash)
      .is('used_at', null)
      .gt('expires_at', now)
      .select('user_id');
    if (error) { throw error; }
    return data?.[0]?.user_id ? String(data[0].user_id) : null;
  },
  async setChatId(userId, chatId) {
    const { data, error } = await supabase
      .from('notifications')
      .update({ telegram_chat_id: chatId, telegram_linked_at: new Date().toISOString() })
      .eq('id', userId)
      .select('id, language');
    if (error) { throw error; }
    return { found: Boolean(data?.length), language: data?.[0]?.language ?? null };
  },
  async clearChat(chatId) {
    const { data, error } = await supabase
      .from('notifications')
      .update({ telegram_chat_id: '', telegram_linked_at: null })
      .eq('telegram_chat_id', chatId)
      .select('id');
    if (error) { throw error; }
    return data?.length ?? 0;
  },
};

/** "/trennen": disconnects this chat from every account (also one whose link was forwarded). */
async function handleUnlink(token: string, chatId: number, lang: Lang): Promise<void> {
  let count: number;
  try {
    count = await unlinkTelegramChat(linkStore, chatId);
  } catch (error) {
    console.error('Telegram unlink failed:', error);
    await reply(token, chatId, t(lang, 'bot.failed'));
    return;
  }
  await reply(token, chatId, unlinkedText(lang, count));
}

async function handleLink(token: string, chatId: number, text: string, lang: Lang): Promise<void> {
  let result;
  try {
    result = await linkTelegramChat(linkStore, text, chatId);
  } catch (error) {
    console.error('Telegram link failed:', error);
    await reply(token, chatId, t(lang, 'bot.failed'));
    return;
  }
  if (result.language) { lang = normalizeLang(result.language); }
  switch (result.outcome) {
    case 'welcome': return reply(token, chatId, t(lang, 'bot.welcome'));
    case 'invalid': return reply(token, chatId, linkInvalidText(lang));
    case 'notFound': return reply(token, chatId, t(lang, 'bot.notFound'));
    case 'linked': {
      const masked = await maskedEmailOf(result.userId);
      return reply(token, chatId, t(lang, 'bot.linked') + (masked ? `\n${linkedAccountText(lang, masked)}` : ''));
    }
  }
}

async function maskedEmailOf(userId: string | null): Promise<string | null> {
  if (!userId) { return null; }
  try {
    const { data } = await supabase.auth.admin.getUserById(userId);
    return maskEmail(data?.user?.email);
  } catch {
    return null;
  }
}

async function userIdFromJwt(req: Request): Promise<string | null> {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '');
  if (!m) { return null; }
  const jwt = m[1];
  const { data } = await supabase.auth.getUser(jwt);
  return data?.user?.id ?? null;
}

/** App: one-time link for the signed-in account. */
async function handleLinkToken(req: Request): Promise<Response> {
  const userId = await userIdFromJwt(req);
  if (!userId) { return json({ error: 'unauthorized' }, 401); }
  const result = await issueLinkToken(linkStore, userId, BOT_USERNAME);
  if (!result.ok) { return json({ error: result.error }, 429); }
  return json({ url: result.url, expiresAt: result.expiresAt });
}

// ---------------------------------------------------------------------------
// Card

/**
 * Uses a "send card" link once: the signature is stored in
 * telegram_card_link_uses (primary key), a second "/start@bot c…" with the
 * same link (it is visible in the group) is refused. false = already used.
 */
async function useCardLink(signature: string, attendanceId: number): Promise<boolean> {
  const { error } = await supabase.from('telegram_card_link_uses').insert({ signature, attendance_id: attendanceId });
  if (!error) {
    // Rows are only needed while a link could still be valid.
    const cutoff = new Date(Date.now() - 2 * CARD_LINK_TTL_MS).toISOString();
    await supabase.from('telegram_card_link_uses').delete().lt('used_at', cutoff);
    return true;
  }
  if (error.code === '23505') { return false; }
  throw error;
}

async function postCard(token: string, chatId: number, text: string, lang: Lang): Promise<boolean> {
  const start = await verifyCardStart(token, text);
  if (!start && !OLD_CARD_START_RE.test(text)) { return false; }
  if (!start || !start.ok || !(await useCardLink(start.signature, start.attendanceId))) {
    await reply(token, chatId, t(lang, 'tgcard.invalidLink'));
    return true;
  }
  const attendanceId = start.attendanceId;
  const { data: att } = await supabase.from('attendance').select('id, tenantId').eq('id', attendanceId).maybeSingle();
  const loaded = att ? await loadCardAttendance(supabase, { attendance_id: att.id, tenant_id: att.tenantId }) : null;
  if (!att || !loaded) {
    await reply(token, chatId, t(lang, 'tgcard.notFound'));
    return true;
  }
  const key = randomKey();
  const sent = await tg(token, 'sendMessage', { chat_id: chatId, ...(await renderCard(supabase, loaded, key)) });
  if (!sent?.message_id) { return true; }
  const { error } = await supabase.from('telegram_cards').insert({
    key,
    attendance_id: att.id,
    tenant_id: att.tenantId,
    chat_id: chatId,
    message_id: sent.message_id,
  });
  if (error) { console.error('telegram_cards insert failed', error); }
  return true;
}

async function cardByKey(key: string): Promise<CardRow | null> {
  if (!/^[A-Za-z0-9]{6,32}$/.test(key)) { return null; }
  const { data } = await supabase
    .from('telegram_cards')
    .select('id, key, attendance_id, tenant_id, chat_id, message_id')
    .eq('key', key)
    .maybeSingle();
  return (data as CardRow | null) ?? null;
}

async function refreshCard(token: string, card: CardRow, loaded?: LoadedAttendance | null): Promise<void> {
  const fresh = loaded ?? await loadCardAttendance(supabase, card);
  if (!fresh) { return; }
  await tg(token, 'editMessageText', {
    chat_id: card.chat_id,
    message_id: card.message_id,
    ...(await renderCard(supabase, fresh, card.key)),
  });
  await supabase.from('telegram_cards').update({ updated_at: new Date().toISOString() }).eq('id', card.id);
}

/** Private popup: own status (with reason) and, for leaders, the counts. Max. 200 characters. */
async function statusText(lang: Lang, loaded: LoadedAttendance, persons: LinkedPerson[], manager: boolean): Promise<string> {
  const lines = persons.map(p =>
    (persons.length > 1 ? `${p.name}: ` : '') + t(lang, `tgapp.status${p.status}`) + (p.notes ? ` (${p.notes})` : ''));
  if (manager) {
    lines.push(t(lang, 'tgcard.counts', await counts(supabase, loaded.a.id)));
  }
  const text = t(lang, 'tgcard.statusTitle') + '\n' + lines.join('\n');
  return text.length > 200 ? text.slice(0, 199) + '…' : text;
}

function errorText(lang: Lang, error: string): string {
  switch (error) {
    case 'deadline': return t(lang, 'tgcard.deadlineError');
    case 'past': return t(lang, 'tgcard.pastError');
    case 'not_allowed': return t(lang, 'tgcard.notAllowed');
    case 'not_invited': return t(lang, 'tgcard.notInvited');
    case 'reason_required': return t(lang, 'tgapp.reasonRequired');
    default: return t(lang, 'tgcard.failed');
  }
}

async function handleCallback(token: string, query: any): Promise<void> {
  const answer = (text: string, alert = false) =>
    tg(token, 'answerCallbackQuery', { callback_query_id: query.id, text, show_alert: alert });
  let lang = normalizeLang(query.from?.language_code);
  const [kind, key] = String(query.data ?? '').split(':');
  const card = await cardByKey(key ?? '');
  const loaded = card ? await loadCardAttendance(supabase, card) : null;
  if (!card || !loaded) {
    await answer(t(lang, 'tgcard.notFound'), true);
    return;
  }

  if (kind === 'r') {
    await refreshCard(token, card, loaded);
    await answer(t(lang, 'tgcard.refreshed'));
    return;
  }
  if (kind !== 'p' && kind !== 's') {
    await answer('');
    return;
  }

  const who = await personsForTelegramUser(supabase, Number(query.from?.id), loaded);
  if (who.lang) { lang = who.lang; }
  if (!who.linked) {
    await answer(t(lang, 'tgcard.notLinked'), true);
    return;
  }
  if (!who.persons.length && !(kind === 's' && who.manager)) {
    await answer(t(lang, 'tgcard.notInvited'), true);
    return;
  }

  if (kind === 's') {
    await answer(await statusText(lang, loaded, who.persons, who.manager), true);
    return;
  }

  const open = who.persons.filter(p => p.status !== 1);
  if (!open.length) {
    await answer(t(lang, 'tgcard.alreadyIn'));
    return;
  }
  const done: string[] = [];
  let lastError = '';
  for (const p of open) {
    const result = await applySelfStatus(supabase, loaded, p.personId, 'present', '', 'attendix-bot');
    if (result.ok) { done.push(p.name); } else { lastError = result.error ?? 'write_failed'; }
  }
  if (done.length) {
    await refreshCard(token, card);
    await answer(who.persons.length > 1 ? t(lang, 'tgcard.signedInFor', { names: done.join(', ') }) : t(lang, 'tgcard.signedIn'), true);
  } else {
    await answer(errorText(lang, lastError), true);
  }
}

// ---------------------------------------------------------------------------
// App: link to post a card

async function handleCardLink(req: Request, body: Record<string, unknown>, token: string): Promise<Response> {
  const userId = await userIdFromJwt(req);
  if (!userId) { return json({ error: 'unauthorized' }, 401); }

  const attendanceId = Number(body.attendanceId);
  if (!Number.isInteger(attendanceId)) { return json({ error: 'not_found' }, 404); }
  const { data: att } = await supabase.from('attendance').select('id, tenantId').eq('id', attendanceId).maybeSingle();
  if (!att) { return json({ error: 'not_found' }, 404); }
  const { data: tu } = await supabase
    .from('tenantUsers')
    .select('role')
    .eq('tenantId', att.tenantId)
    .eq('userId', userId)
    .maybeSingle();
  // Same answer as for a Termin that does not exist: no hint which ids exist in other tenants.
  if (!tu || !CARD_POST_ROLES.includes(Number(tu.role))) { return json({ error: 'not_found' }, 404); }

  return json({ url: `https://t.me/${BOT_USERNAME}?startgroup=${await cardLinkPayload(token, att.id)}` });
}

// ---------------------------------------------------------------------------
// Mini App

function appTexts(lang: Lang): Record<string, string> {
  const keys = ['modeExcused', 'modeLate', 'reason', 'reasonPlaceholder', 'send', 'reasonRequired'];
  const texts: Record<string, string> = Object.fromEntries(keys.map(k => [k, t(lang, `tgapp.${k}`)]));
  texts.failed = t(lang, 'tgcard.failed');
  return texts;
}

async function webAppContext(token: string, body: Record<string, unknown>, fallbackLang: Lang) {
  const session = await verifyInitData(token, String(body.initData ?? ''));
  if (!session) { return { error: json({ error: 'no_session', message: t(fallbackLang, 'tgapp.openInTelegram') }) }; }
  let lang = normalizeLang(session.languageCode);
  const m = /^([A-Za-z0-9]{6,32})-([xl])$/.exec(session.startParam);
  const card = m ? await cardByKey(m[1]) : null;
  const loaded = card ? await loadCardAttendance(supabase, card) : null;
  if (!card || !loaded) { return { error: json({ error: 'not_found', message: t(lang, 'tgcard.notFound') }) }; }
  const who = await personsForTelegramUser(supabase, session.userId, loaded);
  if (who.lang) { lang = who.lang; }
  if (!who.linked) { return { error: json({ error: 'not_linked', message: t(lang, 'tgcard.notLinked') }) }; }
  if (!who.persons.length) { return { error: json({ error: 'not_invited', message: t(lang, 'tgcard.notInvited') }) }; }
  return { lang, card, loaded, persons: who.persons, manager: who.manager, mode: (m![2] === 'l' ? 'late' : 'excused') as SelfStatus };
}

async function handleWebAppLoad(token: string, body: Record<string, unknown>, fallbackLang: Lang): Promise<Response> {
  const ctx = await webAppContext(token, body, fallbackLang);
  if ('error' in ctx) { return ctx.error!; }
  const { lang, loaded, persons, mode, manager } = ctx;
  const { rules } = loaded;
  // Signing out / coming later is blocked once a person is excused or absent (allowedActions);
  // offer what at least one of the persons may still do.
  const blocked = (s: number) => s === 2 || s === 4;
  const anyOpen = persons.some(p => !blocked(p.status));
  const allowed = {
    excused: !rules.past && rules.allowExcuse && anyOpen,
    late: !rules.past && rules.allowLate && anyOpen,
  };
  if (!allowed.excused && !allowed.late) {
    return json({ error: 'not_allowed', message: t(lang, rules.past ? 'tgcard.pastError' : 'tgapp.nothingAllowed') });
  }
  const statusText = persons
    .map(p => (persons.length > 1 ? `${p.name}: ` : '') + t(lang, `tgapp.status${p.status}`) + (p.notes ? ` (${p.notes})` : ''))
    .join(', ');
  return json({
    texts: appTexts(lang),
    title: cardTitle(loaded.a),
    when: cardWhen(lang, loaded),
    place: loaded.a.place || null,
    forText: t(lang, 'tgapp.for', { names: persons.map(p => p.name).join(', ') }),
    currentText: t(lang, 'tgapp.current', { status: statusText }),
    countsText: manager ? `${t(lang, 'tgcard.counts', await counts(supabase, loaded.a.id))}\n${t(lang, 'tgcard.legend')}` : null,
    mode,
    allowed,
    reasons: reasonsOf(loaded.a),
  });
}

const REASON_MAX = 300;

async function handleWebAppSubmit(token: string, body: Record<string, unknown>, fallbackLang: Lang): Promise<Response> {
  const ctx = await webAppContext(token, body, fallbackLang);
  if ('error' in ctx) { return ctx.error!; }
  const { lang, card, loaded, persons } = ctx;
  const wanted = body.status;
  if (wanted !== 'late' && wanted !== 'excused') { return json({ error: 'invalid_status', message: t(lang, 'tgcard.failed') }); }
  // Same limit as the Mini App's text field (maxlength 300), counted in characters.
  const reason = Array.from(String(body.reason ?? '').trim()).slice(0, REASON_MAX).join('');
  if (!reason) { return json({ error: 'reason_required', message: t(lang, 'tgapp.reasonRequired') }); }

  let saved = 0;
  let lastError = '';
  for (const p of persons) {
    const result = await applySelfStatus(supabase, loaded, p.personId, wanted, reason, 'attendix-bot');
    if (result.ok) { saved++; } else { lastError = result.error ?? 'write_failed'; }
  }
  if (!saved) { return json({ error: lastError, message: errorText(lang, lastError) }); }
  await refreshCard(token, card!);
  return json({ ok: true, message: t(lang, 'tgapp.saved') });
}

// ---------------------------------------------------------------------------

async function handleUpdate(token: string, update: any): Promise<void> {
  if (update?.callback_query) {
    await handleCallback(token, update.callback_query);
    return;
  }
  const message = update?.message;
  const chatId: number | undefined = message?.chat?.id;
  const text: string = (message?.text ?? '').trim();
  const isPrivate = message?.chat?.type === 'private';
  // Before linking only Telegram's own language setting is known.
  const lang = normalizeLang(message?.from?.language_code);
  if (!chatId) { return; }

  if (await postCard(token, chatId, text, lang)) { return; }
  // In groups the bot stays quiet (joins, other commands, replies).
  if (!isPrivate) { return; }
  if (isUnlinkCommand(text)) {
    await handleUnlink(token, chatId, lang);
    return;
  }
  if (!text.startsWith('/start')) {
    await reply(token, chatId, t(lang, 'bot.hello'));
    return;
  }
  await handleLink(token, chatId, text, lang);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS });
  }
  if (req.method === 'GET') {
    return new Response(MINIAPP_HTML, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) {
    console.error('TELEGRAM_BOT_TOKEN not configured');
    return json({ error: 'not_configured' }, 503);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }

  // Calls from the app and the Mini App carry an action; Telegram updates never do.
  if (typeof body?.action === 'string') {
    const fallbackLang = normalizeLang(req.headers.get('Accept-Language'));
    try {
      if (body.action === 'link_token') { return await handleLinkToken(req); }
      if (body.action === 'card_link') { return await handleCardLink(req, body, token); }
      if (body.action === 'webapp_load') { return await handleWebAppLoad(token, body, fallbackLang); }
      if (body.action === 'webapp_submit') { return await handleWebAppSubmit(token, body, fallbackLang); }
      return json({ error: 'invalid_action' }, 400);
    } catch (err) {
      console.error('attendix-bot action failed:', err);
      return json({ error: 'failed', message: t(fallbackLang, 'tgcard.failed') }, 500);
    }
  }

  // Telegram updates only with the webhook secret (link.ts → webhookAuthorized).
  const webhookSecret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET');
  if (!webhookSecret) { console.error('TELEGRAM_WEBHOOK_SECRET not configured, update refused'); }
  if (!webhookAuthorized(webhookSecret, req.headers.get('X-Telegram-Bot-Api-Secret-Token'))) {
    return new Response('Forbidden', { status: 403 });
  }

  try {
    await handleUpdate(token, body);
  } catch (err) {
    console.error('Error in attendix-bot:', err);
  }
  // Always answer 200, otherwise Telegram keeps retrying the update.
  return new Response('ok');
});
