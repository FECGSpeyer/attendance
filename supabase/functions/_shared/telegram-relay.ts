// send-document / send-photo: the apps send a file or a link to the user's
// own Telegram chat (plans, sheet music). Pure request handling (no imports),
// so it can be tested with node (telegram-relay.test.ts); index.ts of both
// functions only wire it to Supabase and the Telegram API.
//
// Rules:
// - Only a signed-in user (JWT verified against the Auth server; the anon
//   key has no user and is refused).
// - Only to the chat linked to that account (notifications.telegram_chat_id),
//   never to a chat id from the request alone. Without that check anyone with
//   the anon key could make the bot send anything to any chat.
// - Only http(s) URLs.
// - Answers carry error codes only.

import { bearerToken, sameId } from './caller.ts';

export type RelayKind = 'document' | 'photo';

export interface RelayDeps {
  /// The user id of a valid session token, else null.
  userIdForToken(token: string): Promise<string | null>;
  /// notifications.telegram_chat_id of the user (null when not linked).
  ownChatId(userId: string): Promise<string | number | null>;
  /// Calls the Telegram Bot API, false when Telegram refused it.
  telegram(method: string, payload: Record<string, unknown>): Promise<{ ok: boolean; messageId?: number }>;
  botConfigured: boolean;
  log(message: string): void;
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_URL = 2000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

export function validUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw || raw.length > MAX_URL) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? raw : null;
  } catch {
    return null;
  }
}

export async function handleRelay(req: Request, kind: RelayKind, deps: RelayDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  try {
    return await relay(req, kind, deps);
  } catch (e) {
    deps.log(`[telegram-relay] ${kind} failed: ${e instanceof Error ? e.message : String(e)}`);
    return json({ error: 'internal' }, 500);
  }
}

async function relay(req: Request, kind: RelayKind, deps: RelayDeps): Promise<Response> {
  const token = bearerToken((name) => req.headers.get(name));
  const userId = token ? await deps.userIdForToken(token) : null;
  if (!userId) return json({ error: 'unauthorized' }, 401);

  let body: Record<string, unknown> | null = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object') return json({ error: 'invalid_body' }, 400);
  const url = validUrl(body.url);
  const chatId = body.chat_id;
  if (!url || chatId === undefined || chatId === null || chatId === '') {
    return json({ error: 'Missing required parameters: url and chat_id' }, 400);
  }

  const own = await deps.ownChatId(userId);
  if (!sameId(chatId, own)) {
    deps.log(`[telegram-relay] ${kind}: chat is not the caller's own`);
    return json({ error: 'forbidden' }, 403);
  }
  if (!deps.botConfigured) return json({ error: 'not_configured' }, 500);

  const asLink = kind === 'document' && body.sendAsUrl === true;
  const method = kind === 'photo' ? 'sendPhoto' : asLink ? 'sendMessage' : 'sendDocument';
  const payload = kind === 'photo'
    ? { chat_id: own, photo: url }
    : asLink ? { chat_id: own, text: url } : { chat_id: own, document: url };

  const result = await deps.telegram(method, payload);
  if (!result.ok) return json({ error: 'telegram_failed' }, 502);
  return json({ success: true, message_id: result.messageId });
}
