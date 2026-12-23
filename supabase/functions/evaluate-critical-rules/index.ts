// supabase/functions/evaluate-critical-rules/index.ts
// Deploy: supabase functions deploy evaluate-critical-rules
// Cron-Trigger in Supabase Dashboard: 0 6 * * * (täglich um 6 Uhr)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendPushToUser } from '../_shared/send-push.ts'
import { logNotification } from '../_shared/log-notification.ts'
import { normalizeLang, t } from '../_shared/i18n.ts'
import { dropArchived } from '../_shared/archived.ts'
import { effectiveStart, loadStart, rulePeriodStart, sinceTypeIds } from './period.ts'
import { wantsTopic } from '../_shared/notification-topics.ts'

// Enums matching the frontend
enum AttendanceStatus {
  Neutral = 0,
  Present = 1,
  Excused = 2,
  Late = 3,
  Absent = 4,
  LateExcused = 5,
}

enum CriticalRuleThresholdType {
  COUNT = 'count',
  PERCENTAGE = 'percentage',
}

enum CriticalRuleOperator {
  AND = 'AND',
  OR = 'OR',
}

enum CriticalRulePeriodType {
  DAYS = 'days',
  SEASON = 'season',
  ALL_TIME = 'all',
}

interface CriticalRule {
  id: string;
  name?: string;
  attendance_type_ids: string[];
  statuses: AttendanceStatus[];
  threshold_type: CriticalRuleThresholdType;
  threshold_value: number;
  period_type?: CriticalRulePeriodType;
  period_days?: number;
  /// "Seit dem letzten Termin dieser Art(en)", see period.ts.
  since_type_ids?: string[] | null;
  operator: CriticalRuleOperator;
}

interface Tenant {
  id: number;
  critical_rules: CriticalRule[] | null;
  seasonStart: string | null;
}

interface Player {
  id: number;
  tenantId: number;
  firstName: string | null;
  lastName: string | null;
  isCritical: boolean;
  lastSolve: string | null;
  left: string | null;
}

interface NotificationConfig {
  id: string;
  enabled: boolean;
  telegram_chat_id: string | null;
  push_enabled: boolean | null;
  criticals: boolean | null;
  enabled_tenants: number[] | null;
  push_and_telegram?: boolean | null;
  language?: string | null;
}

interface PersonAttendance {
  id: string;
  person_id: number;
  status: AttendanceStatus;
  attendance: {
    id: number;
    date: string;
    type_id: string | null;
  };
}

