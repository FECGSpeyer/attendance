// new-registration-notifier: tells the Admins/Verantwortliche of a tenant
// about a self-registration. Called by the database trigger on new player
// rows (private.notify_edge_function, payload { record }).
//
// Caller: only the trigger (header x-cron-secret = Function secret
// CRON_SECRET, see supabase/sql/notify_edge_function_secret.sql) or the
// service role. The payload is not trusted: only record.id and
// record.tenantId are taken from it, the person is read again from the
// database (same id AND tenantId, self-registered, not archived, created in
// the last REGISTRATION_WINDOW_MINUTES and not in the future) and name, phone
// and group come from there. Each person is announced once (marker through
// edge_rate_take). Every outcome after the caller check gets the same answer.
// Archived leaders (player.left) are left out.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkCronCaller, positiveId } from '../_shared/caller.ts';
import { dropArchived } from '../_shared/archived.ts';
import { sendPushToUser } from '../_shared/send-push.ts';
import { logNotification } from '../_shared/log-notification.ts';
import { Lang, normalizeLang, t } from '../_shared/i18n.ts';
import { isFreshRegistration, NOTICE_MARKER_SECONDS, noticeBucket, registrationTelegramHtml } from './guard.ts';
import { wantsTopic } from '../_shared/notification-topics.ts';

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

const TELEGRAM_TIMEOUT_MS = 10_000;

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/// The one answer for every outcome (sent, skipped, unknown person), so the
/// answer tells nothing about the data.
const done = () => new Response(JSON.stringify({ ok: true }), { headers: CORS_HEADERS });
const failed = () => new Response(JSON.stringify({ error: 'Internal Server Error' }), { status: 500, headers: CORS_HEADERS });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  const caller = checkCronCaller((name) => req.headers.get(name), {
    cronSecret: Deno.env.get('CRON_SECRET'),
    serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  });
  if (!caller.ok) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: CORS_HEADERS });
  }
  try {
    const payload = await req.json().catch(() => null);
    const record = payload?.new ?? payload?.record ?? payload;
    if (!record || typeof record !== 'object') {
      return new Response('Bad Request', { status: 400 });
    }

    // Nothing to do for persons added by the leadership (no lookup needed).
    if (record.self_register === false) return done();

    const playerId = positiveId(record.id);
    const tenantId = positiveId(record.tenantId);
    if (!playerId || !tenantId) return done();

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
      return failed();
    }
    if (!isFreshRegistration(person, Date.now())) {
      console.log(`[new-registration-notifier] tenant=${tenantId} not a fresh self-registration, skipped`);
      return done();
    }

    const name = `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim();
    const phone = person.phone;
    const pending = person.pending;
    const groupId = person.instrument;
    if (!name) return done();

    // Announce each registration once (a repeated call sends nothing).
    const { data: first, error: markerError } = await supabase.rpc('edge_rate_take', {
      p_bucket: noticeBucket(tenantId, playerId),
      p_limit: 1,
      p_window_seconds: NOTICE_MARKER_SECONDS,
    });
    if (markerError) {
      console.error(`[new-registration-notifier] tenant=${tenantId} marker failed:`, markerError);
      return failed();
    }
    if (first !== true) {
      console.log(`[new-registration-notifier] tenant=${tenantId} already announced, skipped`);
      return done();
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
      return failed();
    }
    const leaderIds = await dropArchived(supabase, tenantId, [...new Set(tenantData.map((entry: { userId: string }) => entry.userId))]);
    if (!leaderIds.length) return done();

    const { data: notiData, error: notiError } = await supabase
      .from('notifications')
      .select('*')
      .in('id', leaderIds);
    if (notiError || !notiData) {
      console.error(`[new-registration-notifier] tenant=${tenantId} notifications lookup failed:`, notiError);
      return failed();
    }

    const recipients: { userId: string; chatId: string | null; pushEnabled: boolean; parallelMode: boolean; lang: Lang }[] = [];

    for (const noti of notiData as NotificationConfig[]) {
      if (!noti.enabled) continue;
      if (noti.enabled_tenants && !noti.enabled_tenants.map(Number).includes(tenantId)) continue;
      if (!wantsTopic(noti, tenantId, 'registrations', !!noti.registrations)) continue;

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
      return failed();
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

    const pushTitle = tenantName;
    const notifData = { type: 'registration', tenantId: String(tenantId) };

    for (const r of recipients) {
      const heading = t(r.lang, pending ? 'registration.pending' : 'registration.new');
      const messageText = registrationTelegramHtml(tenantName, heading, [name, phone, group]);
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
          body: JSON.stringify({ chat_id: r.chatId, text: messageText, parse_mode: 'HTML', disable_web_page_preview: true }),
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
    return done();
  } catch (error) {
    console.error('[new-registration-notifier] fatal:', error);
    return failed();
  }
});
