// Caller, tenant and status checks of quick-processor (handler.ts).
// Run: node --experimental-strip-types --test supabase/functions/quick-processor/handler.test.ts
//  or: deno test supabase/functions/quick-processor/handler.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeLeadIds,
  handleRequest,
  isFresh,
  latestPause,
  pauseReasonOf,
  rowTenant,
  safeEqual,
  selectRecipients,
  statusMatchesType,
  titleLine,
  type Deps,
  type FeedEntry,
  type MemberPlayerRow,
  type NotificationConfig,
  type ParentRow,
  type PersonAttendanceRow,
  type PlayerRow,
  type PushPayload,
  type TenantUserRow,
} from './handler.ts';

const SERVICE_KEY = 'service-role-secret';
const TENANT_A = 10;
const TENANT_B = 20;
const ADMIN = 1;
const PLAYER = 2;
const RESPONSIBLE = 5;
const PARENT = 6;
const APPLICANT = 7;
const NO_ROLE = 99;

const NOW = Date.parse('2026-12-14T12:00:00Z');
const JUST_NOW = '2026-12-14T11:59:00.000Z';
const LONG_AGO = '2026-11-01T10:00:00.000Z';

// Users: token = "jwt-<userId>".
const MEMBER_A = 'aaaaaaaa-0000-4000-8000-000000000009';
const OTHER_A = 'aaaaaaaa-0000-4000-8000-000000000011';
const PARENT_A = 'aaaaaaaa-0000-4000-8000-000000000013';
const LEAD_A = 'aaaaaaaa-0000-4000-8000-000000000007';
const ARCHIVED_LEAD_A = 'aaaaaaaa-0000-4000-8000-000000000003';
const REACTIVATED_LEAD_A = 'aaaaaaaa-0000-4000-8000-000000000014';
const LEAD_B = 'aaaaaaaa-0000-4000-8000-000000000008';
const ADMIN_A_ONLY = 'aaaaaaaa-0000-4000-8000-000000000002'; // non-playing Admin of A
const ADMIN_A_MEMBER_B = 'aaaaaaaa-0000-4000-8000-000000000001'; // Admin in A, plain member in B
const LEADS_A = [ADMIN_A_ONLY, ADMIN_A_MEMBER_B, LEAD_A, REACTIVATED_LEAD_A].sort();
const LEADS_B = [LEAD_B];

/// person_attendances ids are UUIDs.
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PA = {
  own: uuid(1), // MEMBER_A, Entschuldigt
  other: uuid(2), // OTHER_A
  child: uuid(3), // child 1 of PARENT_A (parent 77)
  otherChild: uuid(4), // child of parent 78
  b: uuid(5), // member of B
  mixed: uuid(6), // person of B in a Termin of A
  ownPresent: uuid(7), // MEMBER_A, Anwesend
  child2: uuid(8), // child 2 of PARENT_A
  childInB: uuid(9), // child 1 again, its row in group B (parent 77 is of A)
  adminInB: uuid(10), // ADMIN_A_MEMBER_B as a member of B
  unknown: uuid(999),
};

interface World {
  personAttendances: PersonAttendanceRow[];
  players: PlayerRow[];
  tenants: { id: number; longName: string | null }[];
  tenantUsers: TenantUserRow[];
  parents: ParentRow[];
  selfPause: Map<number, boolean>;
  notifications: NotificationConfig[];
}

const pa = (
  id: string,
  status: number,
  notes: string,
  person: { id: number; tenantId: number; appId: string | null; parent_id?: number | null; firstName?: string },
  attendanceTenant = person.tenantId,
): PersonAttendanceRow => ({
  id,
  status,
  notes,
  changed_at: JUST_NOW,
  attendance_id: 500,
  attendance: {
    id: 500,
    tenantId: attendanceTenant,
    date: '2026-12-20',
    type: 'uebung',
    typeInfo: null,
    archived: false,
    tenant: { id: attendanceTenant, longName: `Gruppe ${attendanceTenant}` },
  },
  person: {
    id: person.id,
    tenantId: person.tenantId,
    appId: person.appId,
    parent_id: person.parent_id ?? null,
    firstName: person.firstName ?? 'Max',
    lastName: 'Muster',
    left: null,
    pending: false,
  },
});

const config = (id: string, extra: Partial<NotificationConfig> = {}): NotificationConfig => ({
  id,
  enabled: true,
  telegram_chat_id: `chat-${id}`,
  signins: true,
  signouts: true,
  enabled_tenants: null,
  push_enabled: true,
  push_and_telegram: false,
  language: 'de',
  ...extra,
});

const player = (p: Partial<PlayerRow> & { id: number; tenantId: number; appId: string | null }): PlayerRow => ({
  firstName: 'X',
  lastName: 'Y',
  paused: false,
  paused_until: null,
  left: null,
  pending: false,
  history: [],
  ...p,
});