Deno.serve(async (req) => {
  try {
    // Verify this is a cron job or authorized request
    const authHeader = req.headers.get('Authorization');
    if (!authHeader && req.method !== 'POST') {
      return new Response('Unauthorized', { status: 401 });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // The app calls this right after saving the rules of one group, with
    // { tenantId }: then only that group is evaluated (a few hundred ms
    // instead of all groups), and only for its leaders. The daily cron
    // sends no tenantId and evaluates every group.
    const body = req.method === 'POST' ? await req.json().catch(() => null) : null;
    const scopedTenantId = Number(body?.tenantId) > 0 ? Number(body.tenantId) : null;
    if (scopedTenantId !== null) {
      const allowed = await isLeaderOf(supabaseUrl, supabase, authHeader, scopedTenantId);
      if (!allowed) {
        return new Response(JSON.stringify({ success: false, error: 'Forbidden' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    const startedAt = Date.now();
    console.log(`[evaluate-critical-rules] start now=${new Date().toISOString()} tenant=${scopedTenantId ?? 'all'}`);

    // 1. Fetch all tenants with critical_rules
    let tenantsQuery = supabase
      .from('tenants')
      .select('id, critical_rules, seasonStart')
      .not('critical_rules', 'is', null);
    if (scopedTenantId !== null) tenantsQuery = tenantsQuery.eq('id', scopedTenantId);
    const { data: tenants, error: tenantsError } = await tenantsQuery;

    if (tenantsError) throw tenantsError;

    console.log(`[evaluate-critical-rules] tenants with critical_rules=${tenants?.length ?? 0}`);

    const results: { tenantId: number; playersUpdated: number }[] = [];

    for (const tenant of (tenants as Tenant[]) || []) {
      if (!tenant.critical_rules || tenant.critical_rules.length === 0) continue;

      // 2. Fetch active players for this tenant
      // Explicit range so PostgREST's default 1000-row cap can't silently
      // drop players from large tenants. 5000 is well above any plausible
      // single-tenant active roster today; if a tenant ever approaches it,
      // switch to pagination/RPC.
      const { data: players, error: playersError } = await supabase
        .from('player')
        .select('id, tenantId, firstName, lastName, isCritical, lastSolve, left')
        .eq('tenantId', tenant.id)
        .is('left', null) // Only active players
        .range(0, 4999);

      if (playersError) throw playersError;

      const playerCount = players?.length ?? 0;
      if (playerCount >= 4900) {
        console.warn(`[evaluate-critical-rules] tenant=${tenant.id} player count=${playerCount} approaching the 5000-row range cap; consider raising the cap or switching to RPC`);
      }

      // 3. Calculate the date range we need: the earliest start of any rule.
      const now = new Date();
      const sinceStarts = await loadSinceStarts(supabase, tenant.id, tenant.critical_rules, now);
      const ruleStarts = new Map<string, Date | null>();
      for (const rule of tenant.critical_rules) {
        ruleStarts.set(rule.id, rulePeriodStart(rule, {
          now,
          seasonStart: tenant.seasonStart,
          sinceStart: sinceStarts.get(rule.id) ?? null,
        }));
      }
      const startDate = loadStart([...ruleStarts.values()]);

      // 4. Fetch all person_attendances for this tenant in the period.
      // Uses an RPC (server-side join + filter) so the result isn't subject
      // to PostgREST's 1000-row cap and to avoid join-filter ordering quirks
      // where rows can be truncated before the joined-table filter applies.
      // SQL: supabase/sql/add_evaluate_critical_rules_attendances.sql
      const { data: attendances, error: attError } = await supabase
        .rpc('evaluate_critical_rules_attendances', {
          p_tenant_id: tenant.id,
          p_start: startDate.toISOString(),
          p_end: now.toISOString(),
        });

      if (attError) throw attError;

      console.log(`[evaluate-critical-rules] tenant=${tenant.id} players=${playerCount} attendanceRows=${attendances?.length ?? 0} window=[${startDate.toISOString()}..${now.toISOString()})`);

      // Group attendances by player. The RPC returns a flat shape
      // (attendance_id, attendance_date, attendance_type_id) — re-nest under
      // `attendance` so the downstream rule evaluator keeps its current
      // PersonAttendance.attendance.{date,type_id} expectations.
      const attendancesByPlayer = new Map<number, PersonAttendance[]>();
      for (const row of (attendances as Array<{
        id: string;
        person_id: number;
        status: number;
        attendance_id: number;
        attendance_date: string;
        attendance_type_id: string;
      }>) || []) {
        const att: PersonAttendance = {
          id: row.id,
          person_id: row.person_id,
          status: row.status,
          attendance: {
            id: row.attendance_id,
            date: row.attendance_date,
            type_id: row.attendance_type_id,
            tenantId: tenant.id,
          },
        } as PersonAttendance;
        if (!attendancesByPlayer.has(att.person_id)) {
          attendancesByPlayer.set(att.person_id, []);
        }
        attendancesByPlayer.get(att.person_id)!.push(att);
      }

      let playersUpdated = 0;
      const newCriticalPlayers: Player[] = [];

      // 5. Evaluate rules for each player
      for (const player of (players as Player[]) || []) {
        const playerAttendances = attendancesByPlayer.get(player.id) || [];

        const isCritical = evaluateRules(
          tenant.critical_rules,
          playerAttendances,
          player.lastSolve,
          ruleStarts,
          now
        );

        // Only update if status changed
        if (isCritical !== player.isCritical) {
          // Fetch current history to append to it
          const { data: playerData, error: fetchError } = await supabase
            .from('player')
            .select('history')
            .eq('id', player.id)
            .single();

          const currentHistory: unknown[] = (!fetchError && playerData?.history) ? playerData.history : [];

          const updatedHistory = isCritical
            ? [...currentHistory, { date: new Date().toISOString(), text: '', type: 'CRITICAL_PERSON' }]
            : currentHistory;

          const { error: updateError } = await supabase
            .from('player')
            .update({ isCritical, history: updatedHistory })
            .eq('id', player.id);

          if (updateError) {
            console.error(`[evaluate-critical-rules] tenant=${tenant.id} failed to update player ${player.id}:`, updateError);
          } else {
            playersUpdated++;
            // Track newly critical players for notifications
            if (isCritical) {
              newCriticalPlayers.push(player);
            }
          }
        }
      }

      console.log(`[evaluate-critical-rules] tenant=${tenant.id} playersUpdated=${playersUpdated} newCritical=${newCriticalPlayers.length}`);

      // 6. Send Telegram notifications for new critical players
      if (newCriticalPlayers.length > 0) {
        await sendCriticalNotifications(supabase, tenant.id, newCriticalPlayers);
      }

      results.push({ tenantId: tenant.id, playersUpdated });
    }

    const totalUpdated = results.reduce((s, r) => s + r.playersUpdated, 0);
    console.log(`[evaluate-critical-rules] done tenants=${results.length} totalPlayersUpdated=${totalUpdated} elapsedMs=${Date.now() - startedAt}`);

    return new Response(
      JSON.stringify({
        success: true,
        tenantsProcessed: tenants?.length || 0,
        results
      }),
      { headers: { 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('[evaluate-critical-rules] fatal:', error);
    return new Response(
      JSON.stringify({ success: false, error: (error as Error).message }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
});

/**
 * Whether the caller of a { tenantId } request is a leader (admin or
 * responsible) of that group, or an internal call with the service role key.
 */
async function isLeaderOf(
  supabaseUrl: string,
  admin: ReturnType<typeof createClient>,
  authHeader: string | null,
  tenantId: number
): Promise<boolean> {
  if (!authHeader) return false;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (serviceKey && authHeader === `Bearer ${serviceKey}`) return true;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return false;
  const { data: membership } = await admin
    .from('tenantUsers')
    .select('role')
    .eq('tenantId', tenantId)
    .eq('userId', userData.user.id)
    .in('role', [1, 5]) // ADMIN, RESPONSIBLE
    .limit(1)
    .maybeSingle();
  return !!membership;
}

/**
 * Date of the newest past Termin of each "seit dem letzten …" rule's types.
 */
async function loadSinceStarts(
  supabase: ReturnType<typeof createClient>,
  tenantId: number,
  rules: CriticalRule[],
  now: Date
): Promise<Map<string, Date | null>> {
  const result = new Map<string, Date | null>();
  for (const rule of rules) {
    const typeIds = sinceTypeIds(rule);
    if (!typeIds) continue;
    const { data, error } = await supabase
      .from('attendance')
      .select('date')
      .eq('tenantId', tenantId)
      .in('type_id', typeIds)
      .lte('date', now.toISOString())
      .order('date', { ascending: false })
      .limit(1);
    if (error) {
      console.error(`[evaluate-critical-rules] tenant=${tenantId} rule=${rule.id} since lookup failed:`, error);
    }
    const date = data?.[0]?.date;
    result.set(rule.id, date ? new Date(date) : null);
  }
  return result;
}

/**
 * Evaluate all rules for a player's attendances
 */
function evaluateRules(
  rules: CriticalRule[],
  attendances: PersonAttendance[],
  lastSolve: string | null,
  ruleStarts: Map<string, Date | null>,
  now: Date
): boolean {
  if (rules.length === 0) return false;

  // Separate AND and OR rules
  const andRules = rules.filter(r => r.operator === CriticalRuleOperator.AND);
  const orRules = rules.filter(r => r.operator === CriticalRuleOperator.OR);
  const evaluate = (rule: CriticalRule) =>
    evaluateSingleRule(rule, attendances, effectiveStart(ruleStarts.get(rule.id) ?? null, lastSolve), now);

  // OR rules: any one matching = critical; AND rules: all must match.
  const orResult = orRules.length > 0 ? orRules.some(evaluate) : false;
  const andResult = andRules.length > 0 ? andRules.every(evaluate) : false;

  return orResult || andResult;
}

/**
 * Evaluate a single rule against attendances after [periodStart] (exclusive,
 * null = all time).
 */
function evaluateSingleRule(
  rule: CriticalRule,
  attendances: PersonAttendance[],
  periodStart: Date | null,
  now: Date
): boolean {
  // Filter attendances by period and attendance type
  const relevantAttendances = attendances.filter(att => {
    const attDate = new Date(att.attendance.date);

    // Must be before now
    if (attDate > now) return false;

    // Must be after period start (if set)
    if (periodStart && attDate <= periodStart) return false;

    // If specific attendance types are defined, filter by them
    if (rule.attendance_type_ids.length > 0) {
      return rule.attendance_type_ids.includes(att.attendance.type_id || '');
    }

    return true; // All types if none specified
  });

  // Count matching statuses
  const matchingCount = relevantAttendances.filter(att =>
    rule.statuses.includes(att.status)
  ).length;

  const totalCount = relevantAttendances.length;

  if (rule.threshold_type === CriticalRuleThresholdType.COUNT) {
    // e.g., 3 or more absences
    return matchingCount >= rule.threshold_value;
  } else {
    // Percentage: e.g., 20% or more
    if (totalCount === 0) return false;
    const percentage = (matchingCount / totalCount) * 100;
    return percentage >= rule.threshold_value;
  }
}

/**
 * Send Telegram notifications for new critical players
 */
async function sendCriticalNotifications(
  supabase: ReturnType<typeof createClient>,
  tenantId: number,
  newCriticalPlayers: Player[]
): Promise<void> {
  // Role constants matching the frontend
  const ROLE_ADMIN = 1;
  const ROLE_RESPONSIBLE = 5;

  try {
    // Get tenant name for the notification
    const { data: tenant } = await supabase
      .from('tenants')
      .select('longName, shortName')
      .eq('id', tenantId)
      .single();

    const tenantName = tenant?.longName || tenant?.shortName || `Instanz ${tenantId}`;

    // Find users who have ADMIN or RESPONSIBLE role in this tenant
    const { data: tenantUsers, error: tuError } = await supabase
      .from('tenantUsers')
      .select('userId, role')
      .eq('tenantId', tenantId)
      .in('role', [ROLE_ADMIN, ROLE_RESPONSIBLE]);

    if (tuError) {
      console.error('Error fetching tenantUsers:', tuError);
      return;
    }

    // Archived leaders (player.left) get nothing.
    const authorizedUserIds = await dropArchived(supabase, tenantId, [...new Set((tenantUsers || []).map(tu => tu.userId))]);
    if (authorizedUserIds.length === 0) return;

    // Find users who have criticals notifications enabled
    const { data: notifications, error: notifError } = await supabase
      .from('notifications')
      // `*` and no criticals filter: a group may have its own switch
      // (tenant_settings, possibly not migrated yet).
      .select('*')
      .eq('enabled', true)
      .in('id', authorizedUserIds);

    if (notifError) {
      console.error('Error fetching notifications:', notifError);
      return;
    }

    // Filter users who have at least one channel and this tenant enabled
    const eligibleNotifications = (notifications as NotificationConfig[])?.filter(n => {
      const hasChannel = n.telegram_chat_id || n.push_enabled;
      if (!hasChannel) return false;
      if (!wantsTopic(n, tenantId, 'criticals', (n as { criticals?: boolean | null }).criticals === true)) return false;
      if (!n.enabled_tenants || n.enabled_tenants.length === 0) return true;
      return n.enabled_tenants.includes(tenantId);
    }) || [];

    if (eligibleNotifications.length === 0) return;

    // Build the message
    const playerNames = newCriticalPlayers
      .map(p => `• ${p.firstName || ''} ${p.lastName || ''}`.trim())
      .join('\n');

    const url = `https://attendix.de/tabs/list?tenantId=${tenantId}`;
    const count = newCriticalPlayers.length;

    // Send Telegram messages
    const telegramToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!telegramToken) {
      console.error('TELEGRAM_BOT_TOKEN not configured');
    }

    for (const notif of eligibleNotifications) {
      const parallelMode = !!notif.push_and_telegram && !!notif.push_enabled && !!notif.telegram_chat_id;
      const lang = normalizeLang(notif.language);
      const notifTitle = t(lang, 'criticals.title', { tenant: tenantName });
      const notifBody = t(lang, 'criticals.body', { count });
      const message = `*${notifTitle}*\n\n${notifBody}:\n\n${playerNames}\n\n[${t(lang, 'criticals.open')}](${url})`;

      let pushSent = 0;
      let telegramSent = false;

      if (notif.push_enabled) {
        try {
          pushSent = await sendPushToUser(supabase, notif.id, {
            title: notifTitle,
            body: notifBody,
            data: { type: 'criticals', tenantId: String(tenantId) },
          });
        } catch (err) {
          console.error(`Error sending push to ${notif.id}:`, err);
        }
      }

      if (notif.telegram_chat_id && telegramToken && (parallelMode || pushSent === 0)) {
        try {
          const response = await fetch(
            `https://api.telegram.org/bot${telegramToken}/sendMessage`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: notif.telegram_chat_id, text: message, parse_mode: 'Markdown' }),
            }
          );
          if (!response.ok) {
            console.error(`Failed to send Telegram to ${notif.telegram_chat_id}:`, await response.text());
          } else {
            telegramSent = true;
          }
        } catch (err) {
          console.error(`Error sending Telegram to ${notif.telegram_chat_id}:`, err);
        }
      }

      if (pushSent > 0 || telegramSent) {
        const channels: string[] = [];
        if (pushSent > 0) channels.push('push');
        if (telegramSent) channels.push('telegram');
        await logNotification(supabase, {
          userId: notif.id,
          tenantId,
          type: 'criticals',
          title: notifTitle,
          body: notifBody,
          channels,
          data: { type: 'criticals', tenantId: String(tenantId) },
        });
      }
    }
  } catch (error) {
    console.error('Error in sendCriticalNotifications:', error);
  }
}
