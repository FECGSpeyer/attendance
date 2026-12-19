// Group management of the Gemeinde App through fecg-bridge (2026-12-18, Matthias: "Die gesamte
// Gruppenverwaltung soll künftig immer über die Attendix API laufen"). The Gemeinde App is a full
// front end for Attendix instances of type "general": responsibles and members don't need the
// Attendix app. Attendix stays the only database; rights are checked here with the Attendix roles.
//
// Every action is POST { action, ... } with the organisation key (x-gemeinde-app-key) and only
// touches instances of that organisation. Actions that change data take `actorUserId`, the
// Attendix account of the acting person (Gemeinde App: linked account, see account_ensure), and
// `actorName` for the histories. Without `actorUserId` the Gemeinde App acts as `system`: it has
// checked the rights itself (group leaders, area rights, app admins that have no Attendix role)
// and only the label goes into the histories. With `actorUserId` the Attendix role is checked too.
//
// tenant_create   { name, shortName?, creatorUserId? }        → { ensembleId, groups, types }
// account_ensure  { appUserId, email?, firstName, lastName, msOid? }
//                                                             → { userId, created, technical, signedIn }
// login_link      { userId, email? }                          → { sent } (only while never signed in)
// role_set        { ensembleId, userId, role: responsible|helper|member|null, personId?, actorUserId? }
//                 responsibles and helpers become persons of the main group „Leitung“
// tenant_overview { ensembleId, from?, to?, actorUserId? }     → instance, groups, persons, roles, types,
//                                                               events (with statuses), permissions, me
// person_save     { ensembleId, person: { id?, firstName, lastName, email?, groupId?, joined?,
//                   birthday?, notes?, appId?, globalPersonId?, extra? }, actorUserId? }
// person_leave    { ensembleId, personId, date?, actorUserId? }   (date null = return)
// person_pause    { ensembleId, personId, until?: date|null, paused: bool, actorUserId }
// group_save      { ensembleId, group: { id?, name, sortOrder? }, actorUserId }
// group_delete    { ensembleId, groupId, actorUserId }        (only empty sub-groups, never the main group)
// event_create    { ensembleId, typeId, dates[], start?, end?, title?, notes?, place?, actorUserId }
// event_update    { ensembleId, attendanceId, date?, start?, end?, title?, notes?, place?, actorUserId }
// event_delete    { ensembleId, attendanceId, actorUserId }
// attendance_set  { ensembleId, attendanceId, changes: [{ personId, status, notes?, expected? }], actorUserId }
//                 → { ok, applied, conflicts } ; a conflict leaves that person unchanged
// types_ensure    { ensembleId }                              → { types } (adds missing Gruppenstunde,
//                 Sonderstunde, Putzen to an older instance)
// person_anonymize { ensembleId, personId }                   (account deleted in the Gemeinde App)
// account_delete  { userId }                                  → { deleted } (only silent accounts that
//                 never signed in and were made by the Gemeinde App)
//
// person_save finds an existing person also by extra.gemeinde_app_id, so a repeated save after a
// failed request never makes a twin.

// deno-lint-ignore-file no-explicit-any

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  actorLabel,
  can,
  cleanEmail,
  cleanText,
  defaultTypes,
  gemeindeRoleName,
  GEMEINDE_ROLES,
  initialStatus,
  isTechnicalEmail,
  multilineText,
  parseChanges,
  personsForType,
  planAttendance,
  positiveInt,
  recordGroups,
  ROLE_ADMIN,
  ROLE_RESPONSIBLE,
  berlinNoonIso,
  technicalEmail,
  validDate,
  validTime,
} from '../_shared/gemeinde-gruppen.ts';
import { sendEmail } from '../_shared/send-email.ts';
import { registerEmail } from '../_shared/attendix-email-templates.ts';

const SUPER_DEVELOPER_EMAIL = 'developer@attendix.de';
const RESET_PASSWORD_URL = 'https://attendix.de/resetPassword';
const MAIN_GROUP = 'Leitung';
const MEMBER_GROUP = 'Mitglieder';
const HISTORY_OTHER = 99;
const HISTORY_PAUSED = 1;
const HISTORY_UNPAUSED = 6;
const HISTORY_ARCHIVED = 8;
const HISTORY_RETURNED = 9;
const HISTORY_GROUP_CHANGE = 7;

export const GRUPPEN_ACTIONS = new Set([
  'tenant_create', 'account_ensure', 'login_link', 'role_set', 'tenant_overview', 'person_save',
  'person_leave', 'person_pause', 'group_save', 'group_delete', 'event_create', 'event_update',
  'event_delete', 'attendance_set', 'types_ensure', 'person_anonymize', 'account_delete',
]);

interface Org { id: number; name: string }

interface Ctx {
  db: SupabaseClient;
  org: Org;
  tenantIds: number[];
  body: Record<string, unknown>;
}

interface Actor {
  system: boolean;
  userId: string | null;
  role: number | null;
  perm: any;
  label: string;
}