function world(): World {
  return {
    personAttendances: [
      pa(PA.own, 2, 'Krank', { id: 1, tenantId: TENANT_A, appId: MEMBER_A }),
      pa(PA.other, 2, 'Urlaub', { id: 2, tenantId: TENANT_A, appId: OTHER_A }),
      pa(PA.child, 2, 'Schule', { id: 3, tenantId: TENANT_A, appId: null, parent_id: 77, firstName: 'Kind1' }),
      pa(PA.otherChild, 2, 'Schule', { id: 4, tenantId: TENANT_A, appId: null, parent_id: 78 }),
      pa(PA.b, 2, 'Geheim B', { id: 5, tenantId: TENANT_B, appId: 'aaaaaaaa-0000-4000-8000-000000000010', firstName: 'Bertha' }),
      pa(PA.mixed, 2, 'x', { id: 6, tenantId: TENANT_B, appId: MEMBER_A }, TENANT_A),
      pa(PA.ownPresent, 1, 'Komme später rein', { id: 1, tenantId: TENANT_A, appId: MEMBER_A }),
      pa(PA.child2, 5, 'Arzt', { id: 8, tenantId: TENANT_A, appId: null, parent_id: 77, firstName: 'Kind2' }),
      pa(PA.childInB, 2, 'Schule', { id: 9, tenantId: TENANT_B, appId: null, parent_id: 77, firstName: 'Kind1' }),
      pa(PA.adminInB, 2, 'Termin', { id: 10, tenantId: TENANT_B, appId: ADMIN_A_MEMBER_B, firstName: 'Ada' }),
    ],
    players: [
      player({
        id: 1, tenantId: TENANT_A, appId: MEMBER_A, firstName: 'Max', lastName: 'Muster', paused: true, paused_until: '2027-01-31',
        history: [
          { date: '2026-01-01T10:00:00.000Z', text: 'Alte Pause', type: 1 },
          { date: '2026-12-14T11:58:00.000Z', text: 'Studium (bis 31.01.2027)', type: 1 },
          { date: '2026-12-14T11:59:00.000Z', text: 'Notiz', type: 5 },
        ],
      }),
      player({ id: 2, tenantId: TENANT_A, appId: OTHER_A, paused: true, history: [{ date: JUST_NOW, text: 'x', type: 1 }] }),
      player({ id: 5, tenantId: TENANT_B, appId: 'aaaaaaaa-0000-4000-8000-000000000010', firstName: 'Bertha', lastName: 'Fremd', paused: true, history: [{ date: JUST_NOW, text: 'x', type: 1 }] }),
      player({ id: 7, tenantId: TENANT_A, appId: MEMBER_A, paused: false }),
      player({ id: 11, tenantId: TENANT_B, appId: ADMIN_A_MEMBER_B, firstName: 'Ada', lastName: 'Admin', paused: true, history: [{ date: JUST_NOW, text: 'Reise', type: 1 }] }),
      // leads of A with player rows
      player({ id: 20, tenantId: TENANT_A, appId: LEAD_A }),
      player({ id: 21, tenantId: TENANT_A, appId: ARCHIVED_LEAD_A, left: '2026-01-01' }),
      player({ id: 22, tenantId: TENANT_A, appId: REACTIVATED_LEAD_A, left: '2025-01-01' }),
      player({ id: 23, tenantId: TENANT_A, appId: REACTIVATED_LEAD_A }),
      player({ id: 24, tenantId: TENANT_A, appId: ADMIN_A_MEMBER_B }),
    ],
    tenants: [
      { id: TENANT_A, longName: 'Gruppe 10' },
      { id: TENANT_B, longName: 'Gruppe 20' },
    ],
    tenantUsers: [
      { userId: MEMBER_A, tenantId: TENANT_A, role: PLAYER },
      { userId: OTHER_A, tenantId: TENANT_A, role: PLAYER },
      { userId: PARENT_A, tenantId: TENANT_A, role: PARENT, parent_id: 77 },
      // the same parent id in another tenant does not count in A
      { userId: 'aaaaaaaa-0000-4000-8000-000000000005', tenantId: TENANT_B, role: PARENT, parent_id: 77 },
      { userId: LEAD_A, tenantId: TENANT_A, role: RESPONSIBLE },
      { userId: ARCHIVED_LEAD_A, tenantId: TENANT_A, role: RESPONSIBLE },
      { userId: REACTIVATED_LEAD_A, tenantId: TENANT_A, role: ADMIN },
      { userId: ADMIN_A_ONLY, tenantId: TENANT_A, role: ADMIN },
      { userId: ADMIN_A_MEMBER_B, tenantId: TENANT_A, role: ADMIN },
      { userId: ADMIN_A_MEMBER_B, tenantId: TENANT_B, role: PLAYER },
      { userId: LEAD_B, tenantId: TENANT_B, role: ADMIN },
      { userId: 'aaaaaaaa-0000-4000-8000-000000000010', tenantId: TENANT_B, role: PLAYER },
    ],
    parents: [
      { id: 77, tenantId: TENANT_A, appId: PARENT_A },
      { id: 78, tenantId: TENANT_A, appId: 'aaaaaaaa-0000-4000-8000-000000000012' },
    ],
    selfPause: new Map([[TENANT_A, true], [TENANT_B, true]]),
    notifications: [
      MEMBER_A, OTHER_A, PARENT_A, LEAD_A, ARCHIVED_LEAD_A, REACTIVATED_LEAD_A, ADMIN_A_ONLY, ADMIN_A_MEMBER_B, LEAD_B, 'aaaaaaaa-0000-4000-8000-000000000010',
    ].map((id) => config(id)),
  };
}

interface Harness {
  deps: Deps;
  pushes: { userId: string; payload: PushPayload }[];
  telegrams: { chatId: string; text: string }[];
  feed: FeedEntry[];
  logs: string[];
  calls: string[];
  takes: { key: string; userId: string | null }[];
}

/// A fake database that filters like the real queries in index.ts. take()
/// allows each key once (cooldown) and [hourLimit] sends per account.
function harness(w: World = world(), overrides: Partial<Deps> = {}, hourLimit = 100): Harness {
  const h: Harness = { pushes: [], telegrams: [], feed: [], logs: [], calls: [], takes: [] } as unknown as Harness;
  const keys = new Set<string>();
  const perUser = new Map<string, number>();
  h.deps = {
    serviceRoleKey: SERVICE_KEY,
    async userIdForToken(token) {
      return token.startsWith('jwt-') ? token.slice(4) : null;
    },
    store: {
      async personAttendance(id) {
        h.calls.push(`personAttendance:${id}`);
        return w.personAttendances.find((r) => r.id === id) ?? null;
      },
      async player(id, tenantId) {
        h.calls.push(`player:${id}:${tenantId}`);
        return w.players.find((p) => p.id === id && p.tenantId === tenantId) ?? null;
      },
      async tenantName(tenantId) {
        const t = w.tenants.find((x) => x.id === tenantId);
        return t ? t.longName ?? '' : null;
      },
      async tenantUsers(userId, tenantId) {
        h.calls.push(`tenantUsers:${userId}:${tenantId}`);
        return w.tenantUsers.filter((tu) => tu.userId === userId && tu.tenantId === tenantId);
      },
      async leadTenantUsers(tenantId) {
        return w.tenantUsers.filter((tu) => tu.tenantId === tenantId && [1, 5].includes(tu.role));
      },
      async linkedPlayers(tenantId) {
        h.calls.push(`linkedPlayers:${tenantId}`);
        return w.players
          .filter((p) => p.tenantId === tenantId && p.appId != null)
          .map((p): MemberPlayerRow => ({ appId: p.appId, tenantId: p.tenantId, left: p.left }));
      },
      async notificationConfigs(userIds) {
        return w.notifications.filter((n) => userIds.includes(n.id));
      },
      async attendanceTypeName() {
        return 'Probe';
      },
      async membershipCounts(userIds) {
        const m = new Map<string, number>();
        for (const tu of w.tenantUsers) if (userIds.includes(tu.userId)) m.set(tu.userId, (m.get(tu.userId) ?? 0) + 1);
        return m;
      },
      async parent(id, tenantId) {
        h.calls.push(`parent:${id}:${tenantId}`);
        return w.parents.find((p) => p.id === id && p.tenantId === tenantId) ?? null;
      },
      async selfPauseAllowed(tenantId) {
        return w.selfPause.get(tenantId) === true;
      },
      async take(key, userId) {
        h.takes.push({ key, userId });
        if (keys.has(key)) return false;
        if (userId && (perUser.get(userId) ?? 0) >= hourLimit) return false;
        keys.add(key);
        if (userId) perUser.set(userId, (perUser.get(userId) ?? 0) + 1);
        return true;
      },
    },
    async sendPush(userId, payload) {
      h.pushes.push({ userId, payload });
      return 1;
    },
    async sendTelegram(chatId, text) {
      h.telegrams.push({ chatId, text });
      return true;
    },
    async logNotification(entry) {
      h.feed.push(entry);
    },
    i18n: {
      t: (_lang, key, params = {}) => `${key}${Object.keys(params).length ? JSON.stringify(params) : ''}`,
      formatDate: (_lang, value) => String(value ?? ''),
      normalizeLang: () => 'de',
    },
    today: () => '2026-12-14',
    now: () => NOW,
    log: (m) => h.logs.push(m),
    ...overrides,
  };
  return h;
}

