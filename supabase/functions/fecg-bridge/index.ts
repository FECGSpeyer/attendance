import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  applySelfStatus,
  berlinNow,
  loadAttendanceRules,
  reasonsOf,
  STATUS_NEUTRAL,
} from '../_shared/self-status.ts';
import {
  applyPlanOps,
  EditField,
  EditPlan,
  freshFields,
  planEnd,
  PlanConflict,
  PlanOp,
  PlanOpInvalid,
  withUids,
} from '../_shared/plan-edit.ts';
import { allPages, chunk } from '../_shared/paging.ts';
import { dropArchived } from '../_shared/archived.ts';
import { GRUPPEN_ACTIONS, handleGruppen } from './gruppen.ts';

// Bridge for the Gemeinde App (FECG Speyer, FECG Schwegenheim). Auth: header x-gemeinde-app-key,
// of which tenant_groups stores only the SHA-256.
//
// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD   ORG plans with "Beamer-Datei nötig" per row
//                                      (default: today until 8 weeks ahead), plus the
//                                      20 most recent plans before `from` (past: true).
//                                      Also `ensembles` (the org's tenants) and `events`
//                                      (every Termin of those tenants in [from, to], any
//                                      type, with its Attendix link) so the Gemeinde App
//                                      can link its calendar entries to them.
//                                      With `groups=1` plans of a single ensemble come too (`orgPlan: false`,
//                                      `ensembleId`, `leaders` = Attendix accounts of its
//                                      Admins/Verantwortliche, `leaderPersons` = their
//                                      persons there); the Gemeinde App shows them
//                                      only to those.
// POST { action: 'point', plan, field, file }   SongBeamer file of a Programmpunkt
// POST { action: 'song', songId, file }         SongBeamer file of a Werk
//   file = { name, path } or null to remove it. Points are written through the SQL function
//   fecg_set_beamer_file (supabase/sql/add_gemeinde_app_write.sql), so a concurrent save in
//   Attendix keeps the file.
//
// Editing Ablaufpläne from the Gemeinde App (2026-11-26), only ORG plans of the key's organisation:
// POST { action: 'plan_edit', plan, ops }        small changes per row (see _shared/plan-edit.ts);
//                                                 409 { error: 'conflict', uids, plan } when the same row
//                                                 was changed meanwhile. Answers { ok, plan } (same shape as GET).
// POST { action: 'plan_create', date, time, title?, fields?, unpublished? }
//                                                 a free ORG plan (shared_plans) of the organisation; `fields`
//                                                 from a template or a copy get fresh ids. Answers { ok, plan }.
// POST { action: 'plan_delete', plan }            removes the plan (the Termin itself stays).
// POST { action: 'plan_make_org', plan }          turns the plans of a single ensemble's Termin into ORG plans
//                                                 (attendance.is_org_plan, 2026-12-20). Answers { ok: true }.
// POST { action: 'songs', attendanceIds?, q? }  Werke for the Gemeinde App point editor (2026-12-07): those entered
//                                                 in the history of the given Termine (`planned`, with the conductor and
//                                                 the instance) and a search in the repertoire of all the org's
//                                                 instances by name/number/composer (`found`, at most 20).
// POST { action: 'planning' }                     the organisation's plan templates and fields.
// POST { action: 'planning_save', kind: 'templates' | 'fields', old, value }
//                                                 replaces them when `old` is still current, else 409 + current.
// Plans carry `unpublished: true` while only their editors may see them.
//
// Group management of the Gemeinde App (2026-12-18): tenant_create, account_ensure, login_link, role_set,
// tenant_overview, person_save/leave/pause, group_save/delete, event_create/update/delete, attendance_set;
// see gruppen.ts.
//
// Attendance card in the Gemeinde App group chats (2026-11-21):
// POST { action: 'live_skip', personIds, userIds? } persons (or linked Attendix accounts) who show the running plan
//                                                 as a Live Activity in the Gemeinde App; live-activity-tick skips
//                                                 them for ORG plans and, as leaders, for group plans (the whole
//                                                 list is replaced). -> { ok, count }
// POST { action: 'live_skip_info', personIds, userIds }  diagnosis (Gemeinde App „Status prüfen“, 2026-12-23):
//                                                 the persons of these accounts in the org's tenants, whether
//                                                 the skip list has them and whether they lead the ensemble.
//                                                 -> { skipCount, persons: [{ tenant, personId, inSkip, leader }] }
// POST { action: 'persons' }                      active persons of all the org's tenants, so
//                                                 the Gemeinde App can link them to its members
//                                                 (email and Microsoft oid of the account, if any).
// POST { action: 'attendance', attendanceId }     one Termin with deadline, allowed statuses,
//                                                 reasons and every person's status.
// POST { action: 'status', attendanceId, personId, status: 'present' | 'late' | 'excused', reason? }
//                                                 the same as a self sign-in / sign-out in Attendix
//                                                 (same rules, same notification via quick-processor).
//                                                 A person needs no Attendix account for this.
// POST { action: 'groups', ensembleId }          groups (voices/instruments) of one tenant, for
//                                                 creating a person from the Gemeinde App.
// POST { action: 'create_person', ensembleId, groupId, firstName, lastName, email? }
//                                                 adds a person without creating an account and without
//                                                 any email. If an Attendix account with that email exists,
//                                                 the person is linked to it right away. An active person
//                                                 with the same email or account is returned instead
//                                                 (existing: true). The person is added to all upcoming
//                                                 Termine like in Attendix.

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

interface BeamerFile { name: string; path: string; linkedAt?: string }

interface FieldSelection {
  id: string;
  uid?: string;
  name: string;
  time: string;
  conductor?: string;
  info?: string;
  techInfo?: string;
  songId?: number;
  isGroup?: boolean;
  groupId?: string;
  needsBeamer?: boolean;
  beamerFile?: BeamerFile;
}

interface Plan { time?: string; end?: string; title?: string; label?: string; day?: number; fields?: FieldSelection[]; unpublished?: boolean }

const PAST_PLANS_LIMIT = 20;
const LEADER_ROLES = [1, 5]; // ADMIN, RESPONSIBLE (same as live-activity-tick)
const EVENTS_LIMIT = 2000;
const AGENDA_ITEMS_PLACEHOLDER_ID = 'agenda-items-placeholder';
const AUTO_BEAMER_WORDS = /lied|gedicht/i;