class Fail extends Error {
  constructor(public code: string, public status: number, public extra: Record<string, unknown> = {}) {
    super(code);
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function must<T>(value: T | null | undefined, code = 'invalid_input'): T {
  if (value === null || value === undefined) { throw new Fail(code, 400); }
  return value;
}

function check(error: any, what: string): void {
  if (error) {
    console.error(`fecg-bridge gruppen ${what} failed`, error);
    throw new Fail('save_failed', 500);
  }
}

export async function handleGruppen(
  db: SupabaseClient,
  org: Org,
  tenantIds: number[],
  body: Record<string, unknown>,
): Promise<Response> {
  const action = String(body.action);
  const ctx: Ctx = { db, org, tenantIds, body };
  try {
    switch (action) {
      case 'tenant_create': return json(await tenantCreate(ctx));
      case 'account_ensure': return json(await accountEnsure(ctx));
      case 'login_link': return json(await loginLink(ctx));
      case 'account_delete': return json(await accountDelete(ctx));
    }
    const tenantId = ensemble(ctx);
    const actor = await actorFor(ctx, tenantId, action);
    switch (action) {
      case 'role_set': return json(await roleSet(ctx, tenantId, actor));
      case 'tenant_overview': return json(await overview(ctx, tenantId, actor));
      case 'person_save': return json(await personSave(ctx, tenantId, actor));
      case 'person_leave': return json(await personLeave(ctx, tenantId, actor));
      case 'person_pause': return json(await personPause(ctx, tenantId, actor));
      case 'group_save': return json(await groupSave(ctx, tenantId, actor));
      case 'group_delete': return json(await groupDelete(ctx, tenantId, actor));
      case 'event_create': return json(await eventCreate(ctx, tenantId, actor));
      case 'event_update': return json(await eventUpdate(ctx, tenantId, actor));
      case 'event_delete': return json(await eventDelete(ctx, tenantId, actor));
      case 'attendance_set': return json(await attendanceSet(ctx, tenantId, actor));
      case 'types_ensure': return json(await typesEnsure(ctx, tenantId, actor));
      case 'person_anonymize': return json(await personAnonymize(ctx, tenantId, actor));
    }
    return json({ error: 'unknown_action' }, 400);
  } catch (e) {
    if (e instanceof Fail) { return json({ error: e.code, ...e.extra }, e.status); }
    console.error(`fecg-bridge gruppen ${action} crashed`, e);
    return json({ error: 'failed' }, 500);
  }
}

/** The instance of the request; must belong to the key's organisation. */
function ensemble(ctx: Ctx): number {
  const tenantId = positiveInt(ctx.body.ensembleId);
  if (!tenantId || !ctx.tenantIds.includes(tenantId)) { throw new Fail('not_found', 404); }
  return tenantId;
}

async function actorFor(ctx: Ctx, tenantId: number, action: string): Promise<Actor> {
  const label = actorLabel(ctx.body.actorName);
  const userId = typeof ctx.body.actorUserId === 'string' && ctx.body.actorUserId ? ctx.body.actorUserId : null;
  if (!userId) {
    // The Gemeinde App checked the rights itself (it holds the organisation key).
    return { system: true, userId: null, role: null, perm: null, label };
  }
  const { data: tu } = await ctx.db
    .from('tenantUsers')
    .select('role')
    .eq('tenantId', tenantId)
    .eq('userId', userId)
    .maybeSingle();
  const role = (tu as any)?.role ?? null;
  if (role == null) { throw new Fail('forbidden', 403); }
  const { data: perm } = await ctx.db
    .from('tenant_role_permissions')
    .select('attendance_create, attendance_all_groups')
    .eq('tenant_id', tenantId)
    .eq('role', role)
    .maybeSingle();
  return { system: false, userId, role, perm: perm ?? null, label };
}

function allow(actor: Actor, ability: 'manage' | 'events' | 'record' | 'view'): void {
  if (actor.system) { return; }
  if (!can(actor.role, ability, actor.perm)) { throw new Fail('forbidden', 403); }
}

async function userIdByEmail(db: SupabaseClient, email: string): Promise<string | null> {
  const { data } = await db.rpc('get_user_id_by_email', { email });
  return (data as any[] | null)?.[0]?.id ?? null;
}

async function userIdByMsOid(db: SupabaseClient, oid: string): Promise<string | null> {
  const { data } = await db.rpc('get_user_id_by_msoid', { p_msoid: oid });
  return (data as any[] | null)?.[0]?.id ?? null;
}

// ---------------------------------------------------------------- instance

async function tenantCreate(ctx: Ctx): Promise<unknown> {
  const longName = must(cleanText(ctx.body.name, 120) || null, 'name_required');
  const shortName = cleanText(ctx.body.shortName, 40) || longName.slice(0, 40);
  const { db } = ctx;

  const { data: tenant, error } = await db
    .from('tenants')
    .insert({ longName, shortName, type: 'general', default_language: 'de', timezone: 'Europe/Berlin' })
    .select('id')
    .single();
  check(error, 'tenant insert');
  const tenantId = (tenant as any).id as number;

  const { error: linkError } = await db.from('tenant_group_tenants').insert({ tenant_group: ctx.org.id, tenant_id: tenantId });
  check(linkError, 'tenant_group_tenants insert');

  const users: any[] = [];
  const developer = await userIdByEmail(db, SUPER_DEVELOPER_EMAIL);
  if (developer) { users.push({ userId: developer, tenantId, role: ROLE_ADMIN, email: SUPER_DEVELOPER_EMAIL }); }
  const creator = typeof ctx.body.creatorUserId === 'string' ? ctx.body.creatorUserId : null;
  if (creator && creator !== developer) {
    users.push({ userId: creator, tenantId, role: ROLE_RESPONSIBLE, email: await accountEmail(db, creator) });
  }
  if (users.length) {
    const { error: usersError } = await db.from('tenantUsers').insert(users);
    check(usersError, 'tenantUsers insert');
  }

  const { data: groups, error: groupError } = await db
    .from('instruments')
    .insert([
      { tenantId, name: MAIN_GROUP, maingroup: true, sort_order: 0 },
      { tenantId, name: MEMBER_GROUP, maingroup: false, sort_order: 1 },
    ])
    .select('id, name, maingroup');
  check(groupError, 'instruments insert');

  const { data: types, error: typeError } = await db.from('attendance_types').insert(defaultTypes(tenantId)).select('id, name');
  check(typeError, 'attendance_types insert');

  return {
    ensembleId: tenantId,
    groups: ((groups ?? []) as any[]).map(g => ({ id: g.id, name: g.name, main: !!g.maingroup })),
    types: types ?? [],
  };
}

// ---------------------------------------------------------------- accounts

async function accountEmail(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await db.auth.admin.getUserById(userId);
  return data?.user?.email ?? null;
}

function randomPassword(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/**
 * Finds the Attendix account of a Gemeinde App user, or creates a silent one (Matthias,
 * 18.12.2026): confirmed address, random password nobody knows, no mail. Order: Microsoft oid,
 * e-mail, technical address of the Gemeinde App account.
 */
async function accountEnsure(ctx: Ctx): Promise<unknown> {
  const { db, body } = ctx;
  const appUserId = must(typeof body.appUserId === 'string' ? body.appUserId : null);
  const technical = must(technicalEmail(appUserId));
  const email = cleanEmail(body.email);
  const msOid = cleanText(body.msOid, 80);
  const name = `${cleanText(body.firstName, 100)} ${cleanText(body.lastName, 100)}`.trim();

  let userId: string | null = null;
  if (msOid) { userId = await userIdByMsOid(db, msOid); }
  if (!userId && email) { userId = await userIdByEmail(db, email); }
  if (!userId) { userId = await userIdByEmail(db, technical); }
  let created = false;
  if (!userId) {
    const { data, error } = await db.auth.admin.createUser({
      email: email ?? technical,
      password: randomPassword(),
      email_confirm: true,
      user_metadata: { name, source: 'gemeinde-app' },
      app_metadata: msOid ? { msoid: msOid } : {},
    });
    if (error || !data?.user) {
      // Created in parallel: take that one.
      userId = await userIdByEmail(db, email ?? technical);
      if (!userId) {
        console.error('fecg-bridge account_ensure createUser failed', error);
        throw new Fail('save_failed', 500);
      }
    } else {
      userId = data.user.id;
      created = true;
    }
  }
  const { data: user } = await db.auth.admin.getUserById(userId);
  return {
    userId,
    created,
    technical: isTechnicalEmail(user?.user?.email),
    signedIn: !!user?.user?.last_sign_in_at,
  };
}

/**
 * "Bei Attendix anmelden" in the Gemeinde App: mails a link to set a password. Only while the
 * account never signed in to Attendix (Matthias, 18.12.2026). A technical address is replaced by
 * the real `email` first.
 */
async function loginLink(ctx: Ctx): Promise<unknown> {
  const { db, body } = ctx;
  const userId = must(typeof body.userId === 'string' ? body.userId : null);
  const { data } = await db.auth.admin.getUserById(userId);
  const user = data?.user;
  if (!user) { throw new Fail('not_found', 404); }
  const { count } = await db.from('tenantUsers').select('id', { count: 'exact', head: true })
    .eq('userId', userId).in('tenantId', ctx.tenantIds);
  if (!count) { throw new Fail('not_found', 404); }
  if (user.last_sign_in_at) { throw new Fail('already_signed_in', 409); }
  let email = user.email ?? '';
  if (isTechnicalEmail(email)) {
    const real = must(cleanEmail(body.email), 'email_required');
    if (await userIdByEmail(db, real)) { throw new Fail('email_taken', 409); }
    const { error } = await db.auth.admin.updateUserById(userId, { email: real, email_confirm: true });
    check(error, 'login_link email update');
    await db.from('tenantUsers').update({ email: real }).eq('userId', userId).in('tenantId', ctx.tenantIds);
    email = real;
  }
  const { data: link, error: linkError } = await db.auth.admin.generateLink({ type: 'recovery', email });
  if (linkError || !link?.properties?.hashed_token) {
    console.error('fecg-bridge login_link generateLink failed', linkError);
    throw new Fail('save_failed', 500);
  }
  const url = `${RESET_PASSWORD_URL}?token_hash=${encodeURIComponent(link.properties.hashed_token)}&type=recovery`;
  const name = String(user.user_metadata?.name ?? '');
  const content = registerEmail({ name, email, setPasswordUrl: url, tenant: ctx.org.name });
  const sent = await sendEmail({ to: [email], subject: content.subject, html: content.html });
  return { sent: sent > 0, email };
}

// ---------------------------------------------------------------- roles

async function roleSet(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'manage');
  const { db, body } = ctx;
  const userId = must(typeof body.userId === 'string' ? body.userId : null);
  const roleName = body.role == null ? null : String(body.role);
  const role = roleName == null ? null : GEMEINDE_ROLES[roleName];
  if (roleName != null && !role) { throw new Fail('invalid_role', 400); }

  const { data: current } = await db.from('tenantUsers').select('id, role').eq('tenantId', tenantId).eq('userId', userId).maybeSingle();
  const cur = current as any;
  // The admin (developer@attendix.de) is never changed from the Gemeinde App; nobody changes
  // their own role (a responsible can't lock themself out).
  if (cur?.role === ROLE_ADMIN) { throw new Fail('forbidden', 403); }
  if (actor.userId && actor.userId === userId) { throw new Fail('own_role', 409); }

  if (role == null) {
    if (cur) {
      const { error } = await db.from('tenantUsers').delete().eq('id', cur.id).eq('tenantId', tenantId);
      check(error, 'tenantUsers delete');
    }
  } else if (cur) {
    const { error } = await db.from('tenantUsers').update({ role }).eq('id', cur.id).eq('tenantId', tenantId);
    check(error, 'tenantUsers update');
  } else {
    const { error } = await db.from('tenantUsers').insert({ userId, tenantId, role, email: await accountEmail(db, userId) });
    check(error, 'tenantUsers insert');
  }

  // Responsibles and helpers are persons of the main group, so they show up in every Termin
  // (Matthias, 09.12.2026: "Die Leitung soll auch immer in der Anwesenheit mit dabei sein").
  if (role === ROLE_RESPONSIBLE || role === GEMEINDE_ROLES.helper) {
    const { data: main } = await db.from('instruments').select('id').eq('tenantId', tenantId).eq('maingroup', true).limit(1).maybeSingle();
    // The person may be given (a person without account that the Gemeinde App linked): it gets the account.
    const personId = positiveInt(body.personId);
    let query = db.from('player').select('id, instrument, history, appId').eq('tenantId', tenantId).is('left', null);
    query = personId ? query.eq('id', personId) : query.eq('appId', userId);
    const { data: person } = await query.maybeSingle();
    const p = person as any;
    if (personId && !p) { throw new Fail('not_found', 404); }
    if (p && p.appId && p.appId !== userId) { throw new Fail('person_has_other_account', 409); }
    if (main && p && (p.instrument !== (main as any).id || !p.appId)) {
      const history = [...((p.history ?? []) as any[]), {
        date: new Date().toISOString(), text: `Leitung (${actor.label})`, type: HISTORY_GROUP_CHANGE,
      }];
      const { error } = await db.from('player').update({ instrument: (main as any).id, appId: userId, history })
        .eq('id', p.id).eq('tenantId', tenantId);
      check(error, 'player main group');
    }
  }
  return { ok: true, role: roleName };
}

// ---------------------------------------------------------------- overview

async function overview(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'view');
  const { db, body } = ctx;
  const today = new Date().toISOString().slice(0, 10);
  const from = validDate(body.from) ?? `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  const to = validDate(body.to) ?? `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;

  const [tenantRes, groupsRes, personsRes, usersRes, typesRes, eventsRes, permsRes] = await Promise.all([
    db.from('tenants').select('id, shortName, longName, type, additional_fields').eq('id', tenantId).single(),
    db.from('instruments').select('id, name, maingroup, sort_order').eq('tenantId', tenantId).order('sort_order', { ascending: true, nullsFirst: false }),
    db.from('player')
      .select('id, firstName, lastName, email, appId, instrument, joined, left, paused, paused_until, birthday, notes, global_person_id, additional_fields, pending')
      .eq('tenantId', tenantId)
      .limit(5000),
    db.from('tenantUsers').select('userId, role, email').eq('tenantId', tenantId),
    db.from('attendance_types').select('id, name, default_status, available_statuses, relevant_groups, include_in_average, visible').eq('tenant_id', tenantId),
    db.from('attendance')
      .select('id, date, start_time, end_time, type_id, typeInfo, notes, place, deadline')
      .eq('tenantId', tenantId)
      .gte('date', `${from}T00:00:00`)
      .lte('date', `${to}T23:59:59`)
      .order('date', { ascending: true })
      .limit(2000),
    db.from('tenant_role_permissions').select('role, attendance_create, attendance_all_groups').eq('tenant_id', tenantId),
  ]);
  for (const [res, what] of [[tenantRes, 'tenant'], [groupsRes, 'groups'], [personsRes, 'persons'], [usersRes, 'users'],
    [typesRes, 'types'], [eventsRes, 'events']] as const) {
    if ((res as any).error) { check((res as any).error, `overview ${what}`); }
  }
  const events = (eventsRes.data ?? []) as any[];
  const statuses = new Map<number, any[]>();
  const ids = events.map(e => e.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from('person_attendances')
      .select('attendance_id, person_id, status, notes, changed_at')
      .in('attendance_id', ids.slice(i, i + 200))
      .limit(20000);
    check(error, 'overview person_attendances');
    ((data ?? []) as any[]).forEach(r => {
      const list = statuses.get(r.attendance_id) ?? [];
      list.push({ personId: r.person_id, status: r.status, notes: r.notes || '', changedAt: r.changed_at });
      statuses.set(r.attendance_id, list);
    });
  }
  // Members (and parents) see names and their own statuses only, like the member view of the app.
  const full = actor.system || can(actor.role, 'record', actor.perm);
  const allPersons = ((personsRes.data ?? []) as any[]).filter(p => !p.pending);
  const mine = new Set(allPersons.filter(p => actor.userId && p.appId === actor.userId).map(p => p.id));
  const persons = full ? allPersons : allPersons.map(p => ({
    id: p.id, firstName: p.firstName, lastName: p.lastName, instrument: p.instrument, left: p.left, paused: p.paused,
    appId: mine.has(p.id) ? p.appId : null,
  }));
  return {
    instance: tenantRes.data,
    groups: ((groupsRes.data ?? []) as any[]).map(g => ({ id: g.id, name: g.name, main: !!g.maingroup, sortOrder: g.sort_order })),
    persons,
    roles: full ? ((usersRes.data ?? []) as any[]).map(u => ({ userId: u.userId, role: gemeindeRoleName(u.role), email: u.email })) : [],
    types: typesRes.data ?? [],
    permissions: permsRes.data ?? [],
    events: events.map(e => ({
      ...e,
      date: String(e.date).slice(0, 10),
      persons: (statuses.get(e.id) ?? []).filter(r => full || mine.has(r.personId)),
    })),
    me: actor.system ? null : { role: gemeindeRoleName(actor.role), userId: actor.userId },
    from,
    to,
  };
}

// ---------------------------------------------------------------- persons

async function personOf(ctx: Ctx, tenantId: number, personId: number): Promise<any> {
  const { data } = await ctx.db.from('player').select('*').eq('id', personId).eq('tenantId', tenantId).maybeSingle();
  if (!data) { throw new Fail('not_found', 404); }
  return data;
}

async function groupOf(ctx: Ctx, tenantId: number, groupId: number | null): Promise<number> {
  const { db } = ctx;
  if (groupId) {
    const { data } = await db.from('instruments').select('id').eq('id', groupId).eq('tenantId', tenantId).maybeSingle();
    if (!data) { throw new Fail('invalid_group', 400); }
    return groupId;
  }
  const { data } = await db.from('instruments').select('id, maingroup').eq('tenantId', tenantId).order('sort_order', { ascending: true, nullsFirst: false });
  const groups = (data ?? []) as any[];
  const member = groups.find(g => !g.maingroup) ?? groups[0];
  if (!member) { throw new Fail('invalid_group', 400); }
  return member.id;
}

/** Adds a person to the coming Termine, like addPlayerToAttendancesByDate in the app. */
async function addToComingEvents(ctx: Ctx, tenantId: number, person: any): Promise<void> {
  const { db } = ctx;
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: atts }, { data: types }, { data: tenant }] = await Promise.all([
    db.from('attendance').select('id, type_id, date').eq('tenantId', tenantId).gte('date', today),
    db.from('attendance_types').select('id, default_status, relevant_groups, additional_fields_filter, available_statuses').eq('tenant_id', tenantId),
    db.from('tenants').select('additional_fields').eq('id', tenantId).maybeSingle(),
  ]);
  const typeById = new Map(((types ?? []) as any[]).map(t => [t.id, t]));
  const fields = ((tenant as any)?.additional_fields ?? []) as any[];
  const rows = ((atts ?? []) as any[]).flatMap(att => {
    const type = typeById.get(att.type_id);
    if (!type || !personsForType([person], type, fields).length) { return []; }
    return [{ attendance_id: att.id, person_id: person.id, status: type.default_status ?? 0, notes: '' }];
  });
  if (rows.length) {
    const { error } = await db.from('person_attendances').upsert(rows, { onConflict: 'attendance_id,person_id', ignoreDuplicates: true });
    if (error) { console.error('fecg-bridge person coming events failed', error); }
  }
}