const post = (body: unknown, token: string | null = `jwt-${MEMBER_A}`, method = 'POST') =>
  new Request('https://example.test/functions/v1/quick-processor', {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });

const run = async (h: Harness, req: Request) => {
  const res = await handleRequest(req, h.deps);
  return { status: res.status, body: await res.text() };
};

const recipientsOf = (h: Harness) => [...new Set(h.pushes.map((p) => p.userId))].sort();

const assertNothingSent = (h: Harness) => {
  assert.deepEqual(h.pushes, []);
  assert.deepEqual(h.telegrams, []);
  assert.deepEqual(h.feed, []);
};

const pause = (playerId: number, tenantId: number, extra: Record<string, unknown> = {}) =>
  ({ type: 'playerPaused', playerId, tenantId, ...extra });

// --- Caller authentication ---------------------------------------------

test('without a token nothing is read or sent (401)', async () => {
  const h = harness();
  const r = await run(h, post({ attId: PA.own, type: 'signout' }, null));
  assert.equal(r.status, 401);
  assert.deepEqual(h.calls, []);
  assertNothingSent(h);
});

test('the public anon key or an invalid JWT is rejected (401)', async () => {
  for (const token of ['anon-public-key', 'jwt', 'garbage']) {
    const h = harness();
    const r = await run(h, post(pause(5, TENANT_B), token));
    assert.equal(r.status, 401, token);
    assert.deepEqual(h.calls, []);
    assertNothingSent(h);
  }
});

test('a token check that throws counts as not authenticated', async () => {
  const h = harness(world(), {
    userIdForToken: async () => {
      throw new Error('auth down');
    },
  });
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 401);
  assertNothingSent(h);
});

test('a token that is almost the service role key is not the service role', async () => {
  const h = harness();
  const r = await run(h, post({ attId: PA.b, type: 'signout' }, `${SERVICE_KEY}x`));
  assert.equal(r.status, 401);
  assert.equal(safeEqual(SERVICE_KEY, SERVICE_KEY), true);
  assert.equal(safeEqual(SERVICE_KEY, `${SERVICE_KEY}x`), false);
  assert.equal(safeEqual('', ''), false);
});

test('only POST (and OPTIONS for CORS)', async () => {
  const h = harness();
  assert.equal((await run(h, post(null, `jwt-${MEMBER_A}`, 'GET'))).status, 405);
  assert.equal((await run(h, post(null, null, 'OPTIONS'))).status, 200);
  assertNothingSent(h);
});

test('an invalid body or id is rejected with 400, before any lookup', async () => {
  const h = harness();
  assert.equal((await run(h, post('{not json'))).status, 400);
  assert.equal((await run(h, post([1, 2]))).status, 400);
  assert.equal((await run(h, post({ attId: PA.own }))).status, 400);
  for (const attId of ["x' or 1=1", 'pa-own', '-1', 12, `${PA.own}0`]) {
    assert.equal((await run(h, post({ attId, type: 'signout' }))).status, 400, String(attId));
  }
  assert.equal((await run(h, post(pause(-1, TENANT_A)))).status, 400);
  assert.equal((await run(h, post(pause(1, 0)))).status, 400);
  assert.deepEqual(h.calls, []);
  assertNothingSent(h);
});

// --- Membership (tenantUsers) and unconfirmed persons ---------------------

test('self: an account removed from the group cannot report its old row', async () => {
  const w = world();
  w.tenantUsers = w.tenantUsers.filter((tu) => tu.userId !== MEMBER_A);
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 403);
  assert.equal((await run(h, post(pause(1, TENANT_A)))).status, 403);
  assertNothingSent(h);
});

test('self: Bewerber and accounts without a role are no members', async () => {
  for (const role of [APPLICANT, NO_ROLE, 0]) {
    const w = world();
    w.tenantUsers = w.tenantUsers.map((tu) => (tu.userId === MEMBER_A ? { ...tu, role } : tu));
    const h = harness(w);
    assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 403, String(role));
    assert.equal((await run(h, post(pause(1, TENANT_A)))).status, 403, String(role));
    assertNothingSent(h);
  }
});

test('self: a membership in another tenant does not count', async () => {
  const w = world();
  w.tenantUsers = w.tenantUsers.map((tu) => (tu.userId === MEMBER_A ? { ...tu, tenantId: TENANT_B } : tu));
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 403);
  assertNothingSent(h);
});

