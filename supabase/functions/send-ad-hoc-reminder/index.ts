// supabase/functions/send-ad-hoc-reminder/index.ts
// Deploy: supabase functions deploy send-ad-hoc-reminder
//
// Notifies app users via Push (preferred) / Telegram (fallback) AND additionally
// emails all confirmed attendees of the appointment who have an email address,
// excluding anyone in the mainGroup. Email delivery uses Resend and requires the
// RESEND_API_KEY secret plus a verified sender domain (see _shared/send-email.ts).
//
// Caller: a signed-in user (JWT checked against the Auth server here, the
// anon key is refused) with a sending role in exactly this tenant (guard.ts:
// Admin, Verantwortlicher, Stimmführer-Helfer; Helfer only for one person).
// The Termin is read by id AND tenantId, attendees only from that tenant, and
// archived people (player.left) get neither push, Telegram nor mail; an
// archived caller may not send. An empty list of persons reminds nobody.
// The sender's title and message are escaped in the mail and in Telegram.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendPushToUser } from '../_shared/send-push.ts'
import { sendEmail } from '../_shared/send-email.ts'
import { logNotification } from '../_shared/log-notification.ts'
import { formatDate, Lang, normalizeLang, t, tenantLanguage, userLanguages } from '../_shared/i18n.ts'
import { bearerToken } from '../_shared/caller.ts'
import { allPages, archivedUserIds, callerArchived, chunk, normalizeUserId, playerPageFor } from '../_shared/archived.ts'
import { maySend, parseRequest, plainSubject, reminderEmailHtml, reminderTelegramHtml, targetsNobody } from './guard.ts'
import { wantsTopic } from '../_shared/notification-topics.ts'

const VIEWER_ROLE = 3;
const TELEGRAM_TIMEOUT_MS = 10_000;

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

interface NotificationConfig {
  id: string;
  enabled: boolean;
  telegram_chat_id: string | null;
  push_enabled: boolean | null;
  reminders: boolean | null;
  enabled_tenants: number[] | null;
  push_and_telegram?: boolean | null;
  language?: string | null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const telegramBotToken = Deno.env.get('TELEGRAM_BOT_TOKEN')!;

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Caller: a real user session (the anon key has no user).
    const token = bearerToken((name) => req.headers.get(name));
    if (!token) return reply({ error: 'Unauthorized' }, 401);
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    const callerId = authError ? null : authData?.user?.id ?? null;
    if (!callerId) return reply({ error: 'Unauthorized' }, 401);

    const parsed = parseRequest(await req.json().catch(() => null));
    if (!parsed.ok) return reply({ error: (parsed as { error: string }).error }, 400);
    const { attendanceId, tenantId, title, message, playerAppId, playerAppIds } = parsed.req;

    // 2. Role in exactly this tenant.
    const { data: memberships, error: memberError } = await supabase
      .from('tenantUsers')
      .select('role')
      .eq('tenantId', tenantId)
      .eq('userId', callerId)
      .range(0, 9);
    if (memberError) {
      console.error('[send-ad-hoc-reminder] membership lookup failed:', memberError);
      return reply({ error: 'Membership lookup failed' }, 500);
    }
    const roles = (memberships ?? []).map((m: { role: number }) => Number(m.role));
    if (!maySend(roles, { playerAppId, playerAppIds })) return reply({ error: 'Forbidden' }, 403);
    // An archived person keeps their tenantUsers role, but may not send.
    // A failed read ends up in the 500 below.
    if (await callerArchived(supabase, tenantId, callerId)) return reply({ error: 'Forbidden' }, 403);

    // A list of persons that is empty (none of them has an account): nobody.
    if (targetsNobody({ playerAppId, playerAppIds })) {
      return reply({ sent: 0, recipients: 0, emailsSent: 0 });
    }

    const startedAt = Date.now();
    console.log(`[send-ad-hoc-reminder] start attendanceId=${attendanceId} tenantId=${tenantId}`);

    // 3. The Termin, only within the tenant.
    const { data: attendance, error: attError } = await supabase
      .from('attendance')
      .select('id, date, start_time, type_id, tenantId')
      .eq('id', attendanceId)
      .eq('tenantId', tenantId)
      .maybeSingle();

    if (attError || !attendance) {
      console.error(`[send-ad-hoc-reminder] attendance ${attendanceId} not found in tenant ${tenantId}:`, attError);
      return reply({ error: 'Attendance not found' }, 404);
    }