async function personSave(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'manage');
  const { db, body } = ctx;
  const p = (body.person ?? {}) as Record<string, unknown>;
  const firstName = must(cleanText(p.firstName, 100) || null, 'name_required');
  const lastName = must(cleanText(p.lastName, 100) || null, 'name_required');
  const email = p.email === undefined ? undefined : cleanEmail(p.email);
  const appId = typeof p.appId === 'string' && p.appId ? p.appId : null;
  const birthday = p.birthday === undefined ? undefined : validDate(p.birthday);
  const notes = p.notes === undefined ? undefined : multilineText(p.notes, 2000);
  const extra = p.extra && typeof p.extra === 'object' && !Array.isArray(p.extra) ? p.extra as Record<string, unknown> : undefined;
  const id = positiveInt(p.id);

  if (id) {
    const person = await personOf(ctx, tenantId, id);
    const update: Record<string, unknown> = { firstName, lastName };
    if (email !== undefined) { update.email = email; }
    if (birthday !== undefined) { update.birthday = birthday; }
    if (notes !== undefined) { update.notes = notes; }
    if (appId) { update.appId = appId; }
    if (extra) { update.additional_fields = { ...(person.additional_fields ?? {}), ...extra }; }
    if (p.groupId !== undefined) {
      const groupId = await groupOf(ctx, tenantId, positiveInt(p.groupId));
      if (groupId !== person.instrument) {
        update.instrument = groupId;
        update.history = [...(person.history ?? []), { date: new Date().toISOString(), text: `Gruppe gewechselt (${actor.label})`, type: HISTORY_GROUP_CHANGE }];
      }
    }
    const { data, error } = await db.from('player').update(update).eq('id', id).eq('tenantId', tenantId).select('*').single();
    check(error, 'player update');
    return { person: data, created: false };
  }

  // Same person already there (account or e-mail): no twin.
  const { data: active } = await db.from('player').select('*').eq('tenantId', tenantId).is('left', null).limit(5000);
  const appKey = typeof extra?.gemeinde_app_id === 'string' ? extra.gemeinde_app_id : null;
  const twin = ((active ?? []) as any[]).find(x =>
    (appKey && x.additional_fields?.gemeinde_app_id === appKey) ||
    (appId && x.appId === appId) ||
    (email && String(x.email ?? '').toLowerCase() === email));
  if (twin) { return { person: twin, created: false, existing: true }; }

  const groupId = await groupOf(ctx, tenantId, positiveInt(p.groupId));
  const joined = validDate(p.joined) ?? new Date().toISOString().slice(0, 10);
  const { data: created, error } = await db
    .from('player')
    .insert({
      id: Math.floor(Math.random() * (999999999999 - 1000000000 + 1)) + 1000000000,
      tenantId,
      firstName,
      lastName,
      email: email ?? null,
      appId,
      instrument: groupId,
      joined,
      birthday: birthday ?? null,
      notes: notes ?? '',
      global_person_id: typeof p.globalPersonId === 'string' && p.globalPersonId ? p.globalPersonId : null,
      history: [{ date: new Date().toISOString(), text: `Angelegt (${actor.label})`, type: HISTORY_OTHER }],
      additional_fields: extra ?? {},
    })
    .select('*')
    .single();
  check(error, 'player insert');
  await addToComingEvents(ctx, tenantId, created);
  return { person: created, created: true };
}

