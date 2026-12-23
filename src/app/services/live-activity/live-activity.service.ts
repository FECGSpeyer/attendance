import { Injectable, effect, inject } from '@angular/core';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { ModalController } from '@ionic/angular/lazy';
import dayjs from 'dayjs';
import { supabase } from '../base/supabase';
import { environment } from 'src/environments/environment';
import { DbService } from '../db.service';
import { Role } from '../../utilities/constants';
import { Attendance } from '../../utilities/interfaces';
import { allPlans } from '../../utilities/plan-days';
import { buildSchedule, iosLiveState, withLiveColor, liveSchedule, liveStateAt, liveStateKey, liveTitle, livePlanKey, LivePlanState } from '../../utilities/live-plan';
import { LiveActivity, LiveActivityTarget } from './live-activity.plugin';
import { Utils } from '../../utilities/Utils';
import { isPlanPublished } from 'src/app/utilities/plan-published';

/** How often the open app re-checks running plans (the widget counts down on its own). */
const SYNC_INTERVAL_MS = 20_000;
/** Multi-day Termine can have started up to this many days ago. */
const LOOKBACK_DAYS = 14;

interface LivePlanCandidate extends LiveActivityTarget {
  title: string;
  state: LivePlanState;
}

/**
 * Shows the currently running Ablaufplan as iOS Live Activity / Android live
 * notification. While the app is open it starts and updates them itself;
 * with the app closed the `live-activity-tick` Edge Function does it via push,
 * using the tokens registered here.
 *
 * Safe on app builds without the native plugin (OTA): everything is skipped.
 */
@Injectable({ providedIn: 'root' })
export class LiveActivityService {
  private db = inject(DbService);
  private modalController = inject(ModalController);

  private supported = false;
  private started = false;
  private enabled = true;
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners: PluginListenerHandle[] = [];
  /** Last state pushed per plan, to skip no-op updates. */
  private lastKeys = new Map<string, string>();
  /** Answer of `live-skip-status` per tenant (changes rarely), see [gemeindeAppSkip]. */
  private skipCache = new Map<number, { orgPlans: boolean; groupPlans: boolean; at: number }>();
  private loadedTenantId: number | null = null;

  constructor() {
    effect(() => {
      const tenant = this.db.tenant();
      const tenantUser = this.db.tenantUser();
      if (tenant && tenantUser && tenant.id !== this.loadedTenantId) {
        this.loadedTenantId = tenant.id;
        this.init();
      }
    });
  }

  /** True when this app build has the native plugin (i.e. not an old binary running new web code). */
  static hasNativePlugin(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('LiveActivity');
  }

