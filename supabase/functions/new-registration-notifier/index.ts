// new-registration-notifier: tells the Admins/Verantwortliche of a tenant
// about a self-registration. Called by the database webhook on new player
// rows (payload { record } / { new }).
//
// The gateway lets the anon key through, so the payload is not trusted: only
// record.id and record.tenantId are taken from it, the person is read again
// from the database (same id AND tenantId, self-registered, created in the
// last REGISTRATION_WINDOW_MINUTES) and name, phone and group come from there.
// Archived leaders (player.left) are left out.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { positiveId } from '../_shared/caller.ts';
import { dropArchived } from '../_shared/archived.ts';
import { sendPushToUser } from '../_shared/send-push.ts';
import { logNotification } from '../_shared/log-notification.ts';
import { Lang, normalizeLang, t } from '../_shared/i18n.ts';

interface NotificationConfig {
  id: string;
  enabled: boolean;
  telegram_chat_id: string | null;
  registrations: boolean;
  enabled_tenants: number[] | null;
  push_enabled: boolean;
  push_and_telegram?: boolean | null;
  language?: string | null;
}

/// A webhook call arrives seconds after the insert; older rows are refused.
const REGISTRATION_WINDOW_MINUTES = 15;
const TELEGRAM_TIMEOUT_MS = 10_000;

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  try {
    const payload = await req.json().catch(() => null);
    if (!payload) {
      return new Response('Bad Request: invalid JSON', { status: 400 });
    }

    // The DB trigger sends the new row under "new" or "record".
    const record = payload.new ?? payload.record ?? payload;
    if (!record) {
      return new Response('Bad Request: missing record', { status: 400 });
    }

    // Nothing to do for persons added by the leadership (no lookup needed).
    if (record.self_register === false) {
      return new Response(JSON.stringify({ message: 'Not registered by his own' }), { headers: CORS_HEADERS });
    }

    const playerId = positiveId(record.id);
    const tenantId = positiveId(record.tenantId);
    if (!playerId || !tenantId) {
      return new Response(JSON.stringify({
        error: 'Missing required parameters',
      }), { status: 400, headers: CORS_HEADERS });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const telegramBotToken = Deno.env.get('TELEGRAM_BOT_TOKEN');

    // The person as stored, not as the request claims.
    const { data: person, error: personError } = await supabase
      .from('player')
      .select('id, tenantId, firstName, lastName, phone, pending, self_register, instrument, created_at, left')
      .eq('id', playerId)
      .eq('tenantId', tenantId)
      .maybeSingle();
    if (personError) {
      console.error(`[new-registration-notifier] tenant=${tenantId} player lookup failed:`, personError);
      return new Response(JSON.stringify({ error: 'Lookup failed' }), { status: 500, headers: CORS_HEADERS });
    }
    if (!person || !person.self_register || person.left) {
      return new Response(JSON.stringify({
        message: 'Not registered by his own',
        tenantId,
      }), { headers: CORS_HEADERS });
    }
    const createdAt = Date.parse(String(person.created_at ?? ''));
    if (!Number.isFinite(createdAt) || Date.now() - createdAt > REGISTRATION_WINDOW_MINUTES * 60_000) {
      console.log(`[new-registration-notifier] tenant=${tenantId} registration not fresh, skipped`);
      return new Response(JSON.stringify({ message: 'Not a new registration', tenantId }), { headers: CORS_HEADERS });
    }

    const name = `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim();
    const phone = person.phone;
    const pending = person.pending;
    const groupId = person.instrument;
    if (!name) {
      return new Response(JSON.stringify({
        error: 'Missing required parameters',
      }), { status: 400, headers: CORS_HEADERS });
    }

    console.log(`[new-registration-notifier] start tenant=${tenantId} pending=${!!pending}`);

    // Admins (role 5) and responsibles (role 1) of the tenant.
    const { data: tenantData, error: tenantError } = await supabase
      .from('tenantUsers')
      .select('userId')
      .or('role.eq.5,role.eq.1')
      .eq('tenantId', tenantId);
    if (tenantError || !tenantData) {
      console.error(`[new-registration-notifier] tenant=${tenantId} tenantUsers lookup failed:`, tenantError);
      return new Response(JSON.stringify({
        error: 'Tenant users record not found',
      }), { status: 404, headers: CORS_HEADERS });
    }
    const leaderIds = await dropArchived(supabase, tenantId, [...new Set(tenantData.map((entry: { userId: string }) => entry.userId))]);
    if (!leaderIds.length) {
      return new Response(JSON.stringify({ message: 'No recipients', tenantId }), { headers: CORS_HEADERS });
    }

    const { data: notiData, error: notiError } = await supabase
      .from('notifications')
      .select('*')
      .in('id', leaderIds);
    if (notiError || !notiData) {
      console.error(`[new-registration-notifier] tenant=${tenantId} notifications lookup failed:`, notiError);
      return new Response(JSON.stringify({
        error: 'Notification config not found',
      }), { status: 404, headers: CORS_HEADERS });
    }

    const recipients: { userId: string; chatId: string | null; pushEnabled: boolean; parallelMode: boolean; lang: Lang }[] = [];

    for (const noti of notiData as NotificationConfig[]) {
      if (!noti.enabled) continue;
      if (noti.enabled_tenants && !noti.enabled_tenants.map(Number).includes(tenantId)) continue;
      if (!noti.registrations) continue;

      const hasPush = !!noti.push_enabled;
      const hasTelegram = !!noti.telegram_chat_id;
      recipients.push({
        userId: noti.id,
        chatId: hasTelegram ? noti.telegram_chat_id : null,
        pushEnabled: hasPush,
        parallelMode: !!noti.push_and_telegram && hasPush && hasTelegram,
        lang: normalizeLang(noti.language),
      });
    }

    // Tenant name + group name for the message body.
    const { data: tenantMetadata, error: tenantMetaError } = await supabase
      .from('tenants')
      .select('longName')
      .eq('id', tenantId)
      .single();
    if (tenantMetaError || !tenantMetadata) {
      console.error(`[new-registration-notifier] tenant=${tenantId} tenant lookup failed:`, tenantMetaError);
      return new Response(JSON.stringify({
        error: 'Tenant record not found',
      }), { status: 404, headers: CORS_HEADERS });
    }
    const tenantName = tenantMetadata.longName;

    // Group is optional — a registration may not carry a group/instrument.
    let group = '';
    if (groupId) {
      const { data: groupData } = await supabase
        .from('instruments')
        .select('name')
        .eq('id', groupId)
        .eq('tenantId', tenantId)
        .maybeSingle();
      group = groupData?.name ?? '';
    }

    const detailLines = [name, phone, group].filter((line) => line && String(line).length).join('\n');
    const pushTitle = tenantName;
    const notifData = { type: 'registration', tenantId: String(tenantId) };

    for (const r of recipients) {
      const heading = t(r.lang, pending ? 'registration.pending' : 'registration.new');
      const messageText = `*${tenantName}*\n${heading}\n${detailLines}`;
      // Push has no markdown — reuse the same content without the asterisks/newlines heading marker.
      const pushBody = `${heading} ${[name, group].filter((line) => line && String(line).length).join(', ')}`;
      let pushSent = 0;
      let telegramSent = false;

      if (r.pushEnabled) {
        pushSent = await sendPushToUser(supabase, r.userId, {
          title: pushTitle,
          body: pushBody,
          data: notifData,
        });
      }

      if (r.chatId && (r.parallelMode || pushSent === 0)) {
        const res = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: r.chatId, text: messageText, parse_mode: 'markdown' }),
          signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
        }).catch((e) => { console.error('[new-registration-notifier] Telegram failed:', e); return null; });
        await res?.body?.cancel();
        telegramSent = !!res?.ok;
      }

      if (pushSent > 0 || telegramSent) {
        const channels: string[] = [];
        if (pushSent > 0) channels.push('push');
        if (telegramSent) channels.push('telegram');
        await logNotification(supabase, {
          userId: r.userId,
          tenantId,
          type: 'registration',
          title: pushTitle,
          body: pushBody,
          channels,
          data: notifData,
        });
      }
    }

    console.log(`[new-registration-notifier] done tenant=${tenantId} recipients=${recipients.length}`);
    return new Response(JSON.stringify({
      message: 'Registration notification sent successfully',
      tenantId,
    }), { headers: CORS_HEADERS });
  } catch (error) {
    console.error('[new-registration-notifier] fatal:', error);
    return new Response(JSON.stringify({
      error: 'Internal Server Error',
    }), { status: 500, headers: CORS_HEADERS });
  }
});
