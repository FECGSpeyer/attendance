// quick-processor: notification to the Admins/Verantwortliche of a group when a
// member signs in or out, changes a note or pauses themselves.
//
// Taken over from FECGSpeyer/attendance (state a6099c6) to add the caller and
// tenant checks; the request handling and its rules are in handler.ts (tests:
// handler.test.ts, `node --experimental-strip-types --test …`).
//
// Callers: the apps with the user's session (supabase.functions.invoke) and,
// with the service role key, fecg-bridge and _shared/self-status.ts.
//
// Needs supabase/sql/quick_processor.sql (cooldown, run it first) and the
// `_shared` modules of FECGSpeyer/attendance, so it is still deployed from
// there: copy index.ts + handler.ts to supabase/functions/quick-processor/
// there, then `supabase functions deploy quick-processor` (see the PR).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendPushToUser } from '../_shared/send-push.ts';
import { logNotification } from '../_shared/log-notification.ts';
import { formatDate, normalizeLang, t } from '../_shared/i18n.ts';
import {
  handleRequest,
  LEAD_ROLES,
  normalizeId,
  type Deps,
  type MemberPlayerRow,
  type NotificationConfig,
  type ParentRow,
  type PersonAttendanceRow,
  type PlayerRow,
  type Store,
  type TenantUserRow,
} from './handler.ts';

const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const supabase = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
// _shared imports supabase-js from esm.sh, this file from npm: same client.
const sharedClient = supabase as unknown as Parameters<typeof sendPushToUser>[0];
const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN');

// New push format (test): only for the user ids in PUSH_V2_USERS (comma-separated).
const PUSH_V2_USERS = new Set(
  (Deno.env.get('PUSH_V2_USERS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
);

/// One notification per stored change within 30 minutes (longer than the
/// freshness window), 60 per account and hour.
const COOLDOWN_SECONDS = 30 * 60;
const USER_HOUR_LIMIT = 60;
/// A slow Telegram API must not hold the function (and the other recipients).
const TELEGRAM_TIMEOUT_MS = 10_000;

/// `.in()` over many UUIDs makes the PostgREST URL too long: chunks of 100.
const ID_CHUNK = 100;
const chunks = <T>(list: T[]): T[][] => {
  const result: T[][] = [];
  for (let i = 0; i < list.length; i += ID_CHUNK) result.push(list.slice(i, i + ID_CHUNK));
  return result;
};

/// Throws the PostgREST error (handler.ts answers with a code only).
function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

/// PostgREST returns at most `max_rows` (1000) rows per request, without an
/// error: [page] (with a stable .order()) is read page by page until a page
/// comes back empty, whatever the server's cap is.
const PAGE_SIZE = 1000;
const MAX_ROWS = 50_000;
async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const res = await page(rows.length, rows.length + PAGE_SIZE - 1);
    // An offset past the last row (PGRST103, only with a known count) is
    // the end of the data, too.
    if ((res.error as { code?: string } | null)?.code === 'PGRST103') return rows;
    const data = check(res) ?? [];
    if (!data.length) return rows;
    rows.push(...data);
    if (rows.length >= MAX_ROWS) throw new Error('too many rows');
  }
}

