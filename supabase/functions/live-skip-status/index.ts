// supabase/functions/live-skip-status/index.ts
// Deploys automatically with the other functions (.github/workflows/deploy-functions.yml).
//
// Does the Gemeinde App show this user's Live Activities (2026-12-22)? The app starts
// Live Activities on the device too (sync loop), not only live-activity-tick by push.
// Both must leave out the plans the Gemeinde App shows, or they appear twice.
//
// POST { tenantId }  (user JWT)
//   -> { orgPlans: boolean, groupPlans: boolean }
//      orgPlans:   ORG plans of this tenant's organisation are shown in the Gemeinde App
//      groupPlans: plans of this ensemble are shown there (only its leaders get those)
//
// Same rule as live-activity-tick: a person in gemeinde_app_live_skip of the
// organisation skips ORG plans; for plans of a single ensemble only if the
// account is Admin or Verantwortlich there (LEADER_ROLES).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const LEADER_ROLES = [1, 5];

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') { return new Response('ok', { headers: CORS }); }
  if (req.method !== 'POST') { return json({ error: 'method_not_allowed' }, 405); }

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = jwt ? await supabase.auth.getUser(jwt) : { data: null };
  const userId = auth?.user?.id;
  if (!userId) { return json({ error: 'unauthorized' }, 401); }

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const tenantId = Number(body?.tenantId);
  if (!Number.isInteger(tenantId)) { return json({ error: 'invalid_request' }, 400); }
  const none = { orgPlans: false, groupPlans: false };

  const { data: tu } = await supabase.from('tenantUsers').select('role')
    .eq('tenantId', tenantId).eq('userId', userId).maybeSingle();
  if (!tu) { return json(none); }

  const { data: link } = await supabase.from('tenant_group_tenants').select('tenant_group')
    .eq('tenant_id', tenantId).limit(1).maybeSingle();
  if (!link?.tenant_group) { return json(none); }

  // Every person of this account in the organisation (the Gemeinde App may report any of them)
  const { data: tenants } = await supabase.from('tenant_group_tenants').select('tenant_id')
    .eq('tenant_group', link.tenant_group);
  const tenantIds = (tenants ?? []).map((t: any) => Number(t.tenant_id));
  const { data: persons } = await supabase.from('player').select('id')
    .eq('appId', userId).in('tenantId', tenantIds.length ? tenantIds : [tenantId]);
  const personIds = (persons ?? []).map((p: any) => Number(p.id));
  if (!personIds.length) { return json(none); }

  const { data: skip } = await supabase.from('gemeinde_app_live_skip').select('person_id')
    .eq('org_id', link.tenant_group).in('person_id', personIds).limit(1);
  const skipped = (skip ?? []).length > 0;
  return json({ orgPlans: skipped, groupPlans: skipped && LEADER_ROLES.includes(Number(tu.role)) });
});