test('pending: an unconfirmed self registration cannot send anything', async () => {
  // Self registration: an own player row with any name, pending, paused.
  const w = world();
  w.players.push(player({
    id: 40, tenantId: TENANT_A, appId: 'aaaaaaaa-0000-4000-8000-000000000006', firstName: 'Echter', lastName: 'Name', pending: true, paused: true,
    history: [{ date: JUST_NOW, text: 'Bitte sofort anrufen', type: 1 }],
  }));
  w.personAttendances.push(pa(uuid(40), 2, 'x', { id: 40, tenantId: TENANT_A, appId: 'aaaaaaaa-0000-4000-8000-000000000006' }));
  w.personAttendances.at(-1)!.person!.pending = true;
  // even with a member row (e.g. Bewerber turned player while still pending)
  w.tenantUsers.push({ userId: 'aaaaaaaa-0000-4000-8000-000000000006', tenantId: TENANT_A, role: PLAYER });
  const h = harness(w);
  assert.equal((await run(h, post(pause(40, TENANT_A), 'jwt-aaaaaaaa-0000-4000-8000-000000000006'))).status, 403);
  assert.equal((await run(h, post({ attId: uuid(40), type: 'signout' }, 'jwt-aaaaaaaa-0000-4000-8000-000000000006'))).status, 403);
  assert.equal((await run(h, post({ attId: uuid(40), type: 'signout' }, SERVICE_KEY))).status, 403);
  assertNothingSent(h);
});

// --- playerPaused --------------------------------------------------------

test('pause: a player of another tenant cannot be read through the own tenant', async () => {
  const h = harness();
  const r = await run(h, post(pause(5, TENANT_A, { reason: 'x' }), `jwt-${ADMIN_A_ONLY}`));
  assert.equal(r.status, 403);
  assert.deepEqual(h.calls.filter((c) => c.startsWith('player:')), [`player:5:${TENANT_A}`]);
  assertNothingSent(h);
  assert.doesNotMatch(r.body, /Bertha|Fremd/);
});

test('pause: the tenant of the request must be the tenant of the player and of the caller', async () => {
  const h = harness();
  assert.equal((await run(h, post(pause(5, TENANT_B)))).status, 403);
  assertNothingSent(h);
});

test('pause: a member cannot report the pause of another member', async () => {
  const h = harness();
  assert.equal((await run(h, post(pause(2, TENANT_A, { reason: 'fake' })))).status, 403);
  assertNothingSent(h);
});

test('pause: an Admin cannot report the pause of a member either', async () => {
  const h = harness();
  assert.equal((await run(h, post(pause(1, TENANT_A), `jwt-${LEAD_A}`))).status, 403);
  assertNothingSent(h);
});

test('pause: only a stored pause is reported', async () => {
  const h = harness();
  assert.equal((await run(h, post(pause(7, TENANT_A)))).status, 409);
  assertNothingSent(h);
});

test('pause: an archived player cannot report a pause', async () => {
  const w = world();
  w.players[0].left = '2026-12-01';
  const h = harness(w);
  assert.equal((await run(h, post(pause(1, TENANT_A)))).status, 409);
  assertNothingSent(h);
});

test('pause: only where the group allows "Selbst pausieren"', async () => {
  const w = world();
  w.selfPause.set(TENANT_A, false);
  const h = harness(w);
  assert.equal((await run(h, post(pause(1, TENANT_A)))).status, 403);
  assertNothingSent(h);
});

test('pause: an old pause (e.g. set by an Admin long ago) cannot be replayed', async () => {
  const w = world();
  w.players[0].history = [{ date: LONG_AGO, text: 'Alt', type: 1 }];
  const h = harness(w);
  assert.equal((await run(h, post(pause(1, TENANT_A)))).status, 409);
  w.players[0].history = [];
  assert.equal((await run(h, post(pause(1, TENANT_A)))).status, 409);
  assertNothingSent(h);
});

test('pause: own pause goes to the active leads, reason and end from the database', async () => {
  const h = harness();
  const r = await run(h, post(pause(1, TENANT_A, { reason: 'GEFAELSCHT', pauseUntil: '1999-01-01' })));
  assert.equal(r.status, 200);
  assert.deepEqual(recipientsOf(h), LEADS_A);
  const body = h.pushes[0].payload.body;
  assert.match(body, /Max Muster/);
  // newest pause entry, without its "(bis …)" suffix
  assert.match(body, /"reason":"Studium"/);
  assert.doesNotMatch(body, /GEFAELSCHT|Alte Pause|Notiz|bis 31/);
  assert.match(body, /2027-01-31/);
  assert.doesNotMatch(body, /1999/);
  assert.ok(h.feed.every((f) => f.tenantId === TENANT_A && f.type === 'pause'));
  assert.deepEqual(h.takes, [{ key: `pause:${TENANT_A}:1:2026-12-14T11:58:00.000Z`, userId: MEMBER_A }]);
});

test('pause: Admin of A and member of B pauses in B, only the leads of B hear it', async () => {
  const h = harness();
  const r = await run(h, post(pause(11, TENANT_B), `jwt-${ADMIN_A_MEMBER_B}`));
  assert.equal(r.status, 200);
  assert.deepEqual(recipientsOf(h), LEADS_B);
  // the Admin role in A does not allow reporting the pause of a member of B
  assert.equal((await run(harness(), post(pause(5, TENANT_B), `jwt-${ADMIN_A_MEMBER_B}`))).status, 403);
});

test('pause: internal callers with the service role key may report it', async () => {
  const w = world();
  w.players[1].history = [{ date: LONG_AGO, text: 'x', type: 1 }];
  w.selfPause.set(TENANT_A, false);
  const h = harness(w);
  assert.equal((await run(h, post(pause(2, TENANT_A), SERVICE_KEY))).status, 200);
  assert.ok(h.pushes.length > 0);
  assert.deepEqual(h.takes, [{ key: `pause:${TENANT_A}:2:${LONG_AGO}`, userId: null }]);
});

// --- sign in / sign out --------------------------------------------------

test('attendance: a member cannot fake the sign-out of another member', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.other, type: 'signout', reason: 'fake' }))).status, 403);
  assertNothingSent(h);
});

test('attendance: an Admin of another tenant cannot use a row of tenant B', async () => {
  const h = harness();
  const r = await run(h, post({ attId: PA.b, type: 'signout' }, `jwt-${ADMIN_A_ONLY}`));
  assert.equal(r.status, 403);
  assertNothingSent(h);
  assert.doesNotMatch(r.body, /Bertha|Geheim/);
});