async function personLeave(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'manage');
  const { db, body } = ctx;
  const person = await personOf(ctx, tenantId, must(positiveInt(body.personId)));
  const back = body.date === null;
  const date = back ? null : validDate(body.date) ?? new Date().toISOString().slice(0, 10);
  const history = [...(person.history ?? []), {
    date: new Date().toISOString(),
    text: back ? `Zurückgeholt (${actor.label})` : `Ausgetreten (${actor.label})`,
    type: back ? HISTORY_RETURNED : HISTORY_ARCHIVED,
  }];
  const { error } = await db.from('player').update({ left: date, history }).eq('id', person.id).eq('tenantId', tenantId);
  check(error, 'player leave');
  if (!back) {
    // Like the app when archiving: future Termine lose the person, the past stays.
    const { data: future } = await db.from('attendance').select('id').eq('tenantId', tenantId).gt('date', `${date}T23:59:59`);
    const ids = ((future ?? []) as any[]).map(a => a.id);
    if (ids.length) {
      const { error: delError } = await db.from('person_attendances').delete().eq('person_id', person.id).in('attendance_id', ids);
      check(delError, 'person_attendances leave');
    }
  } else {
    await addToComingEvents(ctx, tenantId, { ...person, left: null });
  }
  return { ok: true };
}

