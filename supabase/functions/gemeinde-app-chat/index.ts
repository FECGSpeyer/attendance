// supabase/functions/gemeinde-app-chat/index.ts
// Deploys automatically with the other functions (.github/workflows/deploy-functions.yml).
//
// Sends the attendance card or a file from Attendix into a chat of the Gemeinde App group that is
// linked to the Termin's group (FECG Speyer, FECG Schwegenheim; the same as Telegram does for the
// phone's Telegram group). Called by the app with the user's JWT:
//
// POST { action: 'chats', tenantId }
//        -> { linked, chats: [{ id, title }] }       chats the user may write to
// POST { action: 'card', tenantId, chatId, attendanceId, text? }
// POST { action: 'file', tenantId, chatId, url, name, contentType?, text? }
// POST { action: 'text', tenantId, chatId, text }  (a link to a Werk, a plan)
// POST { action: 'plan', tenantId, chatId, plan, text? }  (plan card; plan = bridge uid att-<id>-<idx> / adhoc-<id>)
//        -> { ok: true }                              (the Gemeinde App creates the message)
// POST { action: 'connect', tenantId }
//        -> { linked: true, name } | { linked: false, code, url, expiresAt }
// POST { action: 'connect_status', tenantId } -> { linked, name? }
//
// Printing on the church printers (4.19.56, both Attendix apps):
// POST { action: 'printers', tenantId } -> { linked: true, printers: [...] }   favourite first
// POST { action: 'print_upload', tenantId } -> { path, token }   one-time upload into the storage, whatever the role
// POST { action: 'print_file', tenantId, path, url, name } -> { id, file_name, pages, page_size }
// POST { action: 'print', tenantId, uploadId, printerId, copies?, duplex?, color?, pages?, mediaSource? }
// POST { action: 'print_favorite', tenantId, printerId | null }
// Every member may ask: the Gemeinde App decides by its own printer shares, not by the Attendix role.
// "On site only" compares the device's public address, so it goes along signed as clientIp.
//
// The Gemeinde App finds the sender by (since 4.19.36) a fixed link to this Attendix account, the
// Microsoft account (app_metadata.msoid), the person assignment of the group (personId) and the
// e-mail address. When nothing fits it answers with code `attendix_kein_konto`; this function then
// answers { error: 'no_account' } and the app offers "Mit der Gemeinde App verbinden" (connect).
//
// Only leaders of the group (roles of MANAGER_ROLES, like the Telegram card) may send into chats. The call to
// the Gemeinde App is signed: header X-Attendix-Signature "t=<seconds>,v1=<hex>", HMAC-SHA256 over
// "<t>.<body>" with the stored SHA-256 of the org's connection key (tenant_groups.gemeinde_app_key_hash)
// as key. The Gemeinde App finds the sender by the e-mail address of the Attendix account.
// The address comes from tenant_groups.gemeinde_app_webhook_url (…/worship/attendix/ping).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const MANAGER_ROLES = [1, 4, 5, 8, 9];
const ACTIONS: Record<string, string> = {
  chats: 'chats', card: 'karte', file: 'datei', text: 'text', plan: 'plan', connect: 'verbinden', connect_status: 'verbunden',
  printers: 'drucker', print_file: 'druckdatei', print: 'drucken', print_favorite: 'lieblingsdrucker',
  print_upload: '', // answered here
};
/** Open to every member of the group, whatever their role. */
const MEMBER_ACTIONS = ['printers', 'print_upload', 'print_file', 'print', 'print_favorite', 'connect', 'connect_status'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

/** Base address of the Gemeinde App API from the webhook address, or null. */
function eingangUrl(webhook: string | null | undefined, action: string): string | null {
  const m = /^(https:\/\/.+)\/worship\/attendix\/ping\/?$/.exec((webhook ?? '').trim());
  const path = ACTIONS[action];
  return m ? `${m[1]}/worship/attendix/eingang/${path}` : null;
}

/** Files waiting for the Gemeinde App; print_file removes them right after it has fetched them. */
const PRINT_BUCKET = 'attendances';
const PRINT_PATH = /^gemeinde-app\/print-[0-9a-f-]{36}\.pdf$/;

/** Public address of the device: Traefik sets the first entry, Kong only appends. */
function clientIp(req: Request): string | null {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  return /^[0-9a-f.:]{3,45}$/i.test(ip) ? ip : null;
}

/** `t=<seconds>,v1=<hex>` over "<t>.<body>", key = SHA-256 hex of the connection key (stored). */
async function signature(keyHash: string, seconds: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(keyHash), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${seconds}.${body}`));
  const hex = Array.from(new Uint8Array(mac)).map(b => b.toString(16).padStart(2, '0')).join('');
  return `t=${seconds},v1=${hex}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') { return new Response('ok', { headers: CORS }); }
  if (req.method !== 'POST') { return json({ error: 'method_not_allowed' }, 405); }

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = jwt ? await supabase.auth.getUser(jwt) : { data: null };
  const user = auth?.user;
  if (!user?.id || !user.email) { return json({ error: 'unauthorized' }, 401); }

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const action = String(body?.action ?? '');
  const tenantId = Number(body?.tenantId);
  if (!Object.hasOwn(ACTIONS, action) || !Number.isInteger(tenantId)) { return json({ error: 'invalid_request' }, 400); }
  if (action === 'plan' && !/^(att-\d+-\d+|adhoc-[\w-]{1,60})$/.test(String(body?.plan ?? ''))) {
    return json({ error: 'invalid_request' }, 400);
  }

  const { data: tu } = await supabase.from('tenantUsers').select('role')
    .eq('tenantId', tenantId).eq('userId', user.id).maybeSingle();
  if (!tu || (!MEMBER_ACTIONS.includes(action) && !MANAGER_ROLES.includes(Number(tu.role)))) { return json({ error: 'forbidden' }, 403); }

  const { data: link } = await supabase.from('tenant_group_tenants').select('tenant_group')
    .eq('tenant_id', tenantId).limit(1).maybeSingle();
  const { data: org } = link ? await supabase.from('tenant_groups')
    .select('fecg_link_enabled, gemeinde_app_webhook_url, gemeinde_app_key_hash')
    .eq('id', link.tenant_group).maybeSingle() : { data: null };
  const url = org?.fecg_link_enabled ? eingangUrl(org.gemeinde_app_webhook_url, action) : null;
  if (!org || !url || !org.gemeinde_app_key_hash) { return json({ linked: false, chats: [] }); }

  if (action === 'print_upload') {
    const { data, error } = await supabase.storage.from(PRINT_BUCKET)
      .createSignedUploadUrl(`gemeinde-app/print-${crypto.randomUUID()}.pdf`);
    return error || !data ? json({ error: 'failed' }, 502) : json({ path: data.path, token: data.token });
  }
  const printPath = action === 'print_file' ? String(body?.path ?? '') : null;
  if (printPath !== null && (!PRINT_PATH.test(printPath) || !String(body?.url ?? '').endsWith(`/${printPath}`))) {
    return json({ error: 'invalid_request' }, 400);
  }

  // The Gemeinde App only needs what it checks itself; the role was checked here. Account, Microsoft
  // account and the person in this group let it recognise senders with another e-mail address.
  const { data: person } = await supabase.from('player').select('id')
    .eq('tenantId', tenantId).eq('appId', user.id).limit(1).maybeSingle();
  const msOid = (user.app_metadata as Record<string, unknown> | undefined)?.msoid;
  const payload: Record<string, unknown> = {
    tenantId,
    email: user.email,
    userId: user.id,
    ...(typeof msOid === 'string' && msOid ? { msOid } : {}),
    ...(person?.id ? { personId: person.id } : {}),
  };
  for (const k of ['chatId', 'attendanceId', 'url', 'name', 'contentType', 'text', 'plan',
    'uploadId', 'printerId', 'copies', 'duplex', 'color', 'pages', 'mediaSource']) {
    if (body && body[k] !== undefined && body[k] !== null) { payload[k] = body[k]; }
  }
  if (action === 'printers' || action === 'print') {
    const ip = clientIp(req);
    if (ip) { payload.clientIp = ip; }
  }
  const raw = JSON.stringify(payload);
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Attendix-Signature': await signature(org.gemeinde_app_key_hash, Math.floor(Date.now() / 1000), raw),
      },
      body: raw,
    });
  } catch (err) {
    console.error('gemeinde-app-chat: request failed', err);
    return json({ error: 'unreachable' }, 502);
  } finally {
    if (printPath) { await supabase.storage.from(PRINT_BUCKET).remove([printPath]); }
  }
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = answer?.error?.message ?? answer?.detail ?? null;
    if (answer?.error?.code === 'attendix_kein_konto') { return json({ error: 'no_account', message }, 403); }
    if (response.status === 404 && action === 'chats') { return json({ linked: false, chats: [], message }); }
    return json({ error: 'failed', message }, response.status === 403 ? 403 : response.status === 404 ? 404 : 502);
  }
  return json(action === 'chats' || action === 'printers' ? { linked: true, ...answer } : answer);
});
