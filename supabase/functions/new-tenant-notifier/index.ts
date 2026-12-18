// new-tenant-notifier: tells developer@attendix.de by push that a new tenant
// (Instanz) was created, with its name and the name of the creator. Called by
// the database trigger on new tenants rows (private.notify_new_tenant, see
// supabase/sql/new_tenant_notify.sql, payload { record, creator }).
//
// Caller: only the trigger (header x-cron-secret = Function secret
// CRON_SECRET) or the service role. The payload is not trusted for content:
// only record.id and the creator's user id are taken from it. The tenant is
// read again from the database (created in the last TENANT_WINDOW_MINUTES and
// not in the future), the creator's name comes from their person rows. No
// e-mail address is sent. Each tenant is announced once (marker through
// edge_rate_take). A tenant the developer created himself is not announced.
// Without a signed-in creator (Gemeinde App) the creator is taken from the
// tenant's tenantUsers rows.
// Every outcome after the caller check gets the same answer.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkCronCaller, positiveId } from '../_shared/caller.ts';
import { sendPushToUser } from '../_shared/send-push.ts';
import { logNotification } from '../_shared/log-notification.ts';
import { normalizeLang, t } from '../_shared/i18n.ts';
import { creatorId, creatorName, DEVELOPER_USER_ID, isFreshTenant, NOTICE_MARKER_SECONDS, noticeBucket } from './guard.ts';

/// Wait before reading tenantUsers when the trigger had no signed-in creator.
const CREATOR_WAIT_MS = 3_000;

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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
    const record = payload?.record;
    if (!record || typeof record !== 'object') {
      return new Response('Bad Request', { status: 400 });
    }
    const tenantId = positiveId(record.id);
    if (!tenantId) return done();
    let creator = creatorId(payload?.creator);
    if (creator === DEVELOPER_USER_ID) return done();

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // The tenant as stored, not as the request claims.
    const { data: tenant, error: tenantError } = await supabase
      .from('tenants')
      .select('id, longName, created_at')
      .eq('id', tenantId)
      .maybeSingle();
    if (tenantError) {
      console.error(`[new-tenant-notifier] tenant=${tenantId} lookup failed:`, tenantError);
      return failed();
    }
    if (!isFreshTenant(tenant, Date.now())) {
      console.log(`[new-tenant-notifier] tenant=${tenantId} not fresh, skipped`);
      return done();
    }

    // Announce each tenant once (a repeated call sends nothing).
    const { data: first, error: markerError } = await supabase.rpc('edge_rate_take', {
      p_bucket: noticeBucket(tenantId),
      p_limit: 1,
      p_window_seconds: NOTICE_MARKER_SECONDS,
    });
    if (markerError) {
      console.error(`[new-tenant-notifier] tenant=${tenantId} marker failed:`, markerError);
      return failed();
    }
    if (first !== true) return done();

    // Created without a signed-in user (Gemeinde App through fecg-bridge):
    // the creator is the account that tenantUsers links next to the
    // developer. Those rows are written right after the tenant, so wait a
    // moment before reading them.
    if (!creator) {
      await new Promise((resolve) => setTimeout(resolve, CREATOR_WAIT_MS));
      const { data: links } = await supabase
        .from('tenantUsers')
        .select('userId')
        .eq('tenantId', tenantId)
        .neq('userId', DEVELOPER_USER_ID)
        .limit(1);
      creator = creatorId(links?.[0]?.userId);
    }

    // Name of the creator from their person rows in other tenants (newest
    // first). A brand-new account has none yet.
    let name = '';
    if (creator) {
      const { data: persons, error: personsError } = await supabase
        .from('player')
        .select('firstName, lastName')
        .eq('appId', creator)
        .order('created_at', { ascending: false })
        .limit(5);
      if (personsError) {
        console.error(`[new-tenant-notifier] tenant=${tenantId} creator lookup failed:`, personsError);
      }
      name = creatorName(persons);
    }

    const { data: noti } = await supabase
      .from('notifications')
      .select('language')
      .eq('id', DEVELOPER_USER_ID)
      .maybeSingle();
    const lang = normalizeLang(noti?.language);

    const tenantName = String(tenant.longName ?? '').trim() || `#${tenantId}`;
    const title = t(lang, 'tenant.new.title');
    const body = t(lang, 'tenant.new.body', {
      tenant: tenantName,
      creator: name || t(lang, 'tenant.new.unknownCreator'),
    });
    const data = { type: 'new_tenant', tenantId: String(tenantId) };

    const sent = await sendPushToUser(supabase, DEVELOPER_USER_ID, { title, body, data });
    if (sent > 0) {
      await logNotification(supabase, {
        userId: DEVELOPER_USER_ID,
        tenantId,
        type: 'new_tenant',
        title,
        body,
        channels: ['push'],
        data,
      });
    }

    console.log(`[new-tenant-notifier] done tenant=${tenantId} sent=${sent}`);
    return done();
  } catch (error) {
    console.error('[new-tenant-notifier] fatal:', error);
    return failed();
  }
});