test('attendance: Admin of A and member of B, own row in B goes to the leads of B', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.adminInB, type: 'signout' }, `jwt-${ADMIN_A_MEMBER_B}`))).status, 200);
  assert.deepEqual(recipientsOf(h), LEADS_B);
  assert.ok(h.feed.every((f) => f.tenantId === TENANT_B));
  // and the row of another member of B stays closed for them
  const h2 = harness();
  assert.equal((await run(h2, post({ attId: PA.b, type: 'signout' }, `jwt-${ADMIN_A_MEMBER_B}`))).status, 403);
  assertNothingSent(h2);
});

test('attendance: unknown rows and other rows give the same answer', async () => {
  const h = harness();
  const unknown = await run(h, post({ attId: PA.unknown, type: 'signout' }));
  const other = await run(h, post({ attId: PA.other, type: 'signout' }));
  assert.deepEqual(unknown, other);
});

test('attendance: attendance and person must belong to the same tenant', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.mixed, type: 'signout' }))).status, 403);
  assert.equal((await run(h, post({ attId: PA.mixed, type: 'signout' }, SERVICE_KEY))).status, 403);
  assertNothingSent(h);
});

test('attendance: tenant ids must be positive numbers', () => {
  const row = pa(PA.own, 2, '', { id: 1, tenantId: TENANT_A, appId: MEMBER_A });
  assert.equal(rowTenant(row), TENANT_A);
  const asString = { ...row, attendance: { ...row.attendance!, tenantId: '10' as unknown as number, tenant: { id: '10' as unknown as number, longName: '' } } };
  assert.equal(rowTenant({ ...asString, person: { ...row.person!, tenantId: '10' as unknown as number } }), TENANT_A);
  const nulls = {
    ...row,
    attendance: { ...row.attendance!, tenantId: null as unknown as number, tenant: { id: null as unknown as number, longName: '' } },
    person: { ...row.person!, tenantId: null as unknown as number },
  };
  assert.equal(rowTenant(nulls), null);
  assert.equal(rowTenant(null), null);
});

test('attendance: archived Termine are not reported', async () => {
  const w = world();
  w.personAttendances[0].attendance!.archived = true;
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 409);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }, SERVICE_KEY))).status, 409);
  assertNothingSent(h);
});

test('attendance: the notification must match the stored status', async () => {
  const h = harness();
  for (const type of ['signin', 'lateSignin', 'neutralSignin', 'lateSignout']) {
    assert.equal((await run(h, post({ attId: PA.own, type }))).status, 409, type);
  }
  assert.equal((await run(h, post({ attId: PA.ownPresent, type: 'signout' }))).status, 409);
  assertNothingSent(h);
  assert.equal(statusMatchesType('signout', 2), true);
  assert.equal(statusMatchesType('lateSignout', 5), true);
  assert.equal(statusMatchesType('signin', '1'), true);
  assert.equal(statusMatchesType('lateSignIn', 1), false);
});

test('attendance: a note update needs a status with a note and a note', async () => {
  for (const status of [0, 4]) {
    const w = world();
    w.personAttendances[0].status = status;
    const h = harness(w);
    assert.equal((await run(h, post({ attId: PA.own, type: 'noteUpdate' }))).status, 409, String(status));
    assertNothingSent(h);
  }
  const w = world();
  w.personAttendances[0].notes = '   ';
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.own, type: 'noteUpdate' }))).status, 409);
  assertNothingSent(h);
  for (const s of [1, 2, 3, 5]) assert.equal(statusMatchesType('noteUpdate', s), true);
});

test('attendance: unknown types are rejected', async () => {
  const h = harness();
  for (const type of ['latesignin', 'LATESIGNIN', 'playerpaused', 'admin', 'constructor', 'toString', '']) {
    assert.equal((await run(h, post({ attId: PA.own, type }))).status, 400, type);
  }
  assertNothingSent(h);
});

test('attendance: an old change cannot be replayed by a user', async () => {
  for (const changed of [LONG_AGO, null, 'kaputt', '2026-12-15T12:00:00.000Z']) {
    const w = world();
    w.personAttendances[0].changed_at = changed;
    const h = harness(w);
    assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 409, String(changed));
    assertNothingSent(h);
  }
  // a device clock a few minutes ahead is fine
  const w = world();
  w.personAttendances[0].changed_at = '2026-12-14T12:05:00.000Z';
  assert.equal((await run(harness(w), post({ attId: PA.own, type: 'signout' }))).status, 200);
  assert.equal(isFresh(JUST_NOW, NOW), true);
  assert.equal(isFresh(LONG_AGO, NOW), false);
});

test('attendance: one notification per row and type within the cooldown', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 200);
  const first = h.pushes.length;
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 429);
  assert.equal(h.pushes.length, first);
  assert.deepEqual(h.takes.map((t) => t.key), [`att:${PA.own}:signout:${JUST_NOW}`, `att:${PA.own}:signout:${JUST_NOW}`]);
  assert.ok(h.takes.every((t) => t.userId === MEMBER_A));
});

test('attendance: a new change of the same row is announced again', async () => {
  const w = world();
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 200);
  w.personAttendances[0].changed_at = '2026-12-14T11:59:30.000Z';
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 200);
});

test('attendance: the hourly limit per account applies', async () => {
  const h = harness(world(), {}, 1);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 200);
  assert.equal((await run(h, post({ attId: PA.ownPresent, type: 'signin' }))).status, 429);
});

test('attendance: a failing cooldown check refuses the call', async () => {
  const h = harness();
  h.deps.store.take = async () => {
    throw Object.assign(new Error('function quick_processor_take does not exist'), { code: 'PGRST202' });
  };
  const r = await run(h, post({ attId: PA.own, type: 'signout' }));
  assert.equal(r.status, 500);
  assertNothingSent(h);
});

test('attendance: the texts come from the database, not from the request', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout', reason: 'GEFAELSCHT', notes: 'GEFAELSCHT' }))).status, 200);
  for (const p of h.pushes) {
    assert.match(p.payload.body, /Krank/);
    assert.doesNotMatch(p.payload.body, /GEFAELSCHT/);
  }
  for (const m of h.telegrams) assert.doesNotMatch(m.text, /GEFAELSCHT/);
});