const store: Store = {
  async personAttendance(id) {
    return check(await supabase
      .from('person_attendances')
      .select('id, status, notes, changed_at, attendance_id, attendance:attendance_id(id, tenantId, date, type, typeInfo, archived, tenant:tenantId(id, longName)), person:person_id(id, tenantId, appId, parent_id, firstName, lastName, left, pending)')
      .eq('id', id)
      .maybeSingle()) as PersonAttendanceRow | null;
  },
  async player(id, tenantId) {
    return check(await supabase
      .from('player')
      .select('id, tenantId, appId, firstName, lastName, paused, paused_until, left, pending, history')
      .eq('id', id)
      .eq('tenantId', tenantId)
      .maybeSingle()) as PlayerRow | null;
  },
  async tenantName(tenantId) {
    const row = check(await supabase
      .from('tenants')
      .select('longName')
      .eq('id', tenantId)
      .maybeSingle()) as { longName: string | null } | null;
    return row ? row.longName ?? '' : null;
  },
  async tenantUsers(userId, tenantId) {
    return (check(await supabase
      .from('tenantUsers')
      .select('userId, tenantId, role, parent_id')
      .eq('userId', userId)
      .eq('tenantId', tenantId)
      .range(0, 99)) ?? []) as TenantUserRow[];
  },
  async leadTenantUsers(tenantId) {
    return await allRows<TenantUserRow>((from, to) => supabase
      .from('tenantUsers')
      .select('userId, tenantId, role')
      .eq('tenantId', tenantId)
      .in('role', LEAD_ROLES)
      .order('userId')
      .order('role')
      .range(from, to));
  },
  async linkedPlayers(tenantId) {
    return await allRows<MemberPlayerRow>((from, to) => supabase
      .from('player')
      .select('appId, tenantId, left')
      .eq('tenantId', tenantId)
      .not('appId', 'is', null)
      .order('id')
      .range(from, to));
  },
  async notificationConfigs(userIds) {
    const rows: NotificationConfig[] = [];
    for (const chunk of chunks(userIds)) {
      rows.push(...await allRows<NotificationConfig>((from, to) => supabase
        .from('notifications')
        .select('id, enabled, telegram_chat_id, signins, signouts, enabled_tenants, push_enabled, push_and_telegram, language')
        .in('id', chunk)
        .order('id')
        .range(from, to)));
    }
    return rows;
  },
  async attendanceTypeName(attendanceId, tenantId) {
    const row = check(await supabase
      .from('attendance')
      .select('attType:type_id(name, hide_name)')
      .eq('id', attendanceId)
      .eq('tenantId', tenantId)
      .maybeSingle()) as { attType?: { name?: string | null; hide_name?: boolean | null } | null } | null;
    const at = row?.attType;
    return at && !at.hide_name && at.name ? String(at.name) : '';
  },
  async parent(id, tenantId) {
    return check(await supabase
      .from('parents')
      .select('id, tenantId, appId')
      .eq('id', id)
      .eq('tenantId', tenantId)
      .maybeSingle()) as ParentRow | null;
  },
  async selfPauseAllowed(tenantId) {
    // Both apps read the permission of the Spieler role (2).
    const row = check(await supabase
      .from('tenant_role_permissions')
      .select('player_self_pause')
      .eq('tenant_id', tenantId)
      .eq('role', 2)
      .limit(1)
      .maybeSingle()) as { player_self_pause?: boolean | null } | null;
    return row?.player_self_pause === true;
  },
  async take(key, userId) {
    // supabase/sql/quick_processor.sql; an error refuses the call (500).
    const allowed = check(await supabase.rpc('quick_processor_take', {
      p_key: key,
      p_user_id: userId,
      p_cooldown_seconds: COOLDOWN_SECONDS,
      p_user_hour_limit: USER_HOUR_LIMIT,
    }));
    return allowed === true;
  },
  async membershipCounts(userIds) {
    // Only the number of groups of the recipients themselves (subtitle).
    const counts = new Map<string, number>();
    for (const chunk of chunks(userIds)) {
      const data = await allRows<{ userId: string }>((from, to) => supabase
        .from('tenantUsers')
        .select('userId')
        .in('userId', chunk)
        .order('userId')
        .order('tenantId')
        .range(from, to));
      // The same spelling of the ids as the recipients (normalizeId).
      for (const row of data) {
        const id = normalizeId(row.userId);
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return counts;
  },
};

const deps: Deps = {
  serviceRoleKey: SERVICE_ROLE_KEY,
  async userIdForToken(token) {
    // Verified by the Auth server: the anon key or an expired/forged JWT fails.
    const { data, error } = await supabase.auth.getUser(token);
    return error ? null : data.user?.id ?? null;
  },
  store,
  sendPush: (userId, payload) => sendPushToUser(sharedClient, userId, payload),
  async sendTelegram(chatId, text) {
    if (!TELEGRAM_BOT_TOKEN) return false;
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'markdown' }),
      signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
    });
    await res.body?.cancel();
    return res.ok;
  },
  logNotification: (entry) => logNotification(sharedClient, entry),
  i18n: { t, formatDate, normalizeLang },
  pushV2Users: PUSH_V2_USERS,
  log: (message) => console.log(message),
};

Deno.serve((req) => handleRequest(req, deps));