async function personPause(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'manage');
  const { db, body } = ctx;
  const person = await personOf(ctx, tenantId, must(positiveInt(body.personId)));
  const paused = body.paused === true;
  const until = paused ? validDate(body.until) : null;
  const history = [...(person.history ?? []), {
    date: new Date().toISOString(),
    text: paused ? `Pausiert${until ? ` bis ${until}` : ''} (${actor.label})` : `Pause beendet (${actor.label})`,
    type: paused ? HISTORY_PAUSED : HISTORY_UNPAUSED,
  }];
  const { error } = await db.from('player').update({ paused, paused_until: until, history }).eq('id', person.id).eq('tenantId', tenantId);
  check(error, 'player pause');
  if (!paused) { await addToComingEvents(ctx, tenantId, { ...person, paused: false }); }
  return { ok: true };
}

// ---------------------------------------------------------------- sub-groups

async function groupSave(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'manage');
  const { db, body } = ctx;
  const g = (body.group ?? {}) as Record<string, unknown>;
  const name = must(cleanText(g.name, 80) || null, 'name_required');
  const id = positiveInt(g.id);
  const sortOrder = typeof g.sortOrder === 'number' && Number.isInteger(g.sortOrder) ? g.sortOrder : undefined;
  if (id) {
    const { data, error } = await db.from('instruments').update({ name, ...(sortOrder !== undefined ? { sort_order: sortOrder } : {}) })
      .eq('id', id).eq('tenantId', tenantId).select('id, name, maingroup, sort_order').maybeSingle();
    check(error, 'instruments update');
    if (!data) { throw new Fail('not_found', 404); }
    return { group: data };
  }
  const { data, error } = await db.from('instruments')
    .insert({ tenantId, name, maingroup: false, sort_order: sortOrder ?? 100 })
    .select('id, name, maingroup, sort_order').single();
  check(error, 'instruments insert');
  return { group: data };
}