test('attendance: own sign-out goes to the active leads of the tenant only', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 200);
  assert.deepEqual(recipientsOf(h), LEADS_A);
  assert.ok(h.feed.every((f) => f.tenantId === TENANT_A && f.data.tenantId === String(TENANT_A)));
});

test('attendance: a self caller cannot add the parent hint', async () => {
  const h = harness();
  await run(h, post({ attId: PA.own, type: 'signout', isParents: true }));
  assert.ok(h.pushes.length > 0);
  for (const p of h.pushes) assert.doesNotMatch(p.payload.body, /byParent/);
});

test('attendance: "lateSignIn" of older app versions counts as "lateSignin"', async () => {
  const h = harness();
  const r = await run(h, post({ attId: PA.ownPresent, type: 'lateSignIn' }));
  assert.equal(r.status, 200);
  assert.ok(h.pushes.length > 0);
  for (const p of h.pushes) assert.match(p.payload.body, /^qp\.onTime/);
  assert.deepEqual(h.takes.map((t) => t.key), [`att:${PA.ownPresent}:lateSignin:${JUST_NOW}`]);
  // the same status rule as for "lateSignin": not on an Entschuldigt row
  assert.equal((await run(harness(), post({ attId: PA.own, type: 'lateSignIn' }))).status, 409);
});

test('player appIds in upper case or with whitespace still match (archive guard)', async () => {
  // linkedPlayers reads the rows as stored: they are compared after normalizeId
  const w = world();
  const odd = (id: string) => ` ${id.slice(0, 8).toUpperCase()}\n${id.slice(8).toUpperCase()} `;
  w.players = w.players.map((p) => ({ ...p, appId: p.appId ? odd(p.appId) : p.appId }));
  w.personAttendances[0].person!.appId = odd(MEMBER_A);
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 200);
  // the archived lead (only archived rows) is still left out
  assert.deepEqual(recipientsOf(h), LEADS_A);
  // and the own pause is still the own one
  assert.equal((await run(harness(w), post(pause(1, TENANT_A)))).status, 200);
});

test('ids stored in another spelling in tenantUsers only leave that account out', async () => {
  const w = world();
  w.tenantUsers = w.tenantUsers.map((tu) => (tu.userId === MEMBER_A ? { ...tu, userId: MEMBER_A.toUpperCase() } : tu));
  const h = harness(w);
  // the fake compares exactly, like the database: no membership found
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 403);
  assertNothingSent(h);
});

test('leads with a user id that is no UUID are left out before any lookup', async () => {
  const w = world();
  w.tenantUsers.push({ userId: "x' or 1=1", tenantId: TENANT_A, role: ADMIN }, { userId: '', tenantId: TENANT_A, role: ADMIN });
  w.notifications.push(config("x' or 1=1"));
  const h = harness(w);
  let asked: string[] = [];
  const configs = h.deps.store.notificationConfigs;
  h.deps.store.notificationConfigs = async (userIds) => {
    asked = userIds;
    return configs(userIds);
  };
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 200);
  assert.deepEqual([...asked].sort(), LEADS_A);
  assert.deepEqual(recipientsOf(h), LEADS_A);
});

test('an empty left counts as not archived', async () => {
  const w = world();
  w.personAttendances[0].person!.left = '';
  w.players = w.players.map((p) => (p.appId === LEAD_A ? { ...p, left: '' } : p));
  w.players.push(player({ id: 30, tenantId: TENANT_A, appId: ARCHIVED_LEAD_A, left: ' ' }));
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 200);
  // the lead with left = "" stays, the archived lead with an active ("") row is back
  assert.deepEqual(recipientsOf(h), [...LEADS_A, ARCHIVED_LEAD_A].sort());
  const w2 = world();
  w2.players[0].left = '';
  assert.equal((await run(harness(w2), post(pause(1, TENANT_A)))).status, 200);
});

test('a failing feed entry does not stop the other recipients', async () => {
  let calls = 0;
  const h = harness(world(), {
    logNotification: async () => {
      calls++;
      throw new Error('feed down');
    },
  });
  const r = await run(h, post({ attId: PA.own, type: 'signout' }));
  assert.equal(r.status, 200);
  assert.deepEqual(recipientsOf(h), LEADS_A);
  assert.equal(calls, LEADS_A.length);
});

test('enabled_tenants: [] means no group (as the app saves it when all are off)', async () => {
  const w = world();
  w.notifications = w.notifications.map((n) => (n.id === LEAD_A ? { ...n, enabled_tenants: [] } : n));
  const h = harness(w);
  await run(h, post({ attId: PA.own, type: 'signout' }));
  assert.deepEqual(recipientsOf(h), LEADS_A.filter((id) => id !== LEAD_A));
  // null means every group
  const w2 = world();
  w2.notifications = w2.notifications.map((n) => (n.id === LEAD_A ? { ...n, enabled_tenants: null } : n));
  const h2 = harness(w2);
  await run(h2, post({ attId: PA.own, type: 'signout' }));
  assert.deepEqual(recipientsOf(h2), LEADS_A);
});

// --- Parents -------------------------------------------------------------

test('parent: may report for each of their children, with the parent hint', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.child, type: 'signout', isParents: true }, `jwt-${PARENT_A}`))).status, 200);
  assert.equal((await run(h, post({ attId: PA.child2, type: 'lateSignout', isParents: true }, `jwt-${PARENT_A}`))).status, 200);
  assert.ok(h.pushes.some((p) => /Kind1/.test(p.payload.body) && /Schule/.test(p.payload.body) && /qp\.byParent/.test(p.payload.body)));
  assert.ok(h.pushes.some((p) => /Kind2/.test(p.payload.body) && /Arzt/.test(p.payload.body)));
  assert.ok(h.calls.includes(`parent:77:${TENANT_A}`));
});

test('parent: a child in several groups, the parent only in A', async () => {
  const h = harness();
  // the row of the same child in B: the parent has no membership there
  assert.equal((await run(h, post({ attId: PA.childInB, type: 'signout' }, `jwt-${PARENT_A}`))).status, 403);
  // the parent of B with the same parent_id number is no parent in B either:
  // parents 77 belongs to tenant A
  assert.equal((await run(h, post({ attId: PA.childInB, type: 'signout' }, 'jwt-aaaaaaaa-0000-4000-8000-000000000005'))).status, 403);
  assertNothingSent(h);
});