// Same rule as src/app/utilities/plan-beamer.ts, keep both in sync.
function needsBeamer(f: FieldSelection): boolean {
  if (f.id.includes('noteFld') || f.isGroup || f.id === AGENDA_ITEMS_PLACEHOLDER_ID) { return false; }
  return f.needsBeamer ?? (!!f.songId || AUTO_BEAMER_WORDS.test(f.name ?? ''));
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function validDate(s: string | null): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

/** Rows saved before the link have no uid yet; fall back to id plus occurrence. */
function rowUid(f: FieldSelection, seen: Map<string, number>): string {
  if (f.uid) { return f.uid; }
  const n = (seen.get(f.id) ?? 0) + 1;
  seen.set(f.id, n);
  return n > 1 ? `${f.id}#${n}` : f.id;
}

function mapFields(fields: FieldSelection[], beamerActive: boolean, songFiles: Map<number, BeamerFile>) {
  const seen = new Map<string, number>();
  const uids = fields.map(f => rowUid(f, seen));
  // Unterpunkte point at their head by id; the Gemeinde App works with uids.
  const headUid = new Map<string, string>();
  fields.forEach((f, i) => { if (f.isGroup) { headUid.set(f.id, uids[i]); } });
  return fields.map((f, i) => ({
    uid: uids[i],
    kind: f.isGroup ? 'block' : f.id.includes('noteFld') ? 'note' : 'item',
    name: f.name,
    minutes: f.isGroup ? 0 : (Number(f.time) || 0),
    conductor: f.conductor || null,
    info: f.info || null,
    // Only for Technik; the Gemeinde App hides it from normal viewers.
    techInfo: f.techInfo || null,
    note: f.id.includes('noteFld'),
    isGroup: !!f.isGroup,
    groupUid: f.groupId ? headUid.get(f.groupId) ?? f.groupId : null,
    songId: f.songId ?? null,
    beamerAuto: f.needsBeamer === undefined,
    needsBeamer: beamerActive && needsBeamer(f),
    beamerFile: f.beamerFile ?? null,
    songBeamerFile: f.songId ? songFiles.get(Number(f.songId)) ?? null : null,
  }));
}

interface Org {
  id: number;
  name: string;
  beamer_files_enabled: boolean;
  logo_url?: string | null;
  branding_text?: string | null;
}

interface Branding { logoUrl: string | null; text: string | null }

/** Same source as DbService.getBrandingSource: the organisation, else the tenant. */
function branding(org: Org, tenant?: { logo_url?: string | null; branding_text?: string | null }): Branding | null {
  const source = org.logo_url || org.branding_text ? org : tenant;
  if (!source?.logo_url && !source?.branding_text?.trim()) { return null; }
  return { logoUrl: source.logo_url || null, text: source.branding_text?.trim() || null };
}

async function orgForKey(req: Request): Promise<Org | null> {
  const key = req.headers.get('x-gemeinde-app-key');
  if (!key || !key.startsWith('atx_')) { return null; }
  const { data } = await supabase
    .from('tenant_groups')
    .select('id, name, beamer_files_enabled, logo_url, branding_text')
    .eq('gemeinde_app_key_hash', await sha256(key))
    .eq('fecg_link_enabled', true)
    .maybeSingle();
  return (data as Org | null) ?? null;
}

/// SongBeamer files of the Werke [songIds], only Werke of the org's tenants
/// (a plan could name the id of a Werk of another group).
async function beamerFilesOf(songIds: number[], tenantIds: number[]): Promise<Map<number, BeamerFile>> {
  const files = new Map<number, BeamerFile>();
  const ids = [...new Set(songIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (!ids.length || !tenantIds.length) { return files; }
  for (const part of chunk(ids)) {
    const { data, error } = await supabase.from('songs').select('id, beamer_file').in('id', part).in('tenantId', tenantIds);
    if (error) { throw error; }
    (data ?? []).forEach((s: any) => s.beamer_file && files.set(Number(s.id), s.beamer_file));
  }
  return files;
}

/// Group names by id, only groups of [tenantIds].
async function groupNamesOf(groupIds: number[], tenantIds: number[]): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  const ids = [...new Set(groupIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (!ids.length || !tenantIds.length) { return names; }
  for (const part of chunk(ids)) {
    const { data, error } = await supabase.from('instruments').select('id, name').in('id', part).in('tenantId', tenantIds);
    if (error) { throw error; }
    (data ?? []).forEach((g: any) => names.set(g.id, g.name));
  }
  return names;
}

async function orgTenantIds(orgId: number): Promise<number[]> {
  const { data } = await supabase.from('tenant_group_tenants').select('tenant_id').eq('tenant_group', orgId);
  return (data ?? []).map((t: any) => t.tenant_id);
}

/** { name, path } of an .sng, or null; anything else is rejected (undefined). */
function parseFile(raw: unknown): BeamerFile | null | undefined {
  if (raw === null) { return null; }
  if (!raw || typeof raw !== 'object') { return undefined; }
  const { name, path } = raw as Record<string, unknown>;
  if (typeof name !== 'string' || typeof path !== 'string') { return undefined; }
  const n = name.trim();
  const p = path.trim();
  if (!n || n.length > 200 || !p || p.length > 400 || !/\.sng$/i.test(p)) { return undefined; }
  return { name: n, path: p, linkedAt: new Date().toISOString() };
}

async function handleWrite(req: Request, org: Org): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  if (GRUPPEN_ACTIONS.has(String(body.action))) { return handleGruppen(supabase, org, await orgTenantIds(org.id), body); }
  if (body.action === 'persons') { return handlePersons(org); }
  if (body.action === 'attendance') { return handleAttendance(org, body); }
  if (body.action === 'status') { return handleStatus(org, body); }
  if (body.action === 'groups') { return handleGroups(org, body); }
  if (body.action === 'create_person') { return handleCreatePerson(org, body); }
  if (body.action === 'plan_edit') { return handlePlanEdit(org, body); }
  if (body.action === 'plan_create') { return handlePlanCreate(org, body); }
  if (body.action === 'plan_delete') { return handlePlanDelete(org, body); }
  if (body.action === 'plan_make_org') { return handlePlanMakeOrg(org, body); }
  if (body.action === 'live_skip') { return handleLiveSkip(org, body); }
  if (body.action === 'live_skip_info') { return handleLiveSkipInfo(org, body); }
  if (body.action === 'planning') { return handlePlanning(org); }
  if (body.action === 'songs') { return handleSongs(org, body); }
  if (body.action === 'planning_save') { return handlePlanningSave(org, body); }
  const file = parseFile(body.file);
  if (file === undefined) {
    return json({ error: 'invalid_file' }, 400);
  }
  const tenantIds = await orgTenantIds(org.id);

  if (body.action === 'song') {
    const songId = Number(body.songId);
    if (!Number.isInteger(songId) || !tenantIds.length) { return json({ error: 'not_found' }, 404); }
    const { data, error } = await supabase
      .from('songs')
      .update({ beamer_file: file })
      .eq('id', songId)
      .in('tenantId', tenantIds)
      .select('id');
    if (error) {
      console.error('fecg-bridge song write failed', error);
      return json({ error: 'write_failed' }, 500);
    }
    return data?.length ? json({ ok: true, file }) : json({ error: 'not_found' }, 404);
  }

  if (body.action !== 'point') {
    return json({ error: 'invalid_action' }, 400);
  }
  const planUid = String(body.plan ?? '');
  const fieldUid = String(body.field ?? '');
  if (!fieldUid || fieldUid.length > 80) { return json({ error: 'not_found' }, 404); }

  let args: { p_attendance_id: number | null; p_plan_index: number; p_shared_plan_id: string | null };
  const att = /^att-(\d+)-(\d+)$/.exec(planUid);
  if (att) {
    const { data: row } = await supabase
      .from('attendance')
      .select('id, tenantId, is_org_plan')
      .eq('id', Number(att[1]))
      .maybeSingle();
    if (!row || !row.is_org_plan || !tenantIds.includes(row.tenantId)) { return json({ error: 'not_found' }, 404); }
    args = { p_attendance_id: row.id, p_plan_index: Number(att[2]), p_shared_plan_id: null };
  } else if (planUid.startsWith('adhoc-')) {
    const { data: row } = await supabase
      .from('shared_plans')
      .select('id, org_id')
      .eq('id', planUid.slice('adhoc-'.length))
      .maybeSingle();
    if (!row || row.org_id !== org.id) { return json({ error: 'not_found' }, 404); }
    args = { p_attendance_id: null, p_plan_index: 0, p_shared_plan_id: row.id };
  } else {
    return json({ error: 'not_found' }, 404);
  }

  const { data: ok, error } = await supabase.rpc('fecg_set_beamer_file', {
    ...args,
    p_field_uid: fieldUid,
    p_file: file,
  });
  if (error) {
    console.error('fecg-bridge point write failed', error);
    return json({ error: 'write_failed' }, 500);
  }
  return ok ? json({ ok: true, file }) : json({ error: 'not_found' }, 404);
}

// ---------------------------------------------------------------------------
// Editing plans (Gemeinde App)

const CAS_TRIES = 4;

type PlanRef =
  | { kind: 'attendance'; id: number; index: number; tenantId: number; list: Plan[]; plan: Plan }
  | { kind: 'adhoc'; id: string; plan: Plan };

/** The plan as Attendix holds it right now, or null when it is not an ORG plan of this org. */
async function loadPlanRef(org: Org, uid: string): Promise<PlanRef | null> {
  const att = /^att-(\d+)-(\d+)$/.exec(uid);
  if (att) {
    const tenantIds = await orgTenantIds(org.id);
    const { data: row } = await supabase
      .from('attendance')
      .select('id, tenantId, is_org_plan, plan, extra_plans')
      .eq('id', Number(att[1]))
      .maybeSingle();
    // ORG plans and plans of a single ensemble of the org (the Gemeinde App lets only that
    // ensemble's leaders edit those).
    if (!row || !tenantIds.includes(row.tenantId)) { return null; }
    const list = [row.plan, ...(Array.isArray(row.extra_plans) ? row.extra_plans : [])].filter(Boolean) as Plan[];
    const index = Number(att[2]);
    if (!list[index]) { return null; }
    return { kind: 'attendance', id: row.id, index, tenantId: row.tenantId, list, plan: list[index] };
  }
  if (uid.startsWith('adhoc-')) {
    const { data: row } = await supabase
      .from('shared_plans')
      .select('id, org_id, plan_title, date, time, end_time, fields, unpublished')
      .eq('id', uid.slice('adhoc-'.length))
      .maybeSingle();
    if (!row || row.org_id !== org.id) { return null; }
    return { kind: 'adhoc', id: row.id, plan: sharedPlanJson(row) };
  }
  return null;
}

/** Same object as fecg_shared_plan_json in SQL (compare-and-swap compares exactly this). */
function sharedPlanJson(row: any): Plan {
  return {
    title: row.plan_title ?? null,
    date: row.date ?? null,
    time: row.time ?? null,
    end: row.end_time ?? null,
    fields: row.fields ?? [],
    unpublished: row.unpublished === true,
  } as Plan;
}

/** Writes `next` when the plan is still `ref.plan`; false = someone saved meanwhile. */
async function casPlan(org: Org, ref: PlanRef, next: Plan | null): Promise<boolean> {
  if (ref.kind === 'attendance') {
    const list = [...ref.list];
    if (next) { list[ref.index] = next; } else { list.splice(ref.index, 1); }
    const { data, error } = await supabase.rpc('fecg_cas_attendance_plans', {
      p_attendance_id: ref.id,
      p_old: ref.list,
      p_new: list,
    });
    if (error) { throw error; }
    return data === true;
  }
  const { data, error } = await supabase.rpc('fecg_cas_shared_plan', {
    p_id: ref.id,
    p_org_id: org.id,
    p_old: ref.plan,
    p_new: next,
  });
  if (error) { throw error; }
  return data === true;
}

/** One plan in the shape of the GET answer (fields with uid, kind, Beamer state). */
async function planOut(org: Org, uid: string, plan: Plan): Promise<Record<string, unknown>> {
  const songIds = (plan.fields ?? []).map(f => Number(f.songId)).filter((id) => id > 0);
  const songFiles = await beamerFilesOf(songIds, await orgTenantIds(org.id));
  return {
    uid,
    title: plan.title ?? null,
    time: plan.time ?? null,
    end: plan.end ?? null,
    unpublished: plan.unpublished === true,
    fields: mapFields(plan.fields ?? [], !!org.beamer_files_enabled, songFiles),
  };
}

async function handlePlanEdit(org: Org, body: Record<string, unknown>): Promise<Response> {
  const uid = String(body.plan ?? '');
  const ops = body.ops as PlanOp[];
  for (let attempt = 0; attempt < CAS_TRIES; attempt++) {
    const ref = await loadPlanRef(org, uid);
    if (!ref) { return json({ error: 'not_found' }, 404); }
    let next: EditPlan;
    try {
      next = applyPlanOps(ref.plan as EditPlan, ops);
    } catch (e) {
      if (e instanceof PlanConflict) {
        return json({ error: 'conflict', uids: e.uids, plan: await planOut(org, uid, ref.plan) }, 409);
      }
      if (e instanceof PlanOpInvalid) { return json({ error: e.message }, 400); }
      throw e;
    }
    try {
      if (await casPlan(org, ref, next as Plan)) {
        return json({ ok: true, plan: await planOut(org, uid, next as Plan) });
      }
    } catch (e) {
      console.error('fecg-bridge plan_edit failed', e);
      return json({ error: 'write_failed' }, 500);
    }
  }
  return json({ error: 'busy' }, 409);
}

async function handlePlanCreate(org: Org, body: Record<string, unknown>): Promise<Response> {
  const date = String(body.date ?? '');
  const time = String(body.time ?? '');
  if (!validDate(date) || !/^\d{2}:\d{2}$/.test(time)) { return json({ error: 'invalid_time' }, 400); }
  const title = String(body.title ?? '').trim().slice(0, 300) || null;
  const fields = withUids(freshFields(body.fields));
  const end = planEnd({ time, fields }) ?? time;
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const { error } = await supabase.from('shared_plans').insert({
    id,
    edit_key: crypto.randomUUID().replace(/-/g, '').slice(0, 12),
    plan_title: title,
    date,
    time,
    end_time: end,
    fields,
    org_id: org.id,
    unpublished: body.unpublished === true,
  });
  if (error) {
    console.error('fecg-bridge plan_create failed', error);
    return json({ error: 'write_failed' }, 500);
  }
  const plan = { title, date, time, end, fields, unpublished: body.unpublished === true } as Plan;
  return json({ ok: true, plan: { ...(await planOut(org, `adhoc-${id}`, plan)), date } });
}

async function handlePlanDelete(org: Org, body: Record<string, unknown>): Promise<Response> {
  const uid = String(body.plan ?? '');
  for (let attempt = 0; attempt < CAS_TRIES; attempt++) {
    const ref = await loadPlanRef(org, uid);
    if (!ref) { return json({ ok: true }); }
    try {
      if (await casPlan(org, ref, null)) { return json({ ok: true }); }
    } catch (e) {
      console.error('fecg-bridge plan_delete failed', e);
      return json({ error: 'write_failed' }, 500);
    }
  }
  return json({ error: 'busy' }, 409);
}

/** Group plan -> ORG plan: the flag belongs to the Termin, like the switch in Attendix's planning page. */
async function handlePlanMakeOrg(org: Org, body: Record<string, unknown>): Promise<Response> {
  const ref = await loadPlanRef(org, String(body.plan ?? ''));
  if (!ref) { return json({ error: 'not_found' }, 404); }
  if (ref.kind !== 'attendance') { return json({ ok: true }); } // free plans are ORG plans already
  const { error } = await supabase
    .from('attendance')
    .update({ is_org_plan: true })
    .eq('id', ref.id)
    .eq('tenantId', ref.tenantId);
  if (error) {
    console.error('fecg-bridge plan_make_org failed', error);
    return json({ error: 'write_failed' }, 500);
  }
  return json({ ok: true });
}

const PLANNING_COLUMNS = { templates: 'planning_templates', fields: 'default_fields' } as const;

async function handlePlanning(org: Org): Promise<Response> {
  const { data, error } = await supabase
    .from('tenant_groups')
    .select('planning_templates, default_fields')
    .eq('id', org.id)
    .maybeSingle();
  if (error) { return json({ error: 'load_failed' }, 500); }
  return json({ templates: data?.planning_templates ?? [], fields: data?.default_fields ?? [] });
}

/** Templates are whole plans, fields single rows; both are checked loosely and get uids. */
function cleanPlanning(kind: 'templates' | 'fields', value: unknown): unknown[] | null {
  if (!Array.isArray(value) || value.length > 200) { return null; }
  if (kind === 'fields') {
    return withUids(value.filter(f => f && typeof f === 'object' && String((f as any).name ?? '').trim()) as EditField[])
      .map(f => ({ ...f, id: String(f.id || `fld-${crypto.randomUUID()}`), name: String(f.name).slice(0, 300), time: String(f.time ?? '0') }));
  }
  return value.filter(t => t && typeof t === 'object').map(t => {
    const tpl = t as Record<string, unknown>;
    const fields = Array.isArray(tpl.fields) ? withUids(tpl.fields as EditField[]) : [];
    const time = typeof tpl.time === 'string' ? tpl.time : undefined;
    return { ...tpl, title: String(tpl.title ?? '').slice(0, 300) || undefined, time, end: planEnd({ time, fields }) ?? tpl.end, fields };
  });
}

async function handlePlanningSave(org: Org, body: Record<string, unknown>): Promise<Response> {
  const kind = body.kind === 'fields' ? 'fields' : body.kind === 'templates' ? 'templates' : null;
  if (!kind) { return json({ error: 'invalid_kind' }, 400); }
  const value = cleanPlanning(kind, body.value);
  if (!value) { return json({ error: 'invalid_value' }, 400); }
  const { data: ok, error } = await supabase.rpc('fecg_cas_org_planning', {
    p_org_id: org.id,
    p_column: PLANNING_COLUMNS[kind],
    p_old: body.old ?? [],
    p_new: value,
  });
  if (error) {
    console.error('fecg-bridge planning_save failed', error);
    return json({ error: 'write_failed' }, 500);
  }
  if (!ok) {
    const current = await (await handlePlanning(org)).json();
    return json({ error: 'conflict', ...current }, 409);
  }
  return json({ ok: true, [kind]: value });
}

// ---------------------------------------------------------------------------
// Attendance card (Gemeinde App group chats)

// Status values, rules and the self sign-in / sign-out live in ../_shared/self-status.ts
// (shared with the Telegram card in attendix-bot).

const SONG_COLUMNS = 'id, tenantId, name, number, prefix, composer, beamer_file';

function songOut(s: any, tenants: Map<number, string>, conductor?: string) {
  return {
    id: s.id as number,
    name: s.name as string,
    number: s.number ?? null,
    prefix: s.prefix ?? null,
    composer: s.composer ?? null,
    tenantId: s.tenantId as number,
    tenant: tenants.get(s.tenantId) ?? null,
    conductor: conductor || null,
    beamerFile: s.beamer_file ?? null,
  };
}

async function handleSongs(org: Org, body: Record<string, unknown>): Promise<Response> {
  const tenantIds = await orgTenantIds(org.id);
  if (!tenantIds.length) { return json({ planned: [], found: [] }); }
  const { data: tn } = await supabase.from('tenants').select('id, shortName, longName').in('id', tenantIds);
  const tenants = new Map<number, string>(((tn ?? []) as any[]).map(t => [t.id as number, (t.longName || t.shortName || '') as string]));

  const planned: ReturnType<typeof songOut>[] = [];
  const ids = Array.isArray(body.attendanceIds)
    ? [...new Set(body.attendanceIds.map(Number).filter(n => Number.isSafeInteger(n) && n > 0))].slice(0, 50) : [];
  if (ids.length) {
    const { data: his, error } = await supabase
      .from('history')
      .select('songId, otherConductor, person_id(firstName, lastName), song:songId(' + SONG_COLUMNS + ')')
      .in('attendance_id', ids)
      .in('tenantId', tenantIds)
      .limit(200);
    if (error) {
      console.error('fecg-bridge songs history failed', error);
      return json({ error: 'load_failed' }, 500);
    }
    const seen = new Set<number>();
    for (const h of (his ?? []) as any[]) {
      if (!h.song || seen.has(h.songId)) { continue; }
      seen.add(h.songId);
      const conductor = h.person_id ? `${h.person_id.firstName} ${h.person_id.lastName}`.trim() : (h.otherConductor ?? '');
      planned.push(songOut(h.song, tenants, conductor));
    }
  }

  const found: ReturnType<typeof songOut>[] = [];
  const q = typeof body.q === 'string' ? body.q.trim().replace(/[%,()]/g, ' ').slice(0, 80) : '';
  if (q.length >= 2) {
    const { data, error } = await supabase
      .from('songs')
      .select(SONG_COLUMNS)
      .in('tenantId', tenantIds)
      .or(`name.ilike.%${q}%,composer.ilike.%${q}%`)
      .order('name')
      .limit(20);
    if (error) {
      console.error('fecg-bridge songs search failed', error);
      return json({ error: 'load_failed' }, 500);
    }
    (data ?? []).forEach((song: any) => found.push(songOut(song, tenants)));
  }
  return json({ planned, found });
}

async function handleLiveSkipInfo(org: Org, body: Record<string, unknown>): Promise<Response> {
  const ids = (Array.isArray(body.personIds) ? body.personIds : []).slice(0, 50)
    .map(Number).filter(n => Number.isSafeInteger(n) && n > 0);
  const accounts = (Array.isArray(body.userIds) ? body.userIds : []).slice(0, 20)
    .map(u => String(u).trim().toLowerCase()).filter(u => /^[0-9a-f-]{36}$/.test(u));
  const tenantIds = await orgTenantIds(org.id);
  const { data: skip } = await supabase.from('gemeinde_app_live_skip').select('person_id').eq('org_id', org.id);
  const inSkip = new Set((skip ?? []).map((r: any) => Number(r.person_id)));
  const persons = new Map<number, any>();
  if (tenantIds.length && (ids.length || accounts.length)) {
    const filters = [
      ...(ids.length ? [`id.in.(${ids.join(',')})`] : []),
      ...(accounts.length ? [`appId.in.(${accounts.join(',')})`] : []),
    ];
    const { data, error } = await supabase.from('player').select('id, tenantId, appId')
      .in('tenantId', tenantIds).or(filters.join(','));
    if (error) { return json({ error: 'load_failed' }, 500); }
    (data ?? []).forEach((p: any) => persons.set(Number(p.id), p));
  }
  const apps = [...new Set([...persons.values()].map(p => p.appId).filter(Boolean))];
  const { data: roles } = apps.length
    ? await supabase.from('tenantUsers').select('tenantId, userId, role').in('userId', apps).in('tenantId', tenantIds)
    : { data: [] };
  const roleOf = new Map((roles ?? []).map((r: any) => [`${r.tenantId}:${r.userId}`, Number(r.role)]));
  const { data: tn } = tenantIds.length
    ? await supabase.from('tenants').select('id, shortName').in('id', tenantIds)
    : { data: [] };
  const names = new Map((tn ?? []).map((t: any) => [Number(t.id), String(t.shortName ?? t.id)]));
  return json({
    skipCount: inSkip.size,
    persons: [...persons.values()].map(p => ({
      tenant: names.get(Number(p.tenantId)) ?? String(p.tenantId),
      personId: Number(p.id),
      account: Boolean(p.appId),
      inSkip: inSkip.has(Number(p.id)),
      leader: LEADER_ROLES.includes(roleOf.get(`${p.tenantId}:${p.appId}`) ?? 0),
    })),
  });
}

async function handleLiveSkip(org: Org, body: Record<string, unknown>): Promise<Response> {
  if (!Array.isArray(body.personIds) || body.personIds.length > 5000) { return json({ error: 'invalid_ids' }, 400); }
  const userIds = Array.isArray(body.userIds) ? body.userIds : [];
  if (userIds.length > 5000) { return json({ error: 'invalid_ids' }, 400); }
  const ids = [...new Set(body.personIds.map(Number).filter(n => Number.isSafeInteger(n) && n > 0))];
  const accounts = [...new Set(userIds.map(u => String(u).trim().toLowerCase()).filter(u => /^[0-9a-f-]{36}$/.test(u)))];
  const tenantIds = await orgTenantIds(org.id);
  const valid = new Set<number>();
  if (ids.length && tenantIds.length) {
    const { data, error } = await supabase.from('player').select('id').in('id', ids).in('tenantId', tenantIds);
    if (error) { return json({ error: 'load_failed' }, 500); }
    (data ?? []).forEach((p: any) => valid.add(p.id as number));
  }
  // Linked Attendix accounts (Gemeinde App 1.283): their persons in the org's ensembles.
  for (const part of chunk(accounts)) {
    if (!tenantIds.length) { break; }
    const { data, error } = await supabase.from('player').select('id').in('appId', part).in('tenantId', tenantIds);
    if (error) { return json({ error: 'load_failed' }, 500); }
    (data ?? []).forEach((p: any) => valid.add(p.id as number));
  }
  const { error: delError } = await supabase.from('gemeinde_app_live_skip').delete().eq('org_id', org.id);
  if (delError) {
    console.error('fecg-bridge live_skip failed', delError);
    return json({ error: 'write_failed' }, 500);
  }
  if (valid.size) {
    const { error } = await supabase.from('gemeinde_app_live_skip').insert([...valid].map(id => ({ org_id: org.id, person_id: id })));
    if (error) {
      console.error('fecg-bridge live_skip failed', error);
      return json({ error: 'write_failed' }, 500);
    }
  }
  return json({ ok: true, count: valid.size });
}

async function handlePersons(org: Org): Promise<Response> {
  const tenantIds = await orgTenantIds(org.id);
  if (!tenantIds.length) { return json({ persons: [] }); }
  let data: any[];
  let groupNames: Map<number, string>;
  try {
    // Page by page (PostgREST returns at most 1000 rows per request).
    data = await allPages<any>((from, to) => supabase
      .from('player')
      .select('id, tenantId, firstName, lastName, email, appId, instrument, pending, left')
      .in('tenantId', tenantIds)
      .is('left', null)
      .order('id')
      .range(from, to));
    // Group names for the admin list ("Klarinette").
    groupNames = await groupNamesOf(data.filter(p => !p.pending).map(p => Number(p.instrument)), tenantIds);
  } catch (error) {
    console.error('fecg-bridge persons failed', error);
    return json({ error: 'load_failed' }, 500);
  }
  const rows = data.filter(p => !p.pending);

  // Account email and Microsoft oid (Teams sign-in) for the automatic link.
  // One page of 1000 accounts per call instead of one call per account (the per-account
  // lookups took longer than the Gemeinde App waits).
  const accounts = new Map<string, { email: string | null; msOid: string | null }>();
  const appIds = new Set(rows.map(p => p.appId).filter(Boolean) as string[]);
  for (let page = 1; appIds.size && page <= 50; page++) {
    const { data: list, error: listError } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (listError) {
      console.error('fecg-bridge persons listUsers failed', listError);
      break;
    }
    const users = list?.users ?? [];
    for (const u of users) {
      if (appIds.has(u.id)) {
        accounts.set(u.id, {
          email: u.email ?? null,
          msOid: typeof u.app_metadata?.msoid === 'string' ? u.app_metadata.msoid : null,
        });
      }
    }
    if (users.length < 1000 || accounts.size >= appIds.size) { break; }
  }

  return json({
    persons: rows.map(p => ({
      id: p.id,
      ensembleId: p.tenantId,
      firstName: p.firstName ?? '',
      lastName: p.lastName ?? '',
      email: p.email || null,
      accountEmail: p.appId ? accounts.get(p.appId)?.email ?? null : null,
      msOid: p.appId ? accounts.get(p.appId)?.msOid ?? null : null,
      group: p.instrument != null ? groupNames.get(p.instrument) ?? null : null,
    })),
  });
}

async function handleGroups(org: Org, body: Record<string, unknown>): Promise<Response> {
  const tenantId = Number(body.ensembleId);
  const tenantIds = await orgTenantIds(org.id);
  if (!Number.isInteger(tenantId) || !tenantIds.includes(tenantId)) { return json({ error: 'not_found' }, 404); }
  const { data, error } = await supabase
    .from('instruments')
    .select('id, name, maingroup, sort_order')
    .eq('tenantId', tenantId)
    .order('sort_order', { ascending: true, nullsFirst: false })
    .order('name', { ascending: true });
  if (error) {
    console.error('fecg-bridge groups failed', error);
    return json({ error: 'load_failed' }, 500);
  }
  return json({
    groups: ((data ?? []) as any[]).map(g => ({ id: g.id, name: g.name ?? '', main: !!g.maingroup })),
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLE_PLAYER = 2;
const ROLE_RESPONSIBLE = 5;

function personOut(p: any, group: string | null, existing: boolean) {
  return {
    existing,
    person: {
      id: p.id,
      ensembleId: p.tenantId,
      firstName: p.firstName ?? '',
      lastName: p.lastName ?? '',
      email: p.email || null,
      group,
    },
  };
}

async function handleCreatePerson(org: Org, body: Record<string, unknown>): Promise<Response> {
  const tenantId = Number(body.ensembleId);
  const groupId = Number(body.groupId);
  const firstName = String(body.firstName ?? '').trim().slice(0, 100);
  const lastName = String(body.lastName ?? '').trim().slice(0, 100);
  const emailRaw = String(body.email ?? '').trim().toLowerCase();
  const email = EMAIL_RE.test(emailRaw) && emailRaw.length <= 200 ? emailRaw : null;
  if (!firstName || !lastName) { return json({ error: 'name_required' }, 400); }

  const tenantIds = await orgTenantIds(org.id);
  if (!Number.isInteger(tenantId) || !tenantIds.includes(tenantId)) { return json({ error: 'not_found' }, 404); }
  const { data: group } = await supabase
    .from('instruments')
    .select('id, name, maingroup')
    .eq('id', groupId)
    .eq('tenantId', tenantId)
    .maybeSingle();
  if (!group) { return json({ error: 'invalid_group' }, 400); }
  const groupName = (group as any).name ?? null;

  // Existing account with this email: link instead of creating one (no email is sent).
  let appId: string | null = null;
  if (email) {
    const { data: users } = await supabase.rpc('get_user_id_by_email', { email });
    appId = (users as any[] | null)?.[0]?.id ?? null;
  }

  // Already there (active): same account or same email in this tenant.
  let active: any[];
  try {
    active = await allPages<any>((from, to) => supabase
      .from('player')
      .select('id, tenantId, firstName, lastName, email, appId, instrument, left')
      .eq('tenantId', tenantId)
      .is('left', null)
      .order('id')
      .range(from, to));
  } catch (error) {
    console.error('fecg-bridge create_person lookup failed', error);
    return json({ error: 'load_failed' }, 500);
  }
  const twin = active.find(p =>
    (appId && p.appId === appId) || (email && String(p.email ?? '').trim().toLowerCase() === email));
  if (twin) {
    let twinGroup: string | null = null;
    if (twin.instrument != null) {
      const { data: g } = await supabase.from('instruments').select('name').eq('id', twin.instrument).eq('tenantId', tenantId).maybeSingle();
      twinGroup = (g as any)?.name ?? null;
    }
    return json(personOut(twin, twinGroup, true));
  }

  if (appId) {
    const { data: tu } = await supabase
      .from('tenantUsers')
      .select('userId')
      .eq('tenantId', tenantId)
      .eq('userId', appId)
      .maybeSingle();
    if (!tu) {
      const { error: tuError } = await supabase.from('tenantUsers').insert({
        userId: appId,
        tenantId,
        email,
        role: (group as any).maingroup ? ROLE_RESPONSIBLE : ROLE_PLAYER,
      });
      if (tuError) {
        console.error('fecg-bridge create_person tenantUsers failed', tuError);
        return json({ error: 'save_failed' }, 500);
      }
    }
  }

  const joined = new Date().toISOString();
  const { data: created, error } = await supabase
    .from('player')
    .insert({
      id: Math.floor(Math.random() * (999999999999 - 1000000000 + 1)) + 1000000000,
      tenantId,
      firstName,
      lastName,
      email,
      appId,
      instrument: groupId,
      joined,
      history: [],
      additional_fields: {},
    })
    .select('id, tenantId, firstName, lastName, email')
    .single();
  if (error || !created) {
    console.error('fecg-bridge create_person failed', error);
    return json({ error: 'save_failed' }, 500);
  }

  // Upcoming Termine, like addPlayerToAttendancesByDate in the app.
  const today = berlinNow().slice(0, 10);
  const [{ data: atts }, { data: types }, { data: tenant }] = await Promise.all([
    supabase.from('attendance').select('id, type_id, date').eq('tenantId', tenantId).gte('date', today),
    supabase.from('attendance_types').select('id, relevant_groups, default_status, additional_fields_filter').eq('tenant_id', tenantId),
    supabase.from('tenants').select('additional_fields').eq('id', tenantId).maybeSingle(),
  ]);
  const fields = ((tenant as any)?.additional_fields ?? []) as any[];
  const typeById = new Map(((types ?? []) as any[]).map(t => [t.id, t]));
  const rows = ((atts ?? []) as any[]).flatMap(att => {
    const type = typeById.get(att.type_id);
    if (!type) { return []; }
    const relevant: number[] = type.relevant_groups ?? [];
    if (relevant.length && !relevant.includes(groupId)) { return []; }
    const filter = type.additional_fields_filter;
    if (filter?.key && filter?.option != null) {
      const field = fields.find(f => f.id === filter.key);
      if (field && field.defaultValue !== filter.option) { return []; }
    }
    return [{ attendance_id: att.id, person_id: (created as any).id, notes: '', status: type.default_status ?? STATUS_NEUTRAL }];
  });
  if (rows.length) {
    const { error: paError } = await supabase.from('person_attendances').insert(rows);
    if (paError) { console.error('fecg-bridge create_person attendances failed', paError); }
  }

  return json(personOut(created, groupName, false));
}

async function loadAttendance(org: Org, attendanceId: number) {
  return loadAttendanceRules(supabase, attendanceId, await orgTenantIds(org.id));
}

async function handleAttendance(org: Org, body: Record<string, unknown>): Promise<Response> {
  const loaded = await loadAttendance(org, Number(body.attendanceId));
  if (!loaded) { return json({ error: 'not_found' }, 404); }
  const { a, date, deadline, rules } = loaded;
  let rows: any[];
  try {
    rows = await allPages<any>((from, to) => supabase
      .from('person_attendances')
      .select('person_id, status, notes')
      .eq('attendance_id', a.id)
      .order('id')
      .range(from, to));
  } catch (error) {
    console.error('fecg-bridge attendance failed', error);
    return json({ error: 'load_failed' }, 500);
  }
  return json({
    attendance: {
      id: a.id,
      ensembleId: a.tenantId,
      date,
      start: a.start_time || null,
      end: a.end_time || null,
      type: a.type?.name ?? null,
      title: a.typeInfo || null,
      place: a.place || null,
      deadline,
      url: `https://attendix.de/open-attendance?id=${a.id}&tenantId=${a.tenantId}`,
      ...rules,
    },
    reasons: reasonsOf(a),
    persons: ((rows ?? []) as any[]).map(r => ({ personId: r.person_id, status: r.status ?? STATUS_NEUTRAL, notes: r.notes || '' })),
  });
}

async function handleStatus(org: Org, body: Record<string, unknown>): Promise<Response> {
  const wanted = body.status;
  if (wanted !== 'present' && wanted !== 'late' && wanted !== 'excused') {
    return json({ error: 'invalid_status' }, 400);
  }
  const personId = Number(body.personId);
  if (wanted !== 'present' && !String(body.reason ?? '').trim()) { return json({ error: 'reason_required' }, 400); }

  const loaded = await loadAttendance(org, Number(body.attendanceId));
  if (!loaded || !Number.isInteger(personId)) { return json({ error: 'not_found' }, 404); }

  const result = await applySelfStatus(supabase, loaded, personId, wanted, body.reason, 'fecg-bridge');
  if (!result.ok) {
    const code = result.error === 'not_invited' ? 404 : result.error === 'write_failed' ? 500
      : result.error === 'reason_required' ? 400 : 409;
    return json({ error: result.error }, code);
  }
  return json({ ok: true, personId, status: result.status, notes: result.notes });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }

  if (!req.headers.get('x-gemeinde-app-key')?.startsWith('atx_')) {
    return json({ error: 'missing_key' }, 401);
  }
  const org = await orgForKey(req);
  if (!org) {
    return json({ error: 'invalid_key' }, 401);
  }

  if (req.method === 'POST') {
    return handleWrite(req, org);
  }

  const url = new URL(req.url);
  // Group plans only for a Gemeinde App that knows them (`groups=1`, 1.283): an older one would
  // show them to everyone like ORG plans.
  const withGroups = url.searchParams.get('groups') === '1';
  const today = new Date();
  const from = validDate(url.searchParams.get('from')) ? url.searchParams.get('from')! : isoDate(today);
  const to = validDate(url.searchParams.get('to'))
    ? url.searchParams.get('to')!
    : isoDate(new Date(today.getTime() + 56 * 24 * 60 * 60 * 1000));

  const { data: tgts } = await supabase
    .from('tenant_group_tenants')
    .select('tenant_id, tenant:tenant_id(shortName, longName, logo_url, branding_text)')
    .eq('tenant_group', org.id);

  const tenants = new Map<number, { shortName?: string; longName?: string; logo_url?: string; branding_text?: string }>(
    (tgts ?? []).map((t: any) => [t.tenant_id, t.tenant ?? {}]),
  );
  const tenantIds = [...tenants.keys()];

  const attSelect = 'id, date, start_time, end_time, place, plan, extra_plans, typeInfo, tenantId';
  const attQuery = () => supabase
    .from('attendance')
    .select(attSelect)
    .in('tenantId', tenantIds)
    .eq('is_org_plan', true)
    .eq('archived', false)
    .not('plan', 'is', null);
  // Plans of a single ensemble (no ORG plan): the Gemeinde App shows them only to that
  // ensemble's leaders (Matthias, 20.12.2026), see `leaders` below.
  const groupQuery = () => supabase
    .from('attendance')
    .select(attSelect)
    .in('tenantId', tenantIds)
    .or('is_org_plan.is.null,is_org_plan.eq.false')
    .eq('archived', false)
    .not('plan', 'is', null);
  const adhocQuery = () => supabase
    .from('shared_plans')
    .select('id, date, time, end_time, plan_title, fields, unpublished')
    .eq('org_id', org.id);
  const none = Promise.resolve({ data: [], error: null });

  // Upcoming plans in [from, to], plus the most recent ones before `from`. One Termin can hold
  // several plans, so up to PAST_PLANS_LIMIT rows each are loaded and the plans cut below.
  const results = await Promise.all([
    tenantIds.length
      ? attQuery().gte('date', from).lte('date', `${to}T23:59:59`).order('date', { ascending: true })
      : none,
    adhocQuery().gte('date', from).lte('date', to).order('date', { ascending: true }),
    tenantIds.length
      ? attQuery().lt('date', from).order('date', { ascending: false }).limit(PAST_PLANS_LIMIT)
      : none,
    adhocQuery().lt('date', from).order('date', { ascending: false }).limit(PAST_PLANS_LIMIT),
    withGroups && tenantIds.length
      ? groupQuery().gte('date', from).lte('date', `${to}T23:59:59`).order('date', { ascending: true })
      : none,
    withGroups && tenantIds.length
      ? groupQuery().lt('date', from).order('date', { ascending: false }).limit(PAST_PLANS_LIMIT)
      : none,
  ]);

  // Every Termin of the org's ensembles (Probe, Übung, Vortrag, Besprechung …).
  const eventsResult = tenantIds.length
    ? await supabase
      .from('attendance')
      .select('id, date, start_time, end_time, place, typeInfo, tenantId, type:type_id(name, all_day, duration_days)')
      .in('tenantId', tenantIds)
      .eq('archived', false)
      .gte('date', from)
      .lte('date', `${to}T23:59:59`)
      .order('date', { ascending: true })
      .limit(EVENTS_LIMIT)
    : { data: [], error: null };

  const failed = [...results, eventsResult].find((r: any) => r.error) as any;
  if (failed) {
    console.error('fecg-bridge load failed', failed.error);
    return json({ error: 'load_failed' }, 500);
  }

  const [attUp, adhocUp, attPast, adhocPast, groupUp, groupPast] = results.map((r: any) => (r.data ?? []) as any[]);
  const pastAttIds = new Set([...attPast, ...groupPast].map(r => r.id));
  const pastAdhocIds = new Set(adhocPast.map(r => r.id));
  const groupIds = new Set([...groupPast, ...groupUp].map(r => r.id));
  const attRows = [...attPast, ...attUp, ...groupPast, ...groupUp];

  // Leaders (Admin, Verantwortlich) per ensemble that has a group plan, archived ones left out.
  const leaders = new Map<number, string[]>();
  const leaderPersons = new Map<number, number[]>();
  const groupTenants = [...new Set([...groupPast, ...groupUp].map(r => Number(r.tenantId)))];
  if (groupTenants.length) {
    const { data: users, error } = await supabase
      .from('tenantUsers')
      .select('userId, tenantId')
      .in('tenantId', groupTenants)
      .in('role', LEADER_ROLES);
    if (error) {
      console.error('fecg-bridge leaders failed', error);
      return json({ error: 'load_failed' }, 500);
    }
    try {
      for (const tenantId of groupTenants) {
        const ids = [...new Set((users ?? []).filter((u: any) => Number(u.tenantId) === tenantId).map((u: any) => String(u.userId)))];
        leaders.set(tenantId, ids.length ? await dropArchived(supabase, tenantId, ids) : []);
      }
      // Their persons too: the Gemeinde App links persons to its members (ms/email) even
      // when the Attendix account itself was never linked there.
      for (const tenantId of groupTenants) {
        const ids = leaders.get(tenantId) ?? [];
        if (!ids.length) { leaderPersons.set(tenantId, []); continue; }
        const { data: persons, error: pError } = await supabase
          .from('player').select('id').eq('tenantId', tenantId).in('appId', ids).is('left', null);
        if (pError) { throw pError; }
        leaderPersons.set(tenantId, (persons ?? []).map((p: any) => p.id as number));
      }
    } catch (error) {
      console.error('fecg-bridge leaders failed', error);
      return json({ error: 'load_failed' }, 500);
    }
  }
  const adhocRows = [...adhocPast, ...adhocUp];

  // SongBeamer files of the Werke used in these plans.
  const songIds = new Set<number>();
  for (const row of attRows) {
    for (const plan of [row.plan, ...(row.extra_plans ?? [])] as Plan[]) {
      (plan?.fields ?? []).forEach(f => f.songId && songIds.add(Number(f.songId)));
    }
  }
  let songFiles: Map<number, BeamerFile>;
  try {
    songFiles = await beamerFilesOf([...songIds], tenantIds);
  } catch (error) {
    console.error('fecg-bridge songs failed', error);
    return json({ error: 'load_failed' }, 500);
  }

  const beamerActive = !!org.beamer_files_enabled;
  const plans: any[] = [];

  for (const row of attRows) {
    const all = [row.plan, ...(row.extra_plans ?? [])].filter(Boolean) as Plan[];
    all.forEach((plan, index) => {
      plans.push({
        uid: `att-${row.id}-${index}`,
        source: 'attendance',
        attendanceId: row.id,
        planIndex: index,
        tenant: tenants.get(row.tenantId)?.longName ?? tenants.get(row.tenantId)?.shortName ?? null,
        date: String(row.date ?? '').slice(0, 10),
        past: pastAttIds.has(row.id),
        day: plan.day ?? null,
        label: plan.label ?? null,
        title: plan.title || row.typeInfo || null,
        place: row.place ?? null,
        eventStart: row.start_time ?? null,
        eventEnd: row.end_time ?? null,
        time: plan.time ?? null,
        end: plan.end ?? null,
        unpublished: plan.unpublished === true,
        branding: branding(org, tenants.get(row.tenantId)),
        fields: mapFields(plan.fields ?? [], beamerActive, songFiles),
        orgPlan: !groupIds.has(row.id),
        ensembleId: row.tenantId,
        // Attendix accounts that may see and edit a group plan in the Gemeinde App.
        ...(groupIds.has(row.id)
          ? { leaders: leaders.get(Number(row.tenantId)) ?? [], leaderPersons: leaderPersons.get(Number(row.tenantId)) ?? [] }
          : {}),
      });
    });
  }

  for (const row of adhocRows) {
    plans.push({
      uid: `adhoc-${row.id}`,
      source: 'adhoc',
      attendanceId: null,
      planIndex: 0,
      tenant: null,
      date: String(row.date ?? '').slice(0, 10),
      past: pastAdhocIds.has(row.id),
      day: null,
      label: null,
      title: row.plan_title || null,
      place: null,
      eventStart: null,
      eventEnd: null,
      time: row.time ?? null,
      end: row.end_time ?? null,
      unpublished: row.unpublished === true,
      branding: branding(org),
      fields: mapFields((row.fields ?? []) as FieldSelection[], beamerActive, songFiles),
    });
  }

  const byDate = (a: any, b: any) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const upcoming = plans.filter(p => !p.past).sort(byDate);
  const past = plans.filter(p => p.past).sort(byDate).slice(-PAST_PLANS_LIMIT);

  const ensembles = tenantIds.map(id => ({
    id,
    shortName: tenants.get(id)?.shortName ?? null,
    name: tenants.get(id)?.longName ?? tenants.get(id)?.shortName ?? null,
  }));

  const events = ((eventsResult.data ?? []) as any[]).map(row => ({
    id: row.id,
    ensembleId: row.tenantId,
    date: String(row.date ?? '').slice(0, 10),
    start: row.start_time || null,
    end: row.end_time || null,
    allDay: !!row.type?.all_day,
    days: row.type?.duration_days ?? null,
    type: row.type?.name ?? null,
    title: row.typeInfo || null,
    place: row.place || null,
    url: `https://attendix.de/open-attendance?id=${row.id}&tenantId=${row.tenantId}`,
  }));

  return json({
    org: { id: org.id, name: org.name, beamerFilesEnabled: beamerActive },
    from,
    to,
    plans: [...past, ...upcoming],
    ensembles,
    events,
  });
});