async function groupDelete(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'manage');
  const { db, body } = ctx;
  const groupId = must(positiveInt(body.groupId));
  const { data: group } = await db.from('instruments').select('id, maingroup').eq('id', groupId).eq('tenantId', tenantId).maybeSingle();
  if (!group) { throw new Fail('not_found', 404); }
  if ((group as any).maingroup) { throw new Fail('main_group', 409); }
  const { count } = await db.from('player').select('id', { count: 'exact', head: true }).eq('tenantId', tenantId).eq('instrument', groupId);
  if (count) { throw new Fail('group_not_empty', 409, { count }); }
  const { error } = await db.from('instruments').delete().eq('id', groupId).eq('tenantId', tenantId);
  check(error, 'instruments delete');
  return { ok: true };
}

// ---------------------------------------------------------------- Termine

async function typeOf(ctx: Ctx, tenantId: number, typeId: unknown): Promise<any> {
  const id = must(typeof typeId === 'string' && typeId ? typeId : null, 'invalid_type');
  const { data } = await ctx.db.from('attendance_types').select('*').eq('id', id).eq('tenant_id', tenantId).maybeSingle();
  if (!data) { throw new Fail('invalid_type', 400); }
  return data;
}

async function eventOf(ctx: Ctx, tenantId: number, attendanceId: unknown): Promise<any> {
  const id = must(positiveInt(attendanceId));
  const { data } = await ctx.db.from('attendance').select('*').eq('id', id).eq('tenantId', tenantId).maybeSingle();
  if (!data) { throw new Fail('not_found', 404); }
  return data;
}