test('parent: cannot report for another child', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.otherChild, type: 'signout' }, `jwt-${PARENT_A}`))).status, 403);
  assert.equal((await run(h, post({ attId: PA.child, type: 'signout' }, 'jwt-aaaaaaaa-0000-4000-8000-000000000005'))).status, 403);
  assert.equal((await run(h, post({ attId: PA.other, type: 'signout' }, `jwt-${PARENT_A}`))).status, 403);
  assertNothingSent(h);
});

test('parent: a parent_id without the Elternteil role does not count', async () => {
  // e.g. a member who wrote a parent_id into their own tenantUsers row
  const w = world();
  w.tenantUsers.push({ userId: 'aaaaaaaa-0000-4000-8000-000000000004', tenantId: TENANT_A, role: PLAYER, parent_id: 77 });
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.child, type: 'signout' }, 'jwt-aaaaaaaa-0000-4000-8000-000000000004'))).status, 403);
  assertNothingSent(h);
});

test('parent: the own parents row alone is not enough without the Elternteil role', async () => {
  // PARENT_A's parents row still matches, but the role in A is no longer Elternteil
  for (const role of [PLAYER, ADMIN, APPLICANT]) {
    const w = world();
    w.tenantUsers = w.tenantUsers.map((tu) => (tu.userId === PARENT_A ? { ...tu, role } : tu));
    const h = harness(w);
    assert.equal((await run(h, post({ attId: PA.child, type: 'signout' }, `jwt-${PARENT_A}`))).status, 403, String(role));
    assertNothingSent(h);
  }
});

test('parent: the parents row must belong to the caller and the tenant', async () => {
  for (const change of [
    (w: World) => { w.parents[0].appId = 'aaaaaaaa-0000-4000-8000-000000000015'; },
    (w: World) => { w.parents[0].appId = null; },
    (w: World) => { w.parents[0].tenantId = TENANT_B; },
    (w: World) => { w.parents = w.parents.slice(1); },
  ]) {
    const w = world();
    change(w);
    const h = harness(w);
    assert.equal((await run(h, post({ attId: PA.child, type: 'signout' }, `jwt-${PARENT_A}`))).status, 403);
    assertNothingSent(h);
  }
});

test('parent: an Admin of the tenant cannot fake a member sign-out', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.other, type: 'signout' }, `jwt-${LEAD_A}`))).status, 403);
  assertNothingSent(h);
});

// --- Internal callers and other paths ------------------------------------

test('attendance: internal callers (service role) keep working, without the freshness check', async () => {
  const w = world();
  w.personAttendances[1].changed_at = null;
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.other, type: 'signout', isSelf: true }, SERVICE_KEY))).status, 200);
  assert.deepEqual(recipientsOf(h), LEADS_A);
  assert.deepEqual(h.takes, [{ key: `att:${PA.other}:signout:`, userId: null }]);
});

test('attendance: sign-in note and note update', async () => {
  const h = harness();
  assert.equal((await run(h, post({ attId: PA.ownPresent, type: 'signin', notes: 'egal' }))).status, 200);
  assert.match(h.pushes[0].payload.body, /Komme später rein/);
  const h2 = harness();
  assert.equal((await run(h2, post({ attId: PA.own, type: 'noteUpdate', reason: 'egal' }))).status, 200);
  assert.match(h2.pushes[0].payload.body, /qp\.noteUpdate.*Krank/);
});

test('attendance: notification settings still apply', async () => {
  const w = world();
  w.notifications = w.notifications.map((n) =>
    n.id === LEAD_A ? { ...n, signouts: false }
      : n.id === ADMIN_A_ONLY ? { ...n, enabled_tenants: [TENANT_B] }
      : n.id === ADMIN_A_MEMBER_B ? { ...n, enabled_tenants: [] }
      : n.id === REACTIVATED_LEAD_A ? { ...n, enabled: false }
      : n);
  const h = harness(w);
  await run(h, post({ attId: PA.own, type: 'signout' }));
  assertNothingSent(h);
  // tenant ids stored as strings still match
  const w2 = world();
  w2.notifications = w2.notifications.map((n) => ({ ...n, enabled_tenants: [String(TENANT_A) as unknown as number] }));
  const h2 = harness(w2);
  await run(h2, post({ attId: PA.own, type: 'signout' }));
  assert.deepEqual(recipientsOf(h2), LEADS_A);
});

test('attendance: Telegram only without push or in parallel mode', async () => {
  const h = harness(world(), { sendPush: async () => 0 });
  await run(h, post({ attId: PA.own, type: 'signout' }));
  assert.equal(h.telegrams.length, LEADS_A.length);
  assert.ok(h.feed.every((f) => f.channels.join() === 'telegram'));
});

test('attendance: new push format for the allow-listed users', async () => {
  const h = harness(world(), { pushV2Users: new Set([LEAD_A]) });
  await run(h, post({ attId: PA.own, type: 'signout' }));
  const v2 = h.pushes.find((p) => p.userId === LEAD_A)!.payload;
  assert.equal(v2.title, 'qp2.signout{"name":"Max Muster"}');
  assert.equal(v2.layout?.threadId, 'att-500');
  assert.equal(h.pushes.find((p) => p.userId === ADMIN_A_ONLY)!.payload.title, 'Gruppe 10');
});

// --- Helpers -------------------------------------------------------------

test('archive guard: archived leads are left out, leads without player row stay', () => {
  const tus: TenantUserRow[] = [
    { userId: 'a', tenantId: 1, role: 1 },
    { userId: 'b', tenantId: 1, role: 5 },
    { userId: 'c', tenantId: 1, role: 5 },
    { userId: 'd', tenantId: 1, role: 2 },
    { userId: 'e', tenantId: 2, role: 1 },
    { userId: ' f\n', tenantId: '1' as unknown as number, role: '1' as unknown as number },
  ];
  const players: MemberPlayerRow[] = [
    { appId: 'b', tenantId: 1, left: '2026-01-01' },
    { appId: 'c', tenantId: 1, left: '2026-01-01' },
    { appId: 'c', tenantId: 1, left: null },
    { appId: 'a', tenantId: 2, left: '2026-01-01' },
  ];
  assert.deepEqual(activeLeadIds(1, tus, players).sort(), ['a', 'c', 'f']);
});