    // Fetch attendance type name
    const { data: attType } = attendance.type_id
      ? await supabase
        .from('attendance_types')
        .select('name')
        .eq('id', attendance.type_id)
        .eq('tenant_id', tenantId)
        .maybeSingle()
      : { data: null };

    const typeNameOf = (lang: Lang) => attType?.name || t(lang, 'common.event');

    // Fetch all non-viewer users in this tenant
    // Page by page: PostgREST returns at most max_rows (1000) per request.
    const tenantUsers = await allPages<{ userId: string; role: number }>((from, to) => supabase
      .from('tenantUsers')
      .select('userId, role')
      .eq('tenantId', tenantId)
      .neq('role', VIEWER_ROLE)
      .order('userId')
      .order('role')
      .range(from, to));

    if (tenantUsers.length === 0) {
      console.warn(`[send-ad-hoc-reminder] tenant=${tenantId} no eligible users`);
      return reply({ error: 'No eligible users found' }, 404);
    }

    let userIds = [...new Set(tenantUsers.map(tu => normalizeUserId(tu.userId)).filter(Boolean))];
    console.log(`[send-ad-hoc-reminder] tenant=${tenantId} tenantUsers=${userIds.length}`);

    // Exclude users linked to an archived player (player.left != null) in this tenant.
    // The push/Telegram recipient path selects purely from tenantUsers/notifications,
    // which never reflect archival state (that lives on player.left), so without this
    // an archived person's leftover app account keeps getting reminders. (The email
    // branch below already filters `left` separately.)
    // An error here stops the send (500) rather than reaching archived people.
    const archivedAppIds = await archivedUserIds(playerPageFor(supabase, tenantId), userIds);
    if (archivedAppIds.size > 0) {
      userIds = userIds.filter(id => !archivedAppIds.has(id));
      console.log(`[send-ad-hoc-reminder] tenant=${tenantId} excluded ${archivedAppIds.size} archived player(s)`);
    }

    // If targeting a single player, restrict to that one user only.
    if (playerAppId) {
      userIds = userIds.filter(id => id === playerAppId);
      console.log(`[send-ad-hoc-reminder] tenant=${tenantId} single-player target appId=${playerAppId} matched=${userIds.length}`);
    } else if (playerAppIds) {
      const allowSet = new Set<string>(playerAppIds);
      userIds = userIds.filter(id => allowSet.has(id));
      console.log(`[send-ad-hoc-reminder] tenant=${tenantId} multi-player target requested=${playerAppIds.length} matchedTenantUsers=${userIds.length}`);
    }

    // Fetch notification configs
    // In chunks: `.in()` over thousands of UUIDs makes the URL too long.
    const notifConfigs: NotificationConfig[] = [];
    let notifError: { message: string } | null = null;
    for (const part of chunk(userIds)) {
      const res = await supabase
        .from('notifications')
        // `*` and no reminders filter: a group may have its own switch
        // (tenant_settings, possibly not migrated yet).
        .select('*')
        .eq('enabled', true)
        .in('id', part);
      if (res.error) { notifError = res.error; break; }
      notifConfigs.push(...((res.data ?? []) as NotificationConfig[])
        .filter((nc) => wantsTopic(nc, Number(tenantId), 'reminders', nc.reminders === true)));
    }

    if (notifError) {
      console.warn(`[send-ad-hoc-reminder] tenant=${tenantId} notifications query error (notifError=${notifError.message}); skipping push/Telegram`);
    } else if (!notifConfigs || notifConfigs.length === 0) {
      console.log(`[send-ad-hoc-reminder] tenant=${tenantId} no users with reminders enabled`);
    }

    // Filter by enabled_tenants and at least one channel.
    // Coerce to Number on both sides: the DB column may be bigint[], which
    // PostgREST returns as string[], causing strict-equality mismatches.
    const tenantIdNum = Number(tenantId);
    const eligibleConfigs = (!notifError && notifConfigs)
      ? (notifConfigs as NotificationConfig[]).filter(nc => {
          const hasChannel = nc.telegram_chat_id || nc.push_enabled;
          if (!hasChannel) return false;
          if (!nc.enabled_tenants || nc.enabled_tenants.length === 0) return true;
          return nc.enabled_tenants.map(Number).includes(tenantIdNum);
        })
      : [];