async function eventCreate(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'events');
  const { db, body } = ctx;
  const type = await typeOf(ctx, tenantId, body.typeId);
  const dates = Array.isArray(body.dates) ? [...new Set(body.dates.map(validDate))] : [];
  if (!dates.length || dates.length > 200 || dates.some(d => !d)) { throw new Fail('invalid_dates', 400); }
  const start = body.start === undefined ? type.start_time ?? null : validTime(body.start);
  const end = body.end === undefined ? type.end_time ?? null : validTime(body.end);

  const [{ data: persons }, { data: tenant }, { data: absences }] = await Promise.all([
    db.from('player').select('id, instrument, paused, left, pending, additional_fields').eq('tenantId', tenantId).is('left', null).limit(5000),
    db.from('tenants').select('additional_fields').eq('id', tenantId).maybeSingle(),
    db.from('player_absences').select('person_id, from_date, until_date, reason').eq('tenant_id', tenantId),
  ]);
  const invited = personsForType((persons ?? []) as any[], type, ((tenant as any)?.additional_fields ?? []) as any[]);

  const created: { id: number; date: string }[] = [];
  for (const date of dates as string[]) {
    const { data: att, error } = await db.from('attendance').insert({
      tenantId,
      date: berlinNoonIso(date),
      type_id: type.id,
      typeInfo: cleanText(body.title, 200),
      notes: multilineText(body.notes, 2000),
      place: cleanText(body.place, 200) || null,
      start_time: start,
      end_time: end,
      duration_days: type.all_day ? type.duration_days ?? 1 : 1,
      save_in_history: true,
      created_by: actor.userId,
    }).select('id').single();
    check(error, 'attendance insert');
    const rows = invited.map(p => ({
      attendance_id: (att as any).id,
      person_id: p.id,
      ...initialStatus(type, p.id, date, (absences ?? []) as any[]),
    }));
    if (rows.length) {
      const { error: rowsError } = await db.from('person_attendances').insert(rows);
      check(rowsError, 'person_attendances insert');
    }
    created.push({ id: (att as any).id, date });
  }
  return { events: created };
}

async function eventUpdate(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'events');
  const { db, body } = ctx;
  const att = await eventOf(ctx, tenantId, body.attendanceId);
  const update: Record<string, unknown> = {};
  if (body.date !== undefined) { update.date = berlinNoonIso(must(validDate(body.date), 'invalid_date')); }
  if (body.start !== undefined) { update.start_time = body.start === null ? null : must(validTime(body.start), 'invalid_time'); }
  if (body.end !== undefined) { update.end_time = body.end === null ? null : must(validTime(body.end), 'invalid_time'); }
  if (body.title !== undefined) { update.typeInfo = cleanText(body.title, 200); }
  if (body.notes !== undefined) { update.notes = multilineText(body.notes, 2000); }
  if (body.place !== undefined) { update.place = cleanText(body.place, 200) || null; }
  // Gruppenstunde ↔ Sonderstunde in the Gemeinde App (Matthias, 19.12.2026)
  if (body.typeId !== undefined) { update.type_id = (await typeOf(ctx, tenantId, body.typeId)).id; }
  if (!Object.keys(update).length) { return { ok: true }; }
  const { error } = await db.from('attendance').update(update).eq('id', att.id).eq('tenantId', tenantId);
  check(error, 'attendance update');
  if (update.date) {
    await db.from('history').update({ date: update.date }).eq('attendance_id', att.id).eq('tenantId', tenantId);
  }
  return { ok: true };
}

async function eventDelete(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'events');
  const { db } = ctx;
  const att = await eventOf(ctx, tenantId, ctx.body.attendanceId);
  // Like removeAttendance in the app: the database removes the person rows with it.
  const { error } = await db.from('attendance').delete().eq('id', att.id).eq('tenantId', tenantId);
  check(error, 'attendance delete');
  return { ok: true };
}