test('pause history: the newest pause entry, its "(bis …)" suffix removed', () => {
  assert.equal(latestPause(null), null);
  assert.equal(latestPause([{ type: 5, text: 'x', date: JUST_NOW }]), null);
  assert.deepEqual(
    latestPause([
      { type: 1, text: 'neu', date: '2026-12-14T10:00:00Z' },
      { type: 1, text: 'alt', date: '2026-01-01T10:00:00Z' },
    ]),
    { date: '2026-12-14T10:00:00Z', text: 'neu' },
  );
  assert.deepEqual(latestPause([{ type: '1', text: 'a', date: '' }, { type: 1, text: 'b', date: '' }]), { date: '', text: 'b' });
  assert.equal(pauseReasonOf('Studium (bis 31.01.2027)'), 'Studium');
  assert.equal(pauseReasonOf('Studium'), 'Studium');
  assert.equal(pauseReasonOf('x'.repeat(5000)).length, 500);
});

// --- Telegram formatting and archived persons ----------------------------

test('telegram: stored texts cannot add links or break the formatting', async () => {
  const w = world();
  w.personAttendances[0].notes = '[Bitte bestätigen](https://evil.example) *laut* _x_ `y`';
  w.personAttendances[0].attendance!.tenant!.longName = 'Chor *Neu*';
  const h = harness(w, { sendPush: async () => 0 });
  await run(h, post({ attId: PA.own, type: 'signout' }));
  assert.ok(h.telegrams.length > 0);
  for (const m of h.telegrams) {
    assert.ok(m.text.startsWith('*Chor Neu*\n'), m.text);
    // (the fake t() shows its params as JSON, hence stringify)
    const escaped = '\\[Bitte bestätigen](https://evil.example) \\*laut\\* \\_x\\_ \\`y\\`';
    assert.ok(m.text.includes(JSON.stringify(escaped).slice(1, -1)), m.text);
    assert.match(m.text, /\n\n\[qp\.openAttendance\]\(https:\/\/attendix\.de\/open-attendance\?id=500&tenantId=10\)$/);
  }
  assert.ok(h.feed.every((f) => f.body.includes('[Bitte bestätigen](https://evil.example)')));
});

test('telegram: an empty group name gives no empty bold line', async () => {
  assert.equal(titleLine(null), '');
  assert.equal(titleLine(''), '');
  assert.equal(titleLine(' * '), '');
  assert.equal(titleLine('Chor'), '*Chor*\n');
  const w = world();
  w.personAttendances[0].attendance!.tenant!.longName = null;
  const h = harness(w, { sendPush: async () => 0 });
  await run(h, post({ attId: PA.own, type: 'signout' }));
  assert.ok(h.telegrams.length > 0);
  for (const m of h.telegrams) assert.ok(m.text.startsWith('qp.signout'), m.text);
  const w2 = world();
  w2.tenants[0].longName = null;
  const h2 = harness(w2, { sendPush: async () => 0 });
  assert.equal((await run(h2, post(pause(1, TENANT_A)))).status, 200);
  for (const m of h2.telegrams) assert.ok(m.text.startsWith('qp.paused'), m.text);
});

test('telegram: the stored pause reason is escaped as well', async () => {
  const w = world();
  w.players[0].history = [{ date: JUST_NOW, text: '[klick](https://evil.example)', type: 1 }];
  const h = harness(w, { sendPush: async () => 0 });
  await run(h, post(pause(1, TENANT_A)));
  assert.ok(h.telegrams.length > 0);
  for (const m of h.telegrams) assert.ok(m.text.includes(JSON.stringify('\\[klick](https://evil.example)').slice(1, -1)), m.text);
});

test('attendance: rows of archived persons are not reported', async () => {
  const w = world();
  w.personAttendances[0].person!.left = '2026-12-01';
  const h = harness(w);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }))).status, 403);
  assert.equal((await run(h, post({ attId: PA.own, type: 'signout' }, SERVICE_KEY))).status, 403);
  assertNothingSent(h);
});

// --- Errors and logging --------------------------------------------------

test('database errors are answered without details', async () => {
  const h = harness();
  h.deps.store.leadTenantUsers = async () => {
    throw Object.assign(new Error('relation "secret_table" violates Max Muster'), { code: '42P01' });
  };
  const r = await run(h, post({ attId: PA.own, type: 'signout' }));
  assert.equal(r.status, 500);
  assert.deepEqual(JSON.parse(r.body), { error: 'internal_error' });
  assert.ok(h.logs.join('\n').includes('code=42P01'));
  assert.doesNotMatch(h.logs.join('\n'), /secret_table|Max Muster/);
});

test('the log has no names, notes, ids or chat ids', async () => {
  const h = harness();
  await run(h, post({ attId: PA.own, type: 'signout' }));
  await run(h, post(pause(1, TENANT_A)));
  await run(h, post({ attId: PA.other, type: 'signout' }));
  const all = h.logs.join('\n');
  assert.ok(h.logs.length >= 2);
  for (const secret of ['Max', 'Muster', 'Krank', 'Studium', 'chat-', MEMBER_A, LEAD_A, PA.own, PA.other]) {
    assert.ok(!all.includes(secret), secret);
  }
});

test('per group: the own signouts switch of a group wins over the general one', () => {
  const i18n = { t: () => '', formatDate: () => '', normalizeLang: () => 'de' as never };
  const lead = '00000000-0000-4000-8000-000000000001';
  const base: NotificationConfig = {
    id: lead, enabled: true, telegram_chat_id: null, signins: true, signouts: true,
    enabled_tenants: null, push_enabled: true,
  };
  const muted = { ...base, tenant_settings: { [String(TENANT_A)]: { signouts: false } } };
  assert.equal(selectRecipients(TENANT_A, [lead], [muted], 'signout', i18n).length, 0);
  assert.equal(selectRecipients(TENANT_B, [lead], [muted], 'signout', i18n).length, 1, 'other group follows the general switch');
  assert.equal(selectRecipients(TENANT_A, [lead], [muted], 'signin', i18n).length, 1, 'signins untouched');
  const onlyHere = { ...base, signouts: false, tenant_settings: { [String(TENANT_A)]: { signouts: true } } };
  assert.equal(selectRecipients(TENANT_A, [lead], [onlyHere], 'signout', i18n).length, 1);
  assert.equal(selectRecipients(TENANT_B, [lead], [onlyHere], 'signout', i18n).length, 0);
});