    if (notifConfigs && notifConfigs.length > 0 && eligibleConfigs.length === 0) {
      const noChannel = (notifConfigs as NotificationConfig[]).filter(nc => !nc.telegram_chat_id && !nc.push_enabled).length;
      const wrongTenant = (notifConfigs as NotificationConfig[]).filter(nc => {
        if (!nc.enabled_tenants || nc.enabled_tenants.length === 0) return false;
        return !nc.enabled_tenants.map(Number).includes(tenantIdNum);
      }).length;
      console.log(`[send-ad-hoc-reminder] tenant=${tenantId} no eligible recipients after enabled_tenants/channel filter (noChannel=${noChannel} wrongTenant=${wrongTenant} total=${(notifConfigs as NotificationConfig[]).length})`);
    }
    if (eligibleConfigs.length > 0) {
      console.log(`[send-ad-hoc-reminder] tenant=${tenantId} eligibleRecipients=${eligibleConfigs.length}`);
    }

    // Build messages. Title and message come from the sender as written;
    // only the defaults and the frame follow the recipient's language.
    const timeStr = attendance.start_time || '';
    const textsFor = (lang: Lang) => {
      const typeName = typeNameOf(lang);
      const formattedDate = formatDate(lang, attendance.date);
      const defaultBody = timeStr
        ? t(lang, 'reminder.bodyTime', { type: typeName, date: formattedDate, time: timeStr })
        : t(lang, 'reminder.body', { type: typeName, date: formattedDate });
      const body = message || defaultBody;
      const pushTitle = title || t(lang, 'reminder.title');
      return {
        body,
        pushTitle,
        pushBody: `${body}`,
        telegramMessage: reminderTelegramHtml(pushTitle, body, attendanceId, tenantId, t(lang, 'qp.openAttendance')),
        subject: plainSubject(title || t(lang, 'reminder.subject', { type: typeName, date: formattedDate })),
      };
    };

    let sent = 0;

