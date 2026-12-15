// supabase/functions/send-document/index.ts
// Sends a document (or, with sendAsUrl, just the link; used for song files that are not PDFs) via
// Telegram to the caller's own chat. Request: { url, chat_id, sendAsUrl? }.
//
// Rules in ../_shared/telegram-relay.ts: only a signed-in user, and only to the
// chat linked to that account (notifications.telegram_chat_id).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleRelay } from '../_shared/telegram-relay.ts';

const TELEGRAM_TIMEOUT_MS = 20_000;
const telegramToken = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) => handleRelay(req, 'document', {
  botConfigured: !!telegramToken,
  async userIdForToken(token) {
    // Verified by the Auth server: the anon key or an expired/forged JWT fails.
    const { data, error } = await supabase.auth.getUser(token);
    return error ? null : data.user?.id ?? null;
  },
  async ownChatId(userId) {
    const { data, error } = await supabase
      .from('notifications')
      .select('telegram_chat_id')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw error;
    return (data?.telegram_chat_id as string | null | undefined) || null;
  },
  async telegram(method, payload) {
    const res = await fetch(`https://api.telegram.org/bot${telegramToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
    });
    const result = await res.json().catch(() => null);
    if (!result?.ok) console.error('[send-document] Telegram API error:', res.status, result?.description ?? '');
    return { ok: !!result?.ok, messageId: result?.result?.message_id };
  },
  log: (message) => console.log(message),
}));