  private async init(): Promise<void> {
    if (!LiveActivityService.hasNativePlugin()) { return; }
    try {
      const { available } = await LiveActivity.isAvailable();
      this.supported = available;
    } catch {
      this.supported = false;
    }
    if (!this.supported) { return; }

    this.enabled = await this.loadEnabled();
    if (!this.started) {
      this.started = true;
      await this.registerTokenListeners();
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) { this.startLoop(); } else { this.stopLoop(); }
      });
    }
    this.startLoop();
  }

  private async loadEnabled(): Promise<boolean> {
    const userId = this.db.tenantUser()?.userId;
    if (!userId) { return true; }
    const { data } = await supabase.from('notifications').select('live_activity').eq('id', userId).maybeSingle();
    return (data as any)?.live_activity !== false;
  }

  /** Called from the notification settings toggle. */
  async setEnabled(enabled: boolean): Promise<void> {
    this.enabled = enabled;
    if (!this.supported) { return; }
    if (!enabled) {
      this.lastKeys.clear();
      await LiveActivity.endAll().catch(() => undefined);
    } else {
      await this.sync();
    }
  }

  private startLoop(): void {
    this.stopLoop();
    this.sync();
    this.timer = setInterval(() => this.sync(), SYNC_INTERVAL_MS);
  }

  private stopLoop(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  /** Starts, updates and ends Live Activities to match the plans running right now. */
  async sync(): Promise<void> {
    if (!this.supported || !this.db.tenant()) { return; }
    try {
      const { candidates, attendanceIds } = this.enabled ? await this.runningPlans() : { candidates: [], attendanceIds: null };
      const { activities } = await LiveActivity.list();
      const key = (t: LiveActivityTarget) => `${t.attendanceId}:${t.planKey}`;
      const wanted = new Set(candidates.map(key));

      const shown = (state: LivePlanState) => Capacitor.getPlatform() === 'ios' ? iosLiveState(state) : state;
      for (const c of candidates) {
        const k = key(c);
        const stateKey = liveStateKey(c.state);
        const running = activities.some(a => key(a) === k);
        if (running && this.lastKeys.get(k) === stateKey) { continue; }
        if (c.state.phase === 'ended') {
          if (running) { await LiveActivity.end({ attendanceId: c.attendanceId, planKey: c.planKey, state: shown(c.state) }); }
        } else if (running) {
          await LiveActivity.update({ attendanceId: c.attendanceId, planKey: c.planKey, state: shown(c.state) });
        } else {
          await LiveActivity.start({ ...c, state: shown(c.state) });
        }
        this.lastKeys.set(k, stateKey);
      }
      // Plans that are over or no longer visible to this user. Activities of the user's other
      // tenants are left alone (the server keeps those up to date); deleted plans the server ends.
      for (const a of activities) {
        if (!wanted.has(key(a)) && (!attendanceIds || attendanceIds.has(a.attendanceId))) {
          await LiveActivity.end({ attendanceId: a.attendanceId, planKey: a.planKey, immediate: true });
          this.lastKeys.delete(key(a));
        }
      }
    } catch (e) {
      console.warn('Live Activity sync failed', e);
    }
  }

  /** Plans of the current tenant whose live window contains now, limited like the home "current plan" card. */
  private async runningPlans(): Promise<{ candidates: LivePlanCandidate[]; attendanceIds: Set<number> }> {
    const tenant = this.db.tenant();
    const role = this.db.tenantUser()?.role;
    const isLeader = [Role.ADMIN, Role.RESPONSIBLE].includes(role);
    const timezone = tenant.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
    const { data } = await supabase
      .from('attendance')
      .select('id, date, plan, extra_plans, duration_days, share_plan, type_id, typeInfo, is_org_plan')
      .eq('tenantId', tenant.id)
      .gte('date', dayjs().subtract(LOOKBACK_DAYS, 'day').startOf('day').toISOString())
      .lte('date', dayjs().add(1, 'day').endOf('day').toISOString())
      .not('plan', 'is', null);

    const now = Date.now();
    const result: LivePlanCandidate[] = [];
    // Shown by the Gemeinde App instead (it reported this user): leave them out, a running
    // one is ended by sync() because its Termin is still in attendanceIds.
    const skip = await this.gemeindeAppSkip(tenant.id);
    for (const att of (data ?? []) as Partial<Attendance>[]) {
      if ((att as any).is_org_plan ? skip.orgPlans : skip.groupPlans) { continue; }
      // Beobachter never see the plan; others only when it is shared.
      if (role === Role.VIEWER || (!isLeader && !att.share_plan)) { continue; }
      const plans = allPlans(att);
      const type = this.db.attendanceTypes().find(t => t.id === att.type_id);
      const typeName = type?.name ?? '';
      plans.forEach((plan, index) => {
        // Unpublished (Gemeinde App): no Live Activity until it is published.
        if (!isPlanPublished(plan)) { return; }
        const state = withLiveColor(liveStateAt(liveSchedule(att, index, timezone, plans), now), type?.color);
        if (!state) { return; }
        result.push({
          attendanceId: att.id,
          planKey: livePlanKey(plan),
          title: liveTitle(att, typeName, index, plans),
          state,
        });
      });
    }
    const attendanceIds = new Set((data ?? []).map((a: any) => a.id as number));
    if (isLeader) {
      await this.addOrgPlans(result, attendanceIds, timezone, now, skip.orgPlans);
    }
    return { candidates: result, attendanceIds };
  }

  /**
   * Does the Gemeinde App show this user's Live Activities (Edge Function `live-skip-status`,
   * same rule as live-activity-tick)? Errors count as "no", so Attendix keeps showing them.
   */
  private async gemeindeAppSkip(tenantId: number): Promise<{ orgPlans: boolean; groupPlans: boolean }> {
    const cached = this.skipCache.get(tenantId);
    if (cached && Date.now() - cached.at < 5 * 60 * 1000) { return cached; }
    let skip = { orgPlans: false, groupPlans: false };
    try {
      const { data, error } = await supabase.functions.invoke('live-skip-status', { body: { tenantId } });
      if (!error && data) { skip = { orgPlans: data.orgPlans === true, groupPlans: data.groupPlans === true }; }
    } catch (e) {
      console.warn('live-skip-status failed', e);
    }
    this.skipCache.set(tenantId, { ...skip, at: Date.now() });
    return skip;
  }

  /**
   * ORG plans of the organisation (Termine of all its choirs marked as ORG-Plan, plan 1 only,
   * and ad-hoc ORG plans), for admins and Verantwortliche like the ORG-Pläne page.
   * Ad-hoc plans have no Termin: attendanceId 0 and plan key "org-<id>", as in the Edge Function.
   */
  private async addOrgPlans(result: LivePlanCandidate[], attendanceIds: Set<number>, timezone: string, now: number, onlyIds = false): Promise<void> {
    const org = this.db.organisation();
    if (!org?.id) { return; }
    const { data: links } = await supabase.from('tenant_group_tenants').select('tenant_id').eq('tenant_group', org.id);
    const tenantIds = (links ?? []).map((l: any) => l.tenant_id as number);
    const [{ data: orgAttendances }, { data: sharedPlans }] = await Promise.all([
      tenantIds.length
        ? (supabase.from('attendance') as any)
          .select('id, date, plan, typeInfo, attType:type_id(name, color)')
          .in('tenantId', tenantIds)
          .eq('is_org_plan', true)
          .gte('date', dayjs().subtract(1, 'day').startOf('day').toISOString())
          .lte('date', dayjs().add(1, 'day').endOf('day').toISOString())
          .not('plan', 'is', null)
        : Promise.resolve({ data: [] }),
      (supabase.from('shared_plans') as any)
        .select('id, plan_title, date, time, fields')
        .eq('org_id', org.id)
        .gte('date', dayjs().subtract(1, 'day').format('YYYY-MM-DD'))
        .lte('date', dayjs().add(1, 'day').format('YYYY-MM-DD')),
    ]);

    for (const att of (orgAttendances ?? []) as any[]) {
      attendanceIds.add(att.id);
      // onlyIds: the Gemeinde App shows ORG plans; only collect the Termine so running ones end
      if (onlyIds) { continue; }
      if (result.some(c => c.attendanceId === att.id && c.planKey === 'main')) { continue; }
      const state = withLiveColor(liveStateAt(liveSchedule({ id: att.id, date: att.date, plan: att.plan }, 0, timezone, [att.plan]), now), att.attType?.color);
      if (!state) { continue; }
      result.push({ attendanceId: att.id, planKey: 'main', title: liveTitle(att, att.attType?.name ?? '', 0, [att.plan]), state });
    }

    attendanceIds.add(0);
    if (onlyIds) { return; }
    for (const sp of (sharedPlans ?? []) as any[]) {
      if (!sp.date || !sp.time || !sp.fields?.length) { continue; }
      const state = liveStateAt(buildSchedule({ date: sp.date, planTime: sp.time, fields: sp.fields, timezone }), now);
      if (!state) { continue; }
      result.push({ attendanceId: 0, planKey: `org-${sp.id}`, title: sp.plan_title?.trim() || 'ORG-Plan', state });
    }
  }

  private async registerTokenListeners(): Promise<void> {
    this.listeners.push(await LiveActivity.addListener('pushToStartToken', e => this.saveToken('start', e.token)));
    this.listeners.push(await LiveActivity.addListener('activityToken', e => this.saveToken('update', e.token, e)));
    if (Capacitor.getPlatform() === 'android') {
      // Tells the server this build can show live plan notifications (no ActivityKit token on Android).
      await this.saveToken('start', 'android');
    }
    if (Capacitor.getPlatform() === 'ios') {
      // Builds before 4.14.32 don't have configure; they register tokens only while the app is open.
      LiveActivity.configure({ url: environment.apiUrl, key: environment.apiKey }).catch(() => undefined);
    }
    try {
      const tokens = await LiveActivity.getTokens();
      if (tokens.pushToStartToken) { await this.saveToken('start', tokens.pushToStartToken); }
      for (const t of tokens.activityTokens ?? []) { await this.saveToken('update', t.token, t); }
    } catch { /* plugin without tokens (Android) */ }
  }

  private async saveToken(kind: 'start' | 'update', token: string, target?: LiveActivityTarget): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !token) { return; }
    const { error } = await supabase.from('live_activity_tokens').upsert({
      user_id: user.id,
      kind,
      attendance_id: target?.attendanceId ?? 0,
      plan_key: target?.planKey ?? '',
      token,
      platform: Capacitor.getPlatform(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,kind,attendance_id,plan_key' });
    if (error) { console.warn('Live Activity token not saved', error); }
  }

  /** Handles attendix://live-plan?attendance=…&plan=… from a tap on the Live Activity. Returns true when handled. */
  async openFromUrl(url: URL): Promise<boolean> {
    if (url.protocol !== 'attendix:' || url.hostname !== 'live-plan') { return false; }
    const attendanceId = Number(url.searchParams.get('attendance'));
    const planKey = url.searchParams.get('plan') ?? '';
    if (!attendanceId && planKey.startsWith('org-')) {
      await this.openSharedOrgPlan(planKey.slice(4));
      return true;
    }
    if (!attendanceId) { return true; }
    await this.db.checkToken();
    const attendance = await this.db.getAttendanceById(attendanceId).catch(() => null);
    if (!attendance?.plan) { return true; }
    const { PlanViewerComponent } = await import('../../planning/plan-viewer/plan-viewer.component');
    const attType = this.db.attendanceTypes().find(t => t.id === attendance.type_id);
    const isPractice = Utils.isPracticeTypeName(attType?.name);
    const modal = await this.modalController.create({
      component: PlanViewerComponent,
      componentProps: { attendance, plan: attendance.plan, isPractice, songs: [], defaultLive: true },
    });
    await modal.present();
    return true;
  }

  /** Ad-hoc ORG plan from a tap on its Live Activity, shown like on the ORG-Pläne page. */
  private async openSharedOrgPlan(id: string): Promise<void> {
    await this.db.checkToken();
    const { data: sp } = await (supabase.from('shared_plans') as any).select('*').eq('id', id).maybeSingle();
    if (!sp?.fields?.length) { return; }
    const { PlanViewerComponent } = await import('../../planning/plan-viewer/plan-viewer.component');
    const modal = await this.modalController.create({
      component: PlanViewerComponent,
      componentProps: {
        attendance: { date: sp.date },
        plan: { time: sp.time ?? '', end: sp.end_time ?? '', fields: sp.fields, title: sp.plan_title },
        isPractice: false,
        songs: [],
        defaultLive: true,
      },
    });
    await modal.present();
  }
}