    for (const config of eligibleConfigs) {
      const { pushTitle, pushBody, telegramMessage } = textsFor(normalizeLang(config.language));
      const parallelMode = !!config.push_and_telegram && !!config.push_enabled && !!config.telegram_chat_id;

      let pushSent = 0;
      let telegramSent = false;

      if (config.push_enabled) {
        try {
          pushSent = await sendPushToUser(supabase, config.id, {
            title: pushTitle,
            body: pushBody,
            data: { type: 'reminder', attendanceId: String(attendanceId), tenantId: String(tenantId) },
          });
        } catch (e) {
          console.error(`Push send error for ${config.id}:`, e);
        }
      }

      if (config.telegram_chat_id && (parallelMode || pushSent === 0)) {
        try {
          const res = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: config.telegram_chat_id, text: telegramMessage, parse_mode: 'HTML', disable_web_page_preview: true }),
            signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
          });
          await res.body?.cancel();
          telegramSent = res.ok;
        } catch (e) {
          console.error(`Telegram send error for ${config.id}:`, e);
        }
      }

      if (pushSent > 0 || telegramSent) {
        sent++;
        const channels: string[] = [];
        if (pushSent > 0) channels.push('push');
        if (telegramSent) channels.push('telegram');
        await logNotification(supabase, {
          userId: config.id,
          tenantId,
          type: 'reminder',
          title: pushTitle,
          body: pushBody,
          channels,
          data: { type: 'reminder', attendanceId: String(attendanceId), tenantId: String(tenantId) },
        });
      }
    }

    console.log(`[send-ad-hoc-reminder] done attendanceId=${attendanceId} tenant=${tenantId} sent=${sent} recipients=${eligibleConfigs.length} elapsedMs=${Date.now() - startedAt}`);

    // Additionally email all confirmed attendees who have an email address,
    // excluding anyone in the mainGroup. Independent of the push/Telegram
    // app-user recipients above (a person may receive both).
    let emailsSent = 0;
    try {
      // Resolve the tenant's mainGroup id so we can exclude its members.
      const { data: mainGroup } = await supabase
        .from('instruments') // the groups table is called instruments
        .select('id')
        .eq('tenantId', tenantId)
        .eq('maingroup', true)
        .limit(1)
        .maybeSingle();
      const mainGroupId = mainGroup?.id ?? null;

      // Fetch attendees. When targeting specific playerAppIds (neutral-only mode),
      // include ALL persons (any status + null) for those players so they receive
      // the email even though they haven't confirmed. Otherwise only send to
      // confirmed attendees (non-null status) to avoid spamming non-participants.
      // Page by page (PostgREST returns at most max_rows per request).
      type AttendeeRow = { person: { tenantId: number | null; email: string | null; appId: string | null; instrument: number | null; left: string | null } | null };
      let attendees: AttendeeRow[] = [];
      let attendeesError: unknown = null;
      try {
        attendees = await allPages<AttendeeRow>((from, to) => {
          let q = supabase
            .from('person_attendances')
            .select('id, person:player(id, tenantId, email, appId, instrument, firstName, lastName, left)')
            .eq('attendance_id', attendanceId);
          if (!playerAppIds) q = q.not('status', 'is', null);
          // Embedded rows are typed as arrays by supabase-js; one person per row.
          return q.order('id').range(from, to) as unknown as PromiseLike<{ data: AttendeeRow[] | null; error: unknown }>;
        });
      } catch (e) {
        attendeesError = e;
      }

      if (attendeesError) {
        console.error(`[send-ad-hoc-reminder] error fetching attendees for email:`, attendeesError);
      } else if (attendees.length > 0) {
        // Filter to attendees with an email who are NOT in the mainGroup and NOT
        // archived (left set), deduped by email.
        const emailSet = new Set<string>();
        // Emailed attendees who ARE app users (have an appId) → log to their feed
        // so users with push/Telegram disabled still see the reminder in-app.
        // Deduped by appId; external attendees without an appId are emailed only.
        const appIdSet = new Set<string>();
        // First person per email decides the language of that mail.
        const emailOwner = new Map<string, string | null>();
        const targetSet = playerAppIds ? new Set(playerAppIds) : null;
        for (const row of attendees) {
          const person = row.person;
          if (!person) continue;
          if (Number(person.tenantId) !== tenantId) continue; // only people of this tenant
          if (person.left) continue; // skip archived people
          const appId = normalizeUserId(person.appId);
          if (appId && archivedAppIds.has(appId)) continue;
          if (playerAppId && appId !== playerAppId) continue;
          if (targetSet && (!appId || !targetSet.has(appId))) continue;
          const email = (person.email || '').trim();
          if (!email) continue;
          if (mainGroupId !== null && person.instrument === mainGroupId) continue;
          emailSet.add(email.toLowerCase());
          if (!emailOwner.has(email.toLowerCase())) emailOwner.set(email.toLowerCase(), appId || null);
          if (appId) appIdSet.add(appId);
        }

        if (emailSet.size > 0) {
          // One mail per language: app users in their language, others in the
          // instance default.
          // In chunks: `.in()` over thousands of UUIDs makes the URL too long.
          const userLangs = new Map<string, Lang>();
          for (const part of chunk(Array.from(appIdSet))) {
            for (const [id, lang] of await userLanguages(supabase, part)) userLangs.set(normalizeUserId(id), lang);
          }
          const defaultLang = await tenantLanguage(supabase, Number(tenantId));
          const byLang = new Map<Lang, string[]>();
          for (const [email, appId] of emailOwner) {
            const lang = (appId && userLangs.get(appId)) || defaultLang;
            byLang.set(lang, [...(byLang.get(lang) ?? []), email]);
          }
          for (const [lang, to] of byLang) {
            const { body, subject } = textsFor(lang);
            const emailHtml = reminderEmailHtml(body, attendanceId, tenantId, t(lang, 'qp.openAttendance'));
            emailsSent += await sendEmail({ to, subject, html: emailHtml });
          }

          // Record the emailed reminder in the notification center for app users.
          if (emailsSent > 0) {
            for (const appId of appIdSet) {
              const { pushTitle, pushBody } = textsFor(userLangs.get(appId) ?? defaultLang);
              await logNotification(supabase, {
                userId: appId,
                tenantId,
                type: 'reminder',
                title: pushTitle,
                body: pushBody,
                channels: ['email'],
                data: { type: 'reminder', attendanceId: String(attendanceId), tenantId: String(tenantId) },
              });
            }
          }
        }
      }
    } catch (e) {
      console.error(`[send-ad-hoc-reminder] email block error:`, e);
    }

    console.log(`[send-ad-hoc-reminder] emailsSent=${emailsSent} attendanceId=${attendanceId} tenant=${tenantId}`);
    return reply({ sent, recipients: eligibleConfigs.length, emailsSent });
  } catch (error) {
    console.error('[send-ad-hoc-reminder] fatal:', error);
    return reply({ error: 'Internal Server Error' }, 500);
  }
});