async function attendanceSet(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'record');
  const { db, body } = ctx;
  const att = await eventOf(ctx, tenantId, body.attendanceId);
  const changes = parseChanges(body.changes);
  if (!changes) { throw new Fail('invalid_changes', 400); }

  const [{ data: rows }, { data: persons }] = await Promise.all([
    db.from('person_attendances').select('id, person_id, status, notes').eq('attendance_id', att.id).limit(5000),
    db.from('player').select('id, instrument, appId').eq('tenantId', tenantId).limit(5000),
  ]);
  const all = (persons ?? []) as any[];
  const own = all.filter(p => actor.userId && p.appId === actor.userId).map(p => p.instrument);
  const groups = actor.system ? null : recordGroups(actor.role, actor.perm, own);
  const allowed = new Set(all.filter(p => !groups || groups.includes(p.instrument)).map(p => p.id as number));
  const current = new Map(((rows ?? []) as any[]).map(r => [r.person_id as number, { status: r.status, notes: r.notes, id: r.id }]));
  const plan = planAttendance(changes, current, allowed);
  if (plan.denied.length) { throw new Fail('forbidden', 403, { personIds: plan.denied }); }

  const now = new Date().toISOString();
  const by = actor.userId ?? null;
  for (const u of plan.updates) {
    const row = current.get(u.personId)!;
    // Only while unchanged since the read: a concurrent change in Attendix wins and is reported.
    const { data, error } = await db.from('person_attendances')
      .update({ status: u.status, notes: u.notes, changed_at: now, changed_by: by })
      .eq('id', (row as any).id)
      .eq('status', row.status)
      .select('id');
    check(error, 'person_attendances update');
    if (!data?.length) { plan.conflicts.push({ personId: u.personId, current: -1, wanted: u.status }); }
  }
  if (plan.inserts.length) {
    const { error } = await db.from('person_attendances').insert(plan.inserts.map(i => ({
      attendance_id: att.id, person_id: i.personId, status: i.status, notes: i.notes, changed_at: now, changed_by: by,
    })));
    check(error, 'person_attendances insert');
  }
  const conflicted = new Set(plan.conflicts.map(c => c.personId));
  return {
    ok: true,
    applied: plan.updates.length + plan.inserts.length - plan.updates.filter(u => conflicted.has(u.personId)).length,
    conflicts: plan.conflicts,
  };
}

// ---------------------------------------------------------------- types

/** Older instances (choirs, orchestras) get the Gemeinde App's Termin types next to their own. */
async function typesEnsure(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'manage');
  const { db } = ctx;
  const { data: existing, error } = await db.from('attendance_types').select('id, name').eq('tenant_id', tenantId);
  check(error, 'attendance_types select');
  const names = new Set(((existing ?? []) as any[]).map(t => String(t.name)));
  const missing = defaultTypes(tenantId).filter(t => !names.has(t.name));
  let created: any[] = [];
  if (missing.length) {
    const { data, error: insertError } = await db.from('attendance_types').insert(missing).select('id, name');
    check(insertError, 'attendance_types insert');
    created = (data ?? []) as any[];
  }
  return { types: [...((existing ?? []) as any[]), ...created] };
}

// ---------------------------------------------------------------- deleting accounts

/**
 * A Gemeinde App account was deleted (Matthias, 18.12.2026): the person stays for the statistics
 * of the past, without anything that names them.
 */
async function personAnonymize(ctx: Ctx, tenantId: number, actor: Actor): Promise<unknown> {
  allow(actor, 'manage');
  const { db, body } = ctx;
  const person = await personOf(ctx, tenantId, must(positiveInt(body.personId)));
  const today = new Date().toISOString().slice(0, 10);
  const { error } = await db.from('player').update({
    firstName: 'Gelöschte',
    lastName: 'Person',
    email: null,
    appId: null,
    birthday: null,
    phone: null,
    telegramId: null,
    notes: '',
    img: null,
    additional_fields: {},
    global_person_id: null,
    left: person.left ?? today,
    history: [{ date: new Date().toISOString(), text: `Anonymisiert (${actor.label})`, type: HISTORY_ARCHIVED }],
  }).eq('id', person.id).eq('tenantId', tenantId);
  check(error, 'player anonymize');
  await db.from('person_attendances').update({ notes: '' }).eq('person_id', person.id);
  return { ok: true };
}

/** Deletes a silent account again: only one the Gemeinde App made and that never signed in. */
async function accountDelete(ctx: Ctx): Promise<unknown> {
  const { db, body } = ctx;
  const userId = must(typeof body.userId === 'string' ? body.userId : null);
  const { data } = await db.auth.admin.getUserById(userId);
  const user = data?.user;
  if (!user) { return { deleted: false }; }
  if (user.last_sign_in_at || user.user_metadata?.source !== 'gemeinde-app') { return { deleted: false }; }
  // Only accounts of this organisation's instances.
  const { data: rows } = await db.from('tenantUsers').select('tenantId').eq('userId', userId);
  const tenants = ((rows ?? []) as any[]).map(r => r.tenantId as number);
  if (tenants.some(t => !ctx.tenantIds.includes(t))) { return { deleted: false }; }
  if (tenants.length) {
    const { error } = await db.from('tenantUsers').delete().eq('userId', userId).in('tenantId', ctx.tenantIds);
    check(error, 'tenantUsers delete account');
  }
  const { error } = await db.auth.admin.deleteUser(userId);
  check(error, 'account delete');
  return { deleted: true };
}
