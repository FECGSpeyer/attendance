import { Injectable, Signal, WritableSignal, computed, effect, inject, signal } from '@angular/core';
import { setDutyTypeIds } from '../utilities/duty';
import { Router } from '@angular/router';
import { AlertController, Platform } from '@ionic/angular/lazy';
import { SupabaseClient, User } from '@supabase/supabase-js';
import dayjs from 'dayjs';
import { environment } from 'src/environments/environment';
import { AttendanceStatus, DEFAULT_IMAGE, PlayerHistoryType, Role, SUPER_DEVELOPER_EMAIL, SupabaseTable } from '../utilities/constants';
import { Attendance, ExtraField, FieldSelection, History, Group, Person, Plan, Player, PlayerHistoryEntry, Song, Teacher, Tenant, TenantUser, Viewer, PersonAttendance, NotificationConfig, Parent, Admin, Organisation, AttendanceType, ShiftPlan, ShiftDefinition, Church, SongCategory, CrossTenantPersonAttendance, TenantRolePermission, PlayerAbsence, DashboardCardConfig, DEFAULT_DASHBOARD_CARDS, AgendaItem, AgendaItemHistoryEntry, Protocol, ProtocolOutcome, Task } from '../utilities/interfaces';
import { isInAnyCircle, isTeamLeaderRole, isTeamOrgEnabled } from '../team-organization/team-org.utils';
import { GroupMemberRef, SongFile } from '../utilities/interfaces';
import { Database } from '../utilities/supabase';
import { Utils } from '../utilities/Utils';
import { attendanceHasEnded } from '../utilities/plan-days';
import { supabase, attendanceSelect } from './base/supabase';
import { pickPersonFields, pickTenantUserFields, sanitizeImg } from '../utilities/db-helpers';
import { RankedMatch } from '../utilities/person-matcher';
import { getOrganisationPersonKey } from '../utilities/organisation-person-key';

// Import new modular services
import { AuthService } from './auth/auth.service';
import { PlayerService } from './player/player.service';
import { AttendanceService } from './attendance/attendance.service';
import { SongService } from './song/song.service';
import { TenantService } from './tenant/tenant.service';
import { GroupService } from './group/group.service';
import { HistoryService } from './history/history.service';
import { AgendaItemService } from './agenda-item/agenda-item.service';
import { ProtocolService } from './protocol/protocol.service';
import { TaskService } from './task/task.service';
import { LocaleService } from '../i18n/locale.service';
import { NotificationService } from './notification/notification.service';
import { ImageService } from './image/image.service';
import { ShiftService } from './shift/shift.service';
import { DutyService } from './duty/duty.service';
import { AttendanceTypeService } from './attendance-type/attendance-type.service';
import { OrganisationService } from './organisation/organisation.service';
import { ChurchService } from './church/church.service';
import { FeedbackService } from './feedback/feedback.service';
import { HolidayService } from './holiday/holiday.service';
import { CrossTenantService } from './cross-tenant/cross-tenant.service';
import { canSeeArchivedAttendances, filterArchivedForRole } from '../utilities/archived';
import { AdminService } from './admin/admin.service';
import { HandoverService } from './handover/handover.service';
import { GroupCategoryService } from './group-category/group-category.service';
import { InstanceService } from './instance/instance.service';
import { ProfileService } from './profile/profile.service';
import { UserRegistrationService } from './user-registration/user-registration.service';
import { ViewerParentService } from './viewer-parent/viewer-parent.service';
import { ConductorService } from './conductor/conductor.service';
import { TeacherService } from './teacher/teacher.service';
import { TelegramService } from './telegram/telegram.service';
import { SignInOutService } from './sign-in-out/sign-in-out.service';
import { SongCategoryService } from './song-category/song-category.service';
import { RolePermissionService } from './role-permission/role-permission.service';
import { UserNotificationService } from './user-notification/user-notification.service';
import { PlayerAbsenceService } from './player-absence/player-absence.service';
import { FilesService } from './files/files.service';
import { translate } from '@jsverse/transloco';
import { TENANT_COLUMNS, tenantEmbed, withRegisterLink } from '../utilities/register-link';

@Injectable({
  providedIn: 'root'
})
export class DbService {
  public user: User;
  public attDate: string;
  public tenant: WritableSignal<Tenant | undefined>;
  public organisation: WritableSignal<Organisation | null>;
  public tenants: WritableSignal<Tenant[] | undefined>;
  public tenantUsers: WritableSignal<TenantUser[] | undefined>;
  public tenantUser: WritableSignal<TenantUser | undefined>;
  public attendanceTypes: WritableSignal<AttendanceType[]>;
  public groups: WritableSignal<Group[]>;
  public shifts: WritableSignal<ShiftPlan[]>;
  public churches: WritableSignal<Church[] | undefined>;
  public songCategories: WritableSignal<SongCategory[]>;
  public rolePermissions: WritableSignal<TenantRolePermission[]>;
  public showSongsTabSignal: WritableSignal<boolean>;
  public showOrgPlansTabSignal: WritableSignal<boolean>;
  public showDashboardTabSignal: WritableSignal<boolean>;
  /** Teamorganisation: visible only when at least one attendance type has it enabled. */
  public readonly teamOrgEnabled: Signal<boolean> = computed(() => isTeamOrgEnabled(this.attendanceTypes()));
  public readonly isTeamLeader: Signal<boolean> = computed(() => isTeamLeaderRole(this.tenantUser()?.role));
  /** The signed-in person (player row) of the current tenant, loaded on demand by loadTeamPerson(). */
  public readonly teamPerson: WritableSignal<Player | null> = signal(null);
  /** Leadership, or a person in the circle of at least one protocol-enabled attendance type. */
  public readonly inTeamCircle: Signal<boolean> = computed(() =>
    this.teamOrgEnabled() && (this.isTeamLeader()
      || (!!this.teamPerson() && !this.teamPerson()?.left
        && isInAnyCircle(this.attendanceTypes(), this.tenantUser()?.role, this.teamPerson()?.instrument))));
  private teamPersonTenantId: number | null = null;

  // Injected modular services - use these for new code
  public readonly authSvc = inject(AuthService);
  public readonly playerSvc = inject(PlayerService);
  private readonly filesSvc = inject(FilesService);
  public readonly attendanceSvc = inject(AttendanceService);
  public readonly songSvc = inject(SongService);
  public readonly tenantSvc = inject(TenantService);
  public readonly groupSvc = inject(GroupService);
  public readonly historySvc = inject(HistoryService);
  public readonly agendaItemSvc = inject(AgendaItemService);
  public readonly protocolSvc = inject(ProtocolService);
  public readonly taskSvc = inject(TaskService);
  public readonly notificationSvc = inject(NotificationService);
  private readonly locale = inject(LocaleService);
  public readonly imageSvc = inject(ImageService);
  public readonly shiftSvc = inject(ShiftService);
  public readonly dutySvc = inject(DutyService);
  public readonly attTypeSvc = inject(AttendanceTypeService);
  public readonly orgSvc = inject(OrganisationService);
  public readonly churchSvc = inject(ChurchService);
  public readonly feedbackSvc = inject(FeedbackService);
  public readonly holidaySvc = inject(HolidayService);
  public readonly crossTenantSvc = inject(CrossTenantService);
  public readonly adminSvc = inject(AdminService);
  public readonly handoverSvc = inject(HandoverService);
  public readonly groupCategorySvc = inject(GroupCategoryService);
  public readonly instanceSvc = inject(InstanceService);
  public readonly profileSvc = inject(ProfileService);
  public readonly userRegistrationSvc = inject(UserRegistrationService);
  public readonly viewerParentSvc = inject(ViewerParentService);
  public readonly conductorSvc = inject(ConductorService);
  public readonly teacherSvc = inject(TeacherService);
  public readonly telegramSvc = inject(TelegramService);
  public readonly signInOutSvc = inject(SignInOutService);
  public readonly songCategorySvc = inject(SongCategoryService);
  public readonly rolePermissionSvc = inject(RolePermissionService);
  public readonly userNotificationSvc = inject(UserNotificationService);
  public readonly playerAbsenceSvc = inject(PlayerAbsenceService);

  private initPromise: Promise<void> | null = null;

  constructor(
    private plt: Platform,
    private router: Router,
    private alertController: AlertController,
  ) {
    this.tenant = signal(undefined);
    this.tenants = signal([]);
    this.tenantUser = signal(undefined);
    this.attendanceTypes = signal([]);
    effect(() => setDutyTypeIds((this.attendanceTypes() ?? []).filter(t => t.duty_mode).map(t => t.id)));
    this.organisation = signal(null);
    this.tenantUsers = signal([]);
    this.groups = signal([]);
    this.shifts = signal([]);
    this.churches = signal([]);
    this.songCategories = signal([]);
    this.rolePermissions = signal([]);
    this.showSongsTabSignal = signal(false);
    this.showOrgPlansTabSignal = signal(false);
    this.showDashboardTabSignal = signal(false);
  }

  getSupabase(): SupabaseClient {
    return supabase;
  }

  encodeFilename(filename: string) {
    const nameParts = filename.split('.');
    const ext = nameParts.pop() || '';
    const name = nameParts.join('.');

    const sanitizedName = name
      .normalize('NFD') // Normalize unicode (convert accents to ASCII equivalents where possible)
      .replace(/[\u0300-\u036f]/g, '') // Remove diacritics (e.g. é -> e)
      .replace(/[^\w\s-]/g, '-') // Replace non-word chars with hyphens (e.g. # -> -)
      .replace(/\s+/g, ' ') // Normalize repeated whitespace to single spaces
      .replace(/-+/g, '-') // Replace multiple hyphens with single hyphen (e.g. "hello--world" -> "hello-world")
      .replace(/^-+|-+$/g, '') // Trim hyphens from start and end (e.g. "-hello-world-" -> "hello-world")
      .trim();
    // number between 100 and 999
    const randomNumber = Math.floor(100 + Math.random() * 900);
    return `${sanitizedName}_${randomNumber}.${ext}`;
  }

  async uploadSongFile(songId: number, file: File, instrumentId: number | null, note?: string): Promise<SongFile> {
    this.checkDemoRestriction();
    const tenantId = this.effectiveSongTenantId();
    // Generate a unique fileId (timestamp + random)
    const fileId = this.encodeFilename(file.name);
    const filePath = `songs/${tenantId}/${songId}/${fileId}`;
    const fileName = file.name;
    // Upload to Supabase storage
    const { error } = await supabase.storage
      .from('songs')
      .upload(filePath, file, { upsert: true });
    if (error) {throw new Error(error.message);}
    // Get public URL
    const { data } = await supabase.storage
      .from('songs')
      .getPublicUrl(filePath);
    // Create SongFile object
    const songFile: SongFile = {
      storageName: fileId,
      fileName,
      fileType: file.type,
      url: data.publicUrl,
      instrumentId,
      note,
      created_at: new Date().toISOString(),
    };
    // Update the song.files array
    const song = await this.getSong(songId, this.effectiveSongTenantId());
    const files = song.files ? [...song.files, songFile] : [songFile];
    const filesJson = files.map(f => ({
      storageName: f.storageName,
      fileName: f.fileName,
      fileType: f.fileType,
      url: f.url,
      instrumentId: f.instrumentId ?? null,
      note: f.note,
    }));
    const mainGroupId = this.getMainGroup()?.id;
    await supabase
      .from('songs')
      .update({
        files: filesJson,
        instrument_ids: Array.from(new Set((filesJson || []).map(f => f.instrumentId).filter(id => id !== null && id !== 1 && id !== mainGroupId)))
      })
      .match({ id: songId });
    return songFile;
  }

  async downloadSongFile(fileName: string, songId: number): Promise<Blob> {
    const tenantId = this.effectiveSongTenantId();
    const filePath = `songs/${tenantId}/${songId}/${fileName}`;

    const { data, error } = await supabase.storage
      .from('songs')
      .download(filePath);

    if (error) {throw new Error(error.message);}

    return data;
  }

  async downloadSongFileFromTenant(filePath): Promise<Blob> {
    const { data, error } = await supabase.storage
      .from('songs')
      .download(filePath);

    if (error) {throw new Error(error.message);}

    return data;
  }

  async uploadSongFileToTenant(
    songId: number,
    blob: Blob,
    fileName: string,
    fileType: string,
    targetTenantId: number,
    instrumentId: number | null,
    note?: string
  ): Promise<SongFile> {
    const fileId = this.encodeFilename(fileName);
    const filePath = `songs/${targetTenantId}/${songId}/${fileId}`;

    const { error } = await supabase.storage
      .from('songs')
      .upload(filePath, blob, { upsert: true });
    if (error) {throw new Error(error.message);}

    const { data } = await supabase.storage
      .from('songs')
      .getPublicUrl(filePath);

    return {
      storageName: fileId,
      fileName,
      fileType,
      url: data.publicUrl,
      instrumentId,
      note,
      created_at: new Date().toISOString(),
    };
  }

  async copySongToTenant(
    song: Song,
    targetTenantId: number,
    instrumentMapping: { [key: number]: number | null },
    onProgress?: (current: number, total: number) => void
  ): Promise<Song> {
    const sourceTenantId = this.effectiveSongTenantId();

    // 1. Create new song in target tenant (without files, category = null)
    const newSong: Song = {
      name: song.name,
      number: song.number,
      prefix: song.prefix,
      withChoir: song.withChoir,
      withSolo: song.withSolo,
      link: song.link,
      difficulty: song.difficulty,
      instrument_ids: [],
      category: null,
    };

    const { data, error: insertError } = await supabase
      .from('songs')
      .insert({ ...newSong, tenantId: targetTenantId } as any)
      .select()
      .single();

    if (insertError) {throw new Error(insertError.message);}

    const createdSong = data as unknown as Song;

    // 2. Copy all files
    if (song.files?.length) {
      const newFiles: SongFile[] = [];
      const totalFiles = song.files.length;

      for (let i = 0; i < song.files.length; i++) {
        const file = song.files[i];
        if (onProgress) {onProgress(i + 1, totalFiles);}

        // Download from source tenant
        const blob = await this.downloadSongFileFromTenant(
          file.url.split('/storage/v1/object/public/songs/')[1]
        );

        // Map instrument ID
        const mappedInstrumentId = file.instrumentId
          ? (instrumentMapping[file.instrumentId] ?? null)
          : null;

        // Upload to target tenant
        const newFile = await this.uploadSongFileToTenant(
          createdSong.id,
          blob,
          file.fileName,
          file.fileType,
          targetTenantId,
          mappedInstrumentId,
          file.note
        );

        newFiles.push(newFile);
      }

      // Update song with files and instrument_ids
      const filesJson = newFiles.map(f => ({
        storageName: f.storageName,
        fileName: f.fileName,
        fileType: f.fileType,
        url: f.url,
        instrumentId: f.instrumentId ?? null,
        note: f.note,
      }));

      await supabase
        .from('songs')
        .update({
          files: filesJson,
          instrument_ids: Array.from(new Set(
            filesJson
              .map(f => f.instrumentId)
              .filter(id => id !== null && id !== 1 && id !== 2)
          ))
        })
        .match({ id: createdSong.id });
    }

    return createdSong;
  }

  async deleteSongFile(songId: number, file: SongFile): Promise<SongFile> {
    this.checkDemoRestriction();
    const song = await this.getSong(songId, this.effectiveSongTenantId());
    const files = song.files ? song.files.filter(f => f.url !== file.url) : [];
    const filesJson = files.map(f => ({
      fileName: f.fileName,
      fileType: f.fileType,
      url: f.url,
      instrumentId: f.instrumentId ?? null,
      note: f.note,
    }));

    const filePath = `${this.effectiveSongTenantId()}/${songId}/${file.storageName ?? file.fileName}`;
    const { error } = await supabase.storage
      .from('songs')
      .remove([filePath]);

    if (error) {throw new Error(error.message);}

    await supabase
      .from('songs')
      .update({
        files: filesJson,
        instrument_ids: Array.from(new Set((filesJson || []).map(f => f.instrumentId).filter(id => id !== null && id !== 1 && id !== this.getMainGroup()?.id)))
      })
      .match({ id: songId });
    return file;
  }

  async checkToken(showSelector: boolean = false) {
    if (this.tenantUser()) {
      return;
    }

    // Ensure only one init runs at a time; subsequent callers wait for the same promise
    if (!this.initPromise) {
      this.initPromise = this.doCheckToken(showSelector);
    }
    await this.initPromise;
  }

  /** Waits for the Supabase session to be restored and sets db.user, without
   *  loading tenant context. Safe to call on public/unauthenticated pages. */
  async waitForSession(): Promise<void> {
    const user = await this.authSvc.checkToken();
    if (user) {
      this.user = user;
    }
  }

  private async doCheckToken(showSelector: boolean) {
    const user = await this.authSvc.checkToken();

    if (user?.email) {
      this.user = user;
      void this.locale.syncWithAccount(user.id);
      await this.setTenant(undefined, showSelector);
    }
  }

  async setTenant(tenantId?: number, showSelector: boolean = false, loading?: HTMLIonLoadingElement) {
    let loader;
    const freshUser = await this.authSvc.checkToken();
    if (freshUser) {
      this.user = freshUser;
    }
    this.tenantUsers.set((await this.getTenantsByUserId()));

    if (this.tenantUsers().length === 0) {
      this.tenants.set([]);
      this.tenantUser.set(undefined);
      this.tenant.set(undefined);
      return;
    }

    this.tenants.set(await this.getTenants());
    // `user_metadata.currentTenantId` is the canonical, cross-device source of
    // truth. localStorage is a same-device cache that wins when the two
    // disagree, because updateUser() below is fire-and-forget and can fail
    // silently, stranding a stale value in metadata forever otherwise. Every
    // call re-attempts the metadata write when it's out of sync with the
    // local value, so a transient failure self-heals instead of persisting.
    const localTenantId = localStorage.getItem('currentTenantId');
    const storedTenantId: string | null = tenantId || localTenantId || this.user.user_metadata?.currentTenantId;
    const wantSelection: boolean = (this.user.user_metadata?.wantInstanceSelection || false) && showSelector;
    // Pick the next tenant into a local variable. We deliberately do NOT flip
    // the `tenant` signal yet — see the atomic update at the end of this
    // method. Flipping early made effects watching `tenant()` fire while
    // `tenantUser`, `groups`, `attendanceTypes`, etc. were still the previous
    // tenant's values, so consumer pages (e.g. ListPage) reloaded with a
    // mismatched mix and showed the old tenant's data until the next refresh.
    let nextTenant: Tenant | undefined;
    if (!wantSelection && storedTenantId && this.tenants().find((t: Tenant) => t.id === Number(storedTenantId))) {
      nextTenant = this.tenants().find((t: Tenant) => t.id === Number(storedTenantId));
    } else if (wantSelection) {
      await loading?.dismiss();
      const selectedTenantId = await this.getWantedTenant(Number(storedTenantId));
      if (selectedTenantId !== Number(storedTenantId)) {
        loader = await Utils.getLoadingElement();
        await loader.present();
      }
      nextTenant = this.tenants().find((t: Tenant) => t.id === selectedTenantId);
    } else {
      nextTenant = this.tenants()[0];
    }

    if (this.user.user_metadata?.currentTenantId !== nextTenant?.id) {
      this.user.user_metadata.currentTenantId = nextTenant?.id;
      if (nextTenant?.id) {
        localStorage.setItem('currentTenantId', String(nextTenant.id));
      }
      // updateUser() resolves normally with `{ error }` on business-logic
      // failures (e.g. rate limiting) — it does not reject the promise, so
      // the error must be checked explicitly or it's silently lost and the
      // cross-device metadata is left stale.
      supabase.auth.updateUser({
        data: {
          currentTenantId: nextTenant?.id,
          wantInstanceSelection: this.user.user_metadata?.wantInstanceSelection || false,
        }
      }).then(({ error }) => {
        if (error) {
          console.warn('setTenant: updateUser rejected currentTenantId sync (local fallback still applies)', error);
        }
      }).catch((error) => {
        console.warn('setTenant: updateUser failed to persist currentTenantId remotely (local fallback still applies)', error);
      });
    }

    const user = this.tenantUsers().find((tu: TenantUser) => tu.tenantId === nextTenant?.id);

    // Fetch all tenant-scoped data with the chosen tenant ID explicitly so we
    // don't depend on `this.tenant()` (which is still the previous tenant
    // here, by design).
    const nextTenantId = nextTenant?.id;
    const needsChurches = nextTenant?.additional_fields?.find(field => field.id === 'bfecg_church');
    const [config, groups, attendanceTypes, organisation, songCategories, shifts, churches, rolePermissions] = await Promise.all([
      this.getNotifcationConfig(user?.userId),
      this.groupSvc.getGroups(nextTenantId),
      this.attTypeSvc.getAttendanceTypes(nextTenantId),
      this.orgSvc.getOrganisationFromTenant(nextTenantId),
      this.songCategorySvc.getSongCategories(nextTenant?.song_source_tenant_id ?? nextTenantId),
      this.shiftSvc.loadShifts(nextTenantId),
      needsChurches ? this.churchSvc.getChurches() : Promise.resolve(undefined as Church[] | undefined),
      this.rolePermissionSvc.getPermissions(nextTenantId),
    ]);

    // Atomic flip: set every tenant-scoped signal in one synchronous block so
    // any effect that wakes up on `tenant()` change observes a fully
    // consistent snapshot for the new tenant.
    this.tenant.set(nextTenant);
    this.tenantUser.set({
      ...user,
      telegram_chat_id: config?.telegram_chat_id,
    });
    this.groups.set(groups);
    this.attendanceTypes.set(attendanceTypes);
    this.organisation.set(organisation);
    this.songCategories.set(songCategories);
    this.shifts.set(shifts);
    if (churches) {
      this.churches.set(churches);
    }
    this.rolePermissions.set(rolePermissions);
    this.getShowSongsTab();
    this.getShowOrgPlansTab();
    this.getShowDashboardTab();

    await loader?.dismiss();
  }

  async getWantedTenant(tenantId?: number): Promise<number> {
    return new Promise<number>(async (resolve) => {
      const alert = await this.alertController.create({
        header: translate('db.chooseInstance.header'),
        message: translate('db.chooseInstance.message'),
        backdropDismiss: false,
        inputs: this.tenants().map(t => ({
          name: t.longName,
          type: 'radio',
          label: t.longName,
          value: t.id.toString(),
          checked: tenantId ? t.id === tenantId : false,
        })),
        buttons: [
          {
            text: 'Abbrechen',
            role: 'destructive',
            handler: () => {
              resolve(tenantId ?? this.tenants()[0].id);
            }
          },
          {
            text: translate('common.open'),
            handler: (tenantId: string) => {
              resolve(Number(tenantId));
            }
          }
        ]
      });

      await alert.present();
    });
  }

  isBeta(tenantId: number = this.tenant()?.id) {
    return this.tenantUser()?.email?.endsWith('developer@attendix.de') || tenantId === 12;
  }

  // Dateiablage: in jeder Instanz für Admins/Verantwortliche/Helfer, mit files_shared für
  // alle außer Bewerber. Der Speicher ist je Instanz über files_max_bytes begrenzt.
  // Muss mit den Storage-Policies des Buckets `files` übereinstimmen.
  // Ohne tenantId gilt die aktuelle Instanz, sonst die Rolle in der angegebenen Instanz.
  canAccessFiles(tenantId: number = this.tenant()?.id): boolean {
    const isCurrent = tenantId === this.tenant()?.id;
    const tenant = isCurrent ? this.tenant() : this.tenants().find((t) => t.id === tenantId);
    const role = isCurrent
      ? this.tenantUser()?.role
      : this.tenantUsers().find((tu) => tu.tenantId === tenantId)?.role;
    if (role === undefined || role === null) {
      return false;
    }

    if (tenant?.files_shared) {
      return ![Role.APPLICANT, Role.NONE].includes(role);
    }

    return [Role.ADMIN, Role.RESPONSIBLE, Role.HELPER, Role.VOICE_LEADER_HELPER].includes(role);
  }

  canEditFiles(): boolean {
    return [Role.ADMIN, Role.RESPONSIBLE].includes(this.tenantUser()?.role);
  }

  isSuperDeveloper(): boolean {
    return this.user?.email === SUPER_DEVELOPER_EMAIL;
  }

  async getTenants(): Promise<Tenant[]> {
    const { data, error } = await supabase
      .from('tenants')
      .select<string, Tenant>(TENANT_COLUMNS)
      .in('id', this.tenantUsers().map(tu => tu.tenantId))
      .order('longName', { ascending: true });

    if (error) {
      throw new Error(translate('db.loadTenantsFailed'));
    }

    return data.map(t => ({
        ...t,
        favorite: this.tenantUsers().find(tu => tu.tenantId === t.id)?.favorite || false,
      })).sort((a, b) => {
      if (a.favorite && !b.favorite) {return -1;}
    }) as unknown as Tenant[];
  }

  async updateTenantData(tenant: Partial<Tenant>): Promise<Tenant> {
    this.checkDemoRestriction();
    const data = await this.tenantSvc.updateTenantData(tenant, this.tenant().id);
    this.tenant.set(data);
    return data;
  }

  async updateOrgName(name: string): Promise<void> {
    this.checkDemoRestriction();
    const org = this.organisation();
    if (!org?.id) { return; }
    const data = await this.orgSvc.updateOrgName(org.id, name);
    this.organisation.set({ ...org, ...data });
  }

  async updateOrgBranding(updates: { logo_url?: string | null; branding_text?: string | null }): Promise<void> {
    this.checkDemoRestriction();
    const org = this.organisation();
    if (!org?.id) { return; }
    const data = await this.orgSvc.updateOrgBranding(org.id, updates);
    this.organisation.set({ ...org, ...data });
  }

  async updateOrgExtraFields(fields: ExtraField[]): Promise<void> {
    this.checkDemoRestriction();
    const org = this.organisation();
    if (!org?.id) { return; }
    const data = await this.orgSvc.updateOrgExtraFields(org.id, fields);
    this.organisation.set({ ...org, ...data });
  }

  async updateOrgPlanningTemplates(templates: Plan[]): Promise<void> {
    this.checkDemoRestriction();
    const org = this.organisation();
    if (!org?.id) { return; }
    const data = await this.orgSvc.updateOrgPlanningTemplates(org.id, templates);
    this.organisation.set({ ...org, ...data });
  }

  async updateOrgGemeindeApp(updates: { beamer_files_enabled?: boolean; gemeinde_app_key_hash?: string | null; gemeinde_app_key_hint?: string | null }): Promise<void> {
    this.checkDemoRestriction();
    const org = this.organisation();
    if (!org?.id) { return; }
    const data = await this.orgSvc.updateOrgGemeindeApp(org.id, updates);
    this.organisation.set({ ...org, ...data });
  }

  async updateOrgDefaultFields(fields: FieldSelection[]): Promise<void> {
    this.checkDemoRestriction();
    const org = this.organisation();
    if (!org?.id) { return; }
    const data = await this.orgSvc.updateOrgDefaultFields(org.id, fields);
    this.organisation.set({ ...org, ...data });
  }

  getPersonExtraFields(): ExtraField[] {
    const organisationFields = this.organisation()?.additional_fields ?? [];
    const organisationIds = new Set(organisationFields.map(field => field.id));
    const tenantFields = this.tenant()?.additional_fields ?? [];
    return [
      ...organisationFields,
      ...tenantFields.filter(field => !organisationIds.has(field.id)),
    ];
  }

  getOrganisationPersonKey(person: Pick<Person, 'global_person_id' | 'appId'>): string | null {
    return getOrganisationPersonKey(person);
  }

  async getSharedPersonFieldValues(person: Pick<Person, 'global_person_id' | 'appId'>): Promise<Record<string, any>> {
    const orgId = this.organisation()?.id;
    const personKey = getOrganisationPersonKey(person);
    if (!orgId || !personKey) { return {}; }
    return this.orgSvc.getPersonFieldValues(orgId, personKey);
  }

  async hydrateSharedPersonFieldValues(
    players: Array<Pick<Person, 'global_person_id' | 'appId' | 'additional_fields'>>,
  ): Promise<void> {
    const orgId = this.organisation()?.id;
    if (!orgId) { return; }
    const personKeys = players
      .map(player => getOrganisationPersonKey(player))
      .filter((key): key is string => !!key);
    const valuesByPerson = await this.orgSvc.getPersonFieldValuesForPeople(orgId, [...new Set(personKeys)]);
    for (const player of players) {
      const personKey = getOrganisationPersonKey(player);
      if (!personKey) { continue; }
      const sharedValues = valuesByPerson.get(personKey);
      if (sharedValues) {
        player.additional_fields = { ...(player.additional_fields ?? {}), ...sharedValues };
      }
    }
  }

  async updateSharedPersonFieldValues(
    person: Pick<Person, 'global_person_id' | 'appId'>,
    values: Record<string, any>,
  ): Promise<void> {
    const orgId = this.organisation()?.id;
    const personKey = getOrganisationPersonKey(person);
    if (!orgId || !personKey) { return; }
    await this.orgSvc.updatePersonFieldValues(orgId, personKey, values);
  }

  async deleteSharedPersonFieldValues(fieldIds: string[]): Promise<void> {
    const orgId = this.organisation()?.id;
    if (!orgId) { return; }
    await this.orgSvc.deletePersonFieldValues(orgId, fieldIds);
  }

  /** Returns the org branding source if the tenant belongs to an org with
   *  branding set, otherwise falls back to the tenant's own branding fields. */
  getBrandingSource(): { logo_url?: string; branding_text?: string } {
    const org = this.organisation();
    if (org?.logo_url || org?.branding_text) {
      return { logo_url: org.logo_url, branding_text: org.branding_text };
    }
    return this.tenant() ?? {};
  }

  async getTenantsByUserId(): Promise<TenantUser[]> {
    return this.tenantSvc.getTenantsByUserId(this.user.id);
  }

  async getTenantUserById(id: string): Promise<TenantUser> {
    return this.tenantSvc.getTenantUserById(this.tenant().id, id);
  }

  async logout() {
    await supabase.auth.signOut();
    this.clearState();
    this.router.navigateByUrl('/login');
  }

  getShowSongsTab(): boolean {
    const value = this.user?.user_metadata?.[`showSongsTab_${this.tenant()?.id}`] || false;
    this.showSongsTabSignal.set(value);
    return value;
  }

  async setShowSongsTab(value: boolean): Promise<void> {
    await supabase.auth.updateUser({
      data: { [`showSongsTab_${this.tenant()?.id}`]: value }
    });
    if (this.user?.user_metadata) {
      this.user.user_metadata[`showSongsTab_${this.tenant()?.id}`] = value;
    }
    this.showSongsTabSignal.set(value);
  }

  getShowOrgPlansTab(): boolean {
    const value = this.user?.user_metadata?.[`showOrgPlansTab_${this.tenant()?.id}`] || false;
    this.showOrgPlansTabSignal.set(value);
    return value;
  }

  async setShowOrgPlansTab(value: boolean): Promise<void> {
    await supabase.auth.updateUser({
      data: { [`showOrgPlansTab_${this.tenant()?.id}`]: value }
    });
    if (this.user?.user_metadata) {
      this.user.user_metadata[`showOrgPlansTab_${this.tenant()?.id}`] = value;
    }
    this.showOrgPlansTabSignal.set(value);
  }

  getShowDashboardTab(): boolean {
    const value = this.user?.user_metadata?.[`showDashboardTab_${this.tenant()?.id}`] || false;
    this.showDashboardTabSignal.set(value);
    return value;
  }

  async setShowDashboardTab(value: boolean): Promise<void> {
    await supabase.auth.updateUser({
      data: { [`showDashboardTab_${this.tenant()?.id}`]: value }
    });
    if (this.user?.user_metadata) {
      this.user.user_metadata[`showDashboardTab_${this.tenant()?.id}`] = value;
    }
    this.showDashboardTabSignal.set(value);
  }

  getDashboardCardConfig(): DashboardCardConfig[] {
    const stored = this.user?.user_metadata?.[`dashboardCards_${this.tenant()?.id}`];
    if (Array.isArray(stored) && stored.length > 0) {
      const storedCards = stored as DashboardCardConfig[];
      // Add any new cards from defaults not yet in stored config
      const newCards = DEFAULT_DASHBOARD_CARDS.filter(d => !storedCards.some(s => s.id === d.id));
      const merged = newCards.length > 0 ? [...storedCards, ...newCards] : storedCards;
      // Filter out any stored cards with unknown IDs
      const validIds = DEFAULT_DASHBOARD_CARDS.map(d => d.id);
      return merged.filter(c => validIds.includes(c.id));
    }
    return [...DEFAULT_DASHBOARD_CARDS];
  }

  async resetDashboardCardConfig(): Promise<DashboardCardConfig[]> {
    const cards = [...DEFAULT_DASHBOARD_CARDS];
    await this.setDashboardCardConfig(cards);
    return cards;
  }

  async setDashboardCardConfig(cards: DashboardCardConfig[]): Promise<void> {
    await supabase.auth.updateUser({
      data: { [`dashboardCards_${this.tenant()?.id}`]: cards }
    });
    if (this.user?.user_metadata) {
      this.user.user_metadata[`dashboardCards_${this.tenant()?.id}`] = cards;
    }
  }

  /**
   * Permanently deletes the calling user's account: removes all tenant memberships,
   * player rows linked via appId, device tokens, notification config, and the auth
   * user itself. The edge function derives the user from their JWT, so a user can
   * only delete themselves. Signs out and redirects to /login on success.
   */
  async deleteAccount(): Promise<void> {
    const { error } = await supabase.functions.invoke('delete-account');
    if (error) {
      throw new Error(error.message || translate('db.deleteAccountFailed'));
    }
    await supabase.auth.signOut();
    this.clearState();
    this.router.navigateByUrl('/login');
  }

  /** Clears all tenant/user state. Called on SIGNED_OUT event or explicit logout. */
  clearState() {
    this.tenant.set(undefined);
    this.tenants.set([]);
    this.tenantUser.set(undefined);
    this.tenantUsers.set([]);
    this.initPromise = null;
  }

  async deleteViewer(viewer: Viewer): Promise<void> {
    this.checkDemoRestriction();
    try {
      await this.removeEmailFromAuth(viewer.appId, viewer.email);
    } catch (error) {
      Utils.showToast(translate('db.removeAuthEmailFailed'), 'danger');
      throw error;
    }

    const { error } = await supabase
      .from(SupabaseTable.VIEWERS)
      .delete()
      .match({ id: viewer.id });

    if (error) {
      Utils.showToast(translate('db.deleteViewerFailed'), 'danger');
      throw error;
    }
  }

  async getViewers(): Promise<Viewer[]> {
    return this.viewerParentSvc.getViewers(this.tenant().id);
  }

  async deleteParent(parent: Parent): Promise<void> {
    this.checkDemoRestriction();
    try {
      await this.removeEmailFromAuth(parent.appId, parent.email);
    } catch (error) {
      Utils.showToast(translate('db.removeAuthEmailFailed'), 'danger');
      throw error;
    }

    const { error } = await supabase
      .from('parents')
      .delete()
      .match({ id: parent.id });

    if (error) {
      Utils.showToast(translate('db.deleteParentFailed'), 'danger');
      throw error;
    }
  }

  async getParents(): Promise<Parent[]> {
    return this.viewerParentSvc.getParents(this.tenant().id);
  }

  async createViewer(viewer: Partial<Viewer>) {
    this.checkDemoRestriction();
    const appId: string = await this.registerUser(viewer.email as string, viewer.firstName as string, Role.VIEWER);

    const { error } = await supabase
      .from(SupabaseTable.VIEWERS)
      .insert({
        ...viewer,
        tenantId: this.tenant().id,
        appId
      });

    if (error) {
      throw new Error(translate('db.addViewerFailed'));
    }
  }

  async createParent(parent: Partial<Parent>) {
    this.checkDemoRestriction();
    const appId: string = await this.registerUser(parent.email as string, parent.firstName as string, Role.PARENT);

    const { error, data } = await supabase
      .from('parents')
      .insert({
        ...parent,
        tenantId: this.tenant().id,
        appId
      })
      .select()
      .single();

    if (error) {
      throw new Error(translate('db.addParentFailed'));
    }

    await this.updateTenantUser({
      parent_id: data.id
    }, appId);
  }

  async registerUser(
    email: string,
    name: string,
    role: Role,
    tenantId?: number,
    password?: string,
    tenantName?: string,
    self_register?: boolean,
    registerLink?: string,
  ): Promise<string> {
    this.checkDemoRestriction();
    const { userId, alreadyThere } = await this.getAppIdByEmail(email, tenantId || this.tenant().id, role) || {};

    if (userId) {
      if (alreadyThere) {
        if (role === Role.ADMIN) {
          try {
            await this.updateTenantUser({ role: Role.ADMIN }, userId);
          } catch (error) {
            throw new Error(translate('db.updateRoleFailed'));
          }
        }

        return userId;
      }
      await this.addUserToTenant(userId, role, email, tenantId, registerLink);
      if (!self_register) {
        const { data, error } = await supabase.functions.invoke('attendix-user', {
          body: {
            action: 'inform',
            email,
            name,
            role: Utils.getRoleText(role),
            roleId: role,
            tenantId: tenantId || this.tenant().id,
          },
        });

        if (error || !data?.mailSent) {
          throw new Error(translate('db.notifyUserFailed'));
        }
      }

      return userId;
    } else {
      const { data } = await supabase.rpc(
        'get_user_id_by_email',
        {
          email: email.toLowerCase(),
        }
      );

      if (data?.length && data[0].id) {
        await this.addUserToTenant(data[0].id, role, email, tenantId, registerLink);
        if (!self_register) {
          const { data: informData, error: informError } = await supabase.functions.invoke('attendix-user', {
            body: {
              action: 'inform',
              email,
              name,
              role: Utils.getRoleText(role),
              roleId: role,
              tenantId: tenantId || this.tenant().id,
            },
          });

          if (informError || !informData?.mailSent) {
            throw new Error(translate('db.notifyUserFailed'));
          }
        }
        return data[0].id;
      }
    }

    try {
      const { data, error } = await supabase.functions.invoke('attendix-user', {
        body: {
          action: 'register',
          email,
          name,
          role: Utils.getRoleText(role),
          roleId: role,
          tenantId: tenantId || this.tenant().id,
        },
      });

      if (error || !data?.user?.id) {
        throw new Error(translate('db.createAccountFailed'));
      }

      await this.addUserToTenant(data.user.id, role, email, tenantId, registerLink);

      return data.user.id;
    } catch (e: any) {
      throw new Error(e.message || translate('db.createAccountFailed'));
    }
  }

  async informUserAboutApproval(email: string, name: string, role: Role): Promise<void> {
    return this.userRegistrationSvc.informUserAboutApproval(email, name, role, this.tenant().id);
  }

  async informUserAboutReject(email: string, name: string): Promise<void> {
    return this.userRegistrationSvc.informUserAboutReject(email, name, this.tenant().id);
  }

  /** `registerLink`: the registration link of a sign-up by link (sent as header). */
  async addUserToTenant(userId: string, role: Role, email: string, tenantId?: number, registerLink?: string) {
    return this.userRegistrationSvc.addUserToTenant(userId, role, email, tenantId ?? this.tenant().id, registerLink);
  }

  async updateTenantUser(updates: Partial<TenantUser>, userId: string): Promise<void> {
    const dbFields = pickTenantUserFields(updates);
    const { data, error} = await supabase
      .from('tenantUsers')
      .update(dbFields as any)
      .match({ tenantId: this.tenant().id, userId });

    if (error) {
      throw new Error(translate('db.updateUserFailed'));
    }

    return data;
  }

  async getAppIdByEmail(email: string, tenantId: number, role?: Role): Promise<{
    userId: string;
    alreadyThere: boolean;
  } | undefined> {
    const { data, error } = await supabase
      .from('tenantUsers')
      .select('*')
      .ilike('email', `%${email}%`);

    const foundTenantUser = data.find((tenantUser: TenantUser) => tenantUser.tenantId === tenantId);

    if (foundTenantUser && foundTenantUser.role !== Role.ADMIN) {
      if (role === Role.ADMIN) {
        return {
          userId: foundTenantUser.userId,
          alreadyThere: true,
        };
      }

      if (
        foundTenantUser.role === Role.PLAYER ||
        foundTenantUser.role === Role.RESPONSIBLE ||
        foundTenantUser.role === Role.APPLICANT ||
        foundTenantUser.role === Role.HELPER
      ) {
        const { data: playersData, error: playersError } = await supabase
          .from('player')
          .select('*')
          .eq('tenantId', tenantId)
          .eq('appId', foundTenantUser.userId);

        if (playersError) {
          throw new Error(translate('db.loadUserFailed'));
        }

        if (playersData.length) {
          throw new Error(translate('db.userAlreadyInTenantAs', { name: `${playersData[0].firstName} ${playersData[0].lastName}`, role: Utils.getRoleText(foundTenantUser.role) }));
        } else {
          await supabase
            .from('tenantUsers')
            .delete()
            .match({ tenantId, userId: foundTenantUser.userId });

          return undefined;
        }
      } else if (foundTenantUser.role === Role.PARENT) {
        const { data: parentsData, error: parentsError } = await supabase
          .from('parents')
          .select('*')
          .eq('tenantId', tenantId)
          .eq('appId', foundTenantUser.userId);

        if (parentsError) {
          throw new Error(translate('db.loadUserFailed'));
        }

        if (parentsData.length) {
          throw new Error(translate('db.userAlreadyInInstanceAs', { name: `${parentsData[0].firstName} ${parentsData[0].lastName}`, role: translate('db.roleParent') }));
        } else {
          await supabase
            .from('tenantUsers')
            .delete()
            .match({ tenantId, userId: foundTenantUser.userId });
          return undefined;
        }
      } else if (foundTenantUser.role === Role.VIEWER) {
        const { data: viewersData, error: viewersError } = await supabase
          .from('viewers')
          .select('*')
          .eq('tenantId', tenantId)
          .eq('appId', foundTenantUser.userId);

        if (viewersError) {
          throw new Error(translate('db.loadUserFailed'));
        }

        if (viewersData.length) {
          throw new Error(translate('db.userAlreadyInTenantAs', { name: `${viewersData[0].firstName} ${viewersData[0].lastName}`, role: translate('db.roleViewer') }));
        } else {
          await supabase
            .from('tenantUsers')
            .delete()
            .match({ tenantId, userId: foundTenantUser.userId });
          return undefined;
        }
      } else {
        throw new Error(translate('db.userAlreadyInTenant'));
      }
    }

    if (foundTenantUser?.role === Role.ADMIN) {
      return {
        userId: foundTenantUser.userId,
        alreadyThere: true,
      };
    }

    if (error) {
      throw new Error(translate('db.loadUserFailed'));
    }

    return data.length ? {
      userId: data[0].userId,
      alreadyThere: false,
    } : undefined;
  }

  async createAccount(user: Player) {
    this.checkDemoRestriction();
    try {
      const mainGroupId = this.getMainGroup()?.id;
      const role = (mainGroupId === user.instrument ? Role.RESPONSIBLE : Role.PLAYER);
      let appId: string;
      try {
        appId = await this.registerUser(user.email as string, user.firstName, role);
      } catch (error) {
        Utils.showToast(`${user.firstName} ${user.lastName} - Fehler beim Erstellen des Accounts: ${error.message}`, 'danger');
        throw error;
      }
      const { data, error: updateError } = await supabase
        .from(SupabaseTable.PLAYER)
        .update({ appId })
        .match({ id: user.id })
        .select()
        .single();

      if (updateError) {
        throw new Error(translate('db.updateUserFailed2'));
      }

      return data;
    } catch (error) {
      throw new Error(error);
    }
  }

  async changePassword(password: string) {
    this.checkDemoRestriction();
    return this.authSvc.changePassword(password);
  }

  async login(email: string, password: string, returnEarly: boolean = false, loading?: HTMLIonLoadingElement): Promise<boolean> {
    const { data, error } = await supabase.auth.signInWithPassword({
      email, password,
    });

    if (error) {
      switch (error.code) {
        case 'invalid_login_credentials':
          Utils.showToast(translate('db.wrongCredentials'), 'danger', 5000);
          break;
        case 'user_disabled':
          Utils.showToast(translate('db.accountDisabled'), 'danger');
          break;
        case 'too_many_requests':
          Utils.showToast(translate('db.tooManyLogins'), 'danger');
          break;
        case 'invalid_email':
          Utils.showToast(translate('db.invalidEmail'), 'danger');
          break;
        case 'invalid_password':
          Utils.showToast(translate('db.invalidPassword'), 'danger');
          break;
        case 'user_not_found':
          Utils.showToast(translate('db.noAccount'), 'danger', 5000);
          break;
        case 'email_not_confirmed':
          // No toast here: the login page catches this code and shows an
          // actionable prompt offering to resend the confirmation email.
          break;
        case 'password_strength_insufficient':
          Utils.showToast(translate('db.weakPasswordRequirements'), 'danger');
          break;
        case 'invalid_credentials':
          Utils.showToast(translate('db.wrongCredentials'), 'danger', 5000);
          break;
        default:
          Utils.showToast(translate('db.loginFailed'), 'danger');
          break;
      }
      throw error;
    }

    if (data.user) {
      this.user = data.user;

      if (returnEarly) {
        return true;
      }

      await this.routeAfterAuth(loading);
    } else {
      Utils.showToast(translate('db.enterCorrectData'), 'danger');
    }

    return Boolean(data.user);
  }

  /**
   * Passwordless: request a 6-digit sign-in code by email.
   * @param allowCreate `shouldCreateUser` — `true` on registration surfaces
   * (tenant-register, register modal), `false` on the login page (sign-in only).
   * Returns `true` if the code was sent. Never throws; surfaces a German toast on error.
   */
  async sendEmailOtp(email: string, allowCreate: boolean): Promise<boolean> {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: allowCreate,
        // Flag OTP registrations so the "Confirm signup" email template shows the
        // 6-digit code instead of the confirmation link (which dead-ends the code
        // flow: the app is waiting on code entry). Only new-user creation sends
        // "Confirm signup"; existing users get the separate "Magic Link" template.
        data: allowCreate ? { signup_method: 'otp', terms_accepted_at: new Date().toISOString() } : undefined,
      },
    });

    if (error) {
      switch (error.code) {
        case 'over_email_send_rate_limit':
        case 'too_many_requests':
          Utils.showToast(translate('db.tooManyRequests'), 'danger');
          break;
        case 'invalid_email':
          Utils.showToast(translate('db.invalidEmail'), 'danger');
          break;
        case 'signup_disabled':
        case 'otp_disabled':
          // On a sign-in-only surface these codes mean Supabase refused to create
          // a new user — i.e. no account exists for this email.
          if (!allowCreate) {
            Utils.showToast(translate('db.noAccount'), 'danger', 5000);
            throw error;
          }
          Utils.showToast(translate('db.otpUnavailable'), 'danger');
          break;
        case 'user_not_found':
          Utils.showToast(translate('db.noAccount'), 'danger', 5000);
          throw error;
        default:
          // Supabase returns signup_disabled/otp_disabled (not user_not_found) when
          // shouldCreateUser=false and the email is unknown — catch that here too.
          if (!allowCreate) {
            Utils.showToast(translate('db.noAccount'), 'danger', 5000);
            throw error;
          }
          // Unknown-email on a sign-in-only surface may return a generic error
          // (enumeration protection), so we do not rely on a specific code here.
          Utils.showToast(translate('db.codeSendFailed'), 'danger');
          break;
      }
      return false;
    }

    Utils.showToast(translate('db.codeSent'), 'success');
    return true;
  }

  /**
   * Passwordless: verify the 6-digit code and establish a session.
   * On success sets `this.user`; unless `returnEarly` is set, routes via
   * `routeAfterAuth`. Returns `true` on success. Never throws; German toast on error.
   */
  async verifyEmailOtp(email: string, code: string, returnEarly: boolean = false, loading?: HTMLIonLoadingElement): Promise<boolean> {
    // ion-input-otp may bind the value as a number; coerce to a string token.
    const token = String(code ?? '').trim();

    // Supabase issues the code against different OTP types depending on the
    // surface: an existing user gets a 'magiclink'/'email' code, a brand-new
    // user (shouldCreateUser: true) gets a 'signup' confirmation code. The
    // token is only valid against its own type, so try 'email' first and fall
    // back to 'signup' on an invalid-token error. This lets the same method
    // serve login (existing) and registration (new) without the caller knowing.
    let { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: 'email',
    });

    if (error && error.code !== 'otp_expired' && error.code !== 'too_many_requests') {
      ({ data, error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'signup',
      }));
    }

    if (error) {
      switch (error.code) {
        case 'otp_expired':
          Utils.showToast(translate('db.codeExpired'), 'danger');
          break;
        case 'too_many_requests':
          Utils.showToast(translate('db.tooManyAttempts'), 'danger');
          break;
        default:
          Utils.showToast(translate('db.codeInvalid'), 'danger');
          break;
      }
      return false;
    }

    if (data.user) {
      this.user = data.user;

      if (returnEarly) {
        return true;
      }

      await this.routeAfterAuth(loading);
    }

    return Boolean(data.user);
  }

  /**
   * Load the user's tenant context and navigate to the correct landing page.
   * Used after a normal login as well as after a signup email confirmation
   * (which establishes a session via verifyOtp without going through login()).
   * A freshly-confirmed user with no tenantUser is sent to /register.
   */
  async routeAfterAuth(loading?: HTMLIonLoadingElement, tenantId?: number) {
    await this.setTenant(tenantId, !tenantId, loading);
    if (this.tenantUser()) {
      // Vor dem Login geöffneter Dateiablage-Link (siehe OpenFilePage).
      const pendingFileLink = this.filesSvc.consumePendingLink();
      if (pendingFileLink) {
        this.router.navigateByUrl(pendingFileLink);
        return;
      }
      const role = this.tenantUser().role;
      const useDashboard =
        this.showDashboardTabSignal() &&
        [Role.ADMIN, Role.RESPONSIBLE].includes(role);
      this.router.navigateByUrl(useDashboard ? '/tabs/home-dashboard' : Utils.getUrl(role));
    } else {
      this.router.navigateByUrl('/register');
    }
  }

  async register(email: string, password: string): Promise<{ user: User; new: boolean } | null> {
    const { error, data } = await supabase.auth.signUp({
      email, password,
      options: {
        emailRedirectTo: `https://attendix.de/login`,
        data: { terms_accepted_at: new Date().toISOString() },
      }
    });

    // Our own server answers an existing address with 422 user_already_exists,
    // the Cloud returned a user without identities. Treat both the same way.
    const exists = error?.code === 'user_already_exists';
    if (error && !exists) {
      Utils.showToast(translate('db.registerFailed'), 'danger');
      return null;
    }

    if (exists || !data.user?.identities?.length) {
      const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
        email, password,
      });

      if (loginError) {
        throw new Error(translate('db.emailExists'));
      }

      return {
        user: loginData.user,
        new: false,
      };
    }

    return {
      user: data.user,
      new: true,
    };
  }

  async getPlayerProfile(): Promise<Player | null> {
    return this.playerSvc.getPlayerProfile(this.user.id, this.tenant().id);
  }

  async updateProfile(updates: Partial<Player>, churchId?: string): Promise<void> {
    this.checkDemoRestriction();

    const safeUpdates: any = { ...updates };

    // Never persist a data URL in `img`. If one slipped in (e.g. stale form
    // state after a failed image upload), upload it now and store the public
    // URL instead; if we can't, drop the field so we at least don't pollute
    // the row.
    if (typeof safeUpdates.img === 'string' && safeUpdates.img.startsWith('data:image/')) {
      try {
        const response = await fetch(safeUpdates.img);
        const blob = await response.blob();
        const file = new File([blob], `${Utils.getId()}.jpg`, { type: blob.type });

        const { data: existing } = await supabase
          .from('player')
          .select('id, appId')
          .eq('appId', this.user.id)
          .limit(1)
          .single();

        if (existing?.id) {
          safeUpdates.img = await this.imageSvc.updateImage(existing.id, file, existing.appId, this.user.id);
        } else {
          delete safeUpdates.img;
        }
      } catch (e) {
        console.error('updateProfile: failed to convert data URL to upload', e);
        delete safeUpdates.img;
      }
    } else {
      // Defense in depth: any other non-image data: URL is also invalid.
      const sanitized = sanitizeImg(safeUpdates.img);
      if (sanitized === undefined && 'img' in safeUpdates) {
        delete safeUpdates.img;
      }
    }

    const { error } = await supabase
      .from('player')
      .update(safeUpdates as any)
      .match({ appId: this.user.id });

    if (error) {
      Utils.showToast(translate('db.updateProfileFailed'), 'danger');
      throw error;
    }

    if (churchId) {
      const { data: players } = await supabase
        .from('player')
        .select('*')
        .eq('appId', this.user.id);

      if (players && players.length > 0) {
        for (const player of players) {
          const additional_fields: any = player.additional_fields || {};
          if (additional_fields?.bfecg_church && additional_fields.bfecg_church !== churchId) {
            additional_fields.bfecg_church = churchId;
            const { error: updateError } = await supabase
              .from('player')
              .update({ additional_fields })
              .match({ id: player.id });

            if (updateError) {
              Utils.showToast(translate('db.updateChurchFailed'), 'danger');
              throw updateError;
            }
          }
        }
      }
    }

    return;
  }

  getCurrentAttDate() {
    return this.tenant().seasonStart || dayjs('2023-01-01').toISOString();
  }

  setCurrentAttDate(date: string) {
    this.attDate = date;
  }

  async getRoleFromTenantUser(appId: string): Promise<Role> {
    const { data, error } = await supabase
      .from('tenantUsers')
      .select('role')
      .eq('tenantId', this.tenant().id)
      .eq('userId', appId)
      .maybeSingle();

    if (error) {
      throw new Error(translate('db.loadRoleFailed'));
    }

    return data?.role ?? Role.NONE;
  }

  async getPlayerByAppId(showToast: boolean = true): Promise<Player> {
    return this.playerSvc.getPlayerByAppId(this.user.id, this.tenant().id, showToast);
  }

  async getPlayers(all: boolean = false): Promise<Player[]> {
    if (all) {
      const { data, error } = await supabase
        .from('player')
        .select('*')
        .is('pending', false)
        .eq('tenantId', this.tenant().id);

      if (error) {
        Utils.showToast(translate('db.loadPeopleFailed'), 'danger');
        throw error;
      }

      return data.map((player) => ({
          ...player,
          history: player.history as any,
        })) as any;
    }

    if (this.tenantUser().role === Role.PARENT) {
      const { data, error } = await supabase
        .from('player')
        .select('*, person_attendances(*)')
        .eq('tenantId', this.tenant().id)
        .is('pending', false)
        .eq('parent_id', this.tenantUser().parent_id)
        .is('left', null)
        .order('instrument')
        .order('isLeader', {
          ascending: false
        })
        .order('lastName');

      if (error) {
        Utils.showToast(translate('db.loadChildrenFailed'));
        throw error;
      }

      return (data as any).map((player) => ({
          ...player,
          history: player.history.filter((his: PlayerHistoryEntry) => [PlayerHistoryType.PAUSED, PlayerHistoryType.UNPAUSED, PlayerHistoryType.INSTRUMENT_CHANGE].includes(his.type)) as any,
        })) as any;
    }

    const { data, error } = await supabase
      .from('player')
      .select('*, person_attendances(*)')
      .eq('tenantId', this.tenant().id)
      .is('left', null)
      .is('pending', false)
      .order('instrument')
      .order('isLeader', {
        ascending: false
      })
      .order('lastName');

    if (error) {
      Utils.showToast(translate('db.loadPeopleFailed'), 'danger');
      throw error;
    }

    return (data as any).map((player) => ({
        ...player,
        history: player.history as any,
      })) as any;
  }

  async getPlayersByGroup(groupId: number): Promise<Player[]> {
    return this.playerSvc.getPlayersByGroup(this.tenant().id, groupId);
  }

  async getPendingPersons(): Promise<Player[]> {
    return this.playerSvc.getPendingPersons(this.tenant().id);
  }

  async resetPassword(email: string) {
    const loading = await Utils.getLoadingElement();
    loading.present();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://attendix.de/resetPassword',
    });

    loading.dismiss();

    if (error) {
      Utils.showToast(translate('db.resetPasswordFailed'), 'danger');
      return;
    }

    Utils.showToast(translate('db.resetPasswordSent'), 'success', 4000);
  }

  async resendConfirmationEmail(email: string): Promise<void> {
    return this.authSvc.resendConfirmationEmail(email);
  }

  /**
   * Set a new password for the currently authenticated (recovery) user.
   * Returns a result the caller can act on instead of toasting directly, so
   * the recovery alert can stay open and let the user retry on failure.
   */
  async updatePassword(password: string): Promise<{ success: boolean; message: string }> {
    const loading = await Utils.getLoadingElement();
    loading.present();
    const { data, error } = await supabase.auth.updateUser({
      password,
    });

    loading.dismiss();

    if (!error && data?.user) {
      return { success: true, message: translate('db.passwordUpdated') };
    }

    console.error('[updatePassword] failed:', error);

    let message: string;
    switch (error?.code) {
      case 'same_password':
        message = translate('db.passwordSameAsOld');
        break;
      case 'weak_password':
      case 'password_strength_insufficient':
        message = translate('db.passwordTooWeak');
        break;
      case 'over_request_rate_limit':
      case 'too_many_requests':
        message = translate('db.tooManyAttemptsWait');
        break;
      case 'session_not_found':
      case 'session_expired':
        message = translate('db.sessionExpired');
        break;
      default:
        message = translate('db.passwordChangeFailed');
        break;
    }

    return { success: false, message };
  }

  async getLeftPlayers(): Promise<Player[]> {
    return this.playerSvc.getLeftPlayers(this.tenant().id);
  }

  async getPlayersWithoutAccount(): Promise<Player[]> {
    return this.playerSvc.getPlayersWithoutAccount(this.tenant().id);
  }

  async getConductors(all: boolean = false, tenantId?: number, mainGroupId?: number): Promise<Person[]> {
    const mainGroupIdLocal = mainGroupId ?? this.getMainGroup()?.id;
    if (!mainGroupIdLocal) {
      throw new Error(translate('db.mainGroupNotFound'));
    }
    return this.conductorSvc.getConductors(mainGroupIdLocal, tenantId ?? this.tenant().id, all);
  }

  async addPlayer(
    player: Player,
    register: boolean,
    role: Role,
    tenantId?: number,
    password?: string,
    tenantName?: string,
    /** The registration link of a sign-up by link: sent as header with its inserts and updates. */
    registerLink?: string,
  ): Promise<{ userId: number; created: boolean }> {
    this.checkDemoRestriction();
    let created = false;
    if (!this.tenant()?.maintainTeachers) {
      delete player.teacher;
    }

    if (!this.user && password) {
      try {
        const { user, new: isNew } = await this.register(player.email, password);
        created = isNew;
        await this.addUserToTenant(user?.id, role, player.email, tenantId, registerLink);
        player.appId = user?.id;
      } catch (error) {
        throw new Error(translate('db.createAccountFailedWith', { error: error.message }));
      }
    } else if (player.email && register && role) {
      const appId: string = await this.registerUser(
        player.email,
        player.firstName,
        role,
        tenantId,
        password,
        tenantName,
        player.self_register,
        registerLink,
      );
      player.appId = appId;
    }

    // If the user already has a player row (e.g. previously left), reactivate it
    // instead of inserting a duplicate. This covers the case where the tenantUsers
    // entry was cleaned up but the player row still exists with left != null.
    const effectiveTenantId = tenantId ?? this.tenant().id;
    if (player.appId) {
      const { data: existing } = await withRegisterLink(supabase
        .from('player')
        .select('id')
        .eq('appId', player.appId)
        .eq('tenantId', effectiveTenantId)
        .limit(1), registerLink)
        .maybeSingle();

      if (existing?.id) {
        const reactivateFields = pickPersonFields({
          ...player,
          tenantId: effectiveTenantId,
          history: player.history as any,
        }) as any;
        delete reactivateFields.id;
        reactivateFields.left = null;

        const { data: updated, error: updateError } = await withRegisterLink(supabase
          .from('player')
          .update(reactivateFields)
          .eq('id', existing.id)
          .select(), registerLink)
          .single();

        if (updateError) {
          console.error('addPlayer reactivate error', updateError);
          throw new Error(updateError.message);
        }

        if (!player.pending) {
          await this.addRegisteredPlayerToAttendances(updated as unknown as Player, tenantId, registerLink);
        }

        return { userId: updated.id, created };
      }
    }

    // Check if img is a data URL and convert it to a File for upload
    let imageToUpload: File | null = null;
    if (player.img && player.img.startsWith('data:image/')) {
      try {
        // Convert data URL to Blob, then to File
        const response = await fetch(player.img);
        const blob = await response.blob();
        imageToUpload = new File([blob], `${Utils.getId()}.jpg`, { type: blob.type });
        // Temporarily set img to empty string, will be updated after insert
        player.img = '';
      } catch (error) {
        console.error('Error converting data URL to File:', error);
        player.img = ''; // Fallback: clear the data URL
      }
    }

    // Defense in depth: never let any other `data:` URL reach the DB.
    if (sanitizeImg(player.img) === undefined) {
      player.img = '';
    }

    const { data, error } = await withRegisterLink(supabase
      .from('player')
      .insert(pickPersonFields({
        ...player,
        tenantId: effectiveTenantId,
        id: Utils.getId(),
        history: player.history as any
      }) as any)
      .select(), registerLink)
      .single();

    if (error) {
      console.error('addPlayer insert error', error);
      throw new Error(error.message);
    }

    // Upload image after player is created
    if (imageToUpload) {
      try {
        const imageUrl = await this.imageSvc.updateImage(data.id, imageToUpload, player.appId, this.user?.id, registerLink);
        data.img = imageUrl; // Update the returned data with the new image URL
      } catch (error) {
        console.error('Error uploading image:', error);
      }
    }

    if (!player.pending) {
      await this.addRegisteredPlayerToAttendances(data as unknown as Player, tenantId, registerLink);
    }

    return {
      userId: data.id,
      created,
    };
  }

  /**
   * {@link addPlayerToAttendancesByDate} after `addPlayer`. For a sign-up by
   * link the person is already stored: a failure here must not fail the
   * registration, so it is only logged.
   */
  private async addRegisteredPlayerToAttendances(player: Player, tenantId: number | undefined, registerLink?: string): Promise<void> {
    if (!registerLink) {
      await this.addPlayerToAttendancesByDate(player, tenantId);
      return;
    }
    try {
      await this.addPlayerToAttendancesByDate(player, tenantId, registerLink);
    } catch (error) {
      console.warn('addPlayer: adding the registration to its attendances failed (non-blocking)', error);
    }
  }

  /**
   * `registerLink`: for a sign-up by link the extra fields of the group come
   * from the link (`public_register_tenant`), since the new member may not
   * read the group row itself.
   */
  async addPlayerToAttendancesByDate(player: Player, tenantId?: number, registerLink?: string) {
    const attData: Attendance[] = await this.getAttendancesByDate(player.joined, tenantId);
    if (!attData?.length) {
      return;
    }

    let attendanceTypes: AttendanceType[] = this.attendanceTypes();
    let tenantAdditionalFields = this.tenant()?.additional_fields;

    if (tenantId) {
      attendanceTypes = await this.getAttendanceTypes(tenantId);
      const tenantData = registerLink
        ? await this.tenantSvc.getTenantByRegisterId(registerLink)
        : await this.tenantSvc.getTenantById(tenantId);
      tenantAdditionalFields = tenantData?.additional_fields;
    }

    // Get existing person_attendances to avoid duplicates
    const existingPersonAttendances = tenantId
      ? await this.getPersonAttendancesForTenant(player.id, tenantId)
      : await this.getPersonAttendances(player.id, false);
    const existingAttendanceIds = new Set(existingPersonAttendances.map(pa => pa.attendance_id));

    const attToAdd: PersonAttendance[] = attData
      .filter((att: Attendance) => {
        // Skip if person already has an entry for this attendance
        if (existingAttendanceIds.has(att.id)) {
          return false;
        }

        const attType = attendanceTypes.find((type: AttendanceType) => type.id === att.type_id);
        if (!attType) { return false; }
        return attType.relevant_groups.length === 0 || attType.relevant_groups.includes(player.instrument);
      })
      .filter((att: Attendance) => {
        const attType = attendanceTypes.find((type: AttendanceType) => type.id === att.type_id);
        if (!attType) { return false; }
        if (attType.additional_fields_filter?.key && attType.additional_fields_filter?.option != null && tenantAdditionalFields?.find(field => field.id === attType.additional_fields_filter.key)) {
          const defaultValue = tenantAdditionalFields.find(field => field.id === attType.additional_fields_filter.key)?.defaultValue;
          const additionalField = player.additional_fields?.[attType.additional_fields_filter.key] ?? defaultValue;
          return additionalField === attType.additional_fields_filter.option;
        }

        return true;
      })
      .map((att: Attendance) => {
        const type = attendanceTypes.find((type: AttendanceType) => type.id === att.type_id);

        return {
          attendance_id: att.id,
          person_id: player.id,
          notes: '',
          status: type.default_status,
        };
      });

    if (attToAdd.length === 0) {
      return;
    }
    await this.addPersonAttendances(attToAdd);
  }

  /**
   * Trägt eine Person in alle kommenden Termine ein, in denen sie noch fehlt.
   * Wirft bei Lade- oder Speicherfehlern, damit Aufrufer (z. B. die automatische
   * Reaktivierung) nicht still weitermachen und die Person in den Terminen fehlt.
   */
  async addPlayerToUpcomingAttendances(person: Person, group: number, shiftId?: string) {
    const { data: upcoming, error: upcomingError } = await supabase
      .from('attendance')
      .select('*')
      .eq('tenantId', this.tenant().id)
      .gt('date', dayjs().startOf('day').toISOString())
      .order('date', { ascending: true });

    if (upcomingError) {
      throw upcomingError;
    }

    const attData: Attendance[] = (upcoming as any) ?? [];

    if (attData.length) {
      // Vorhandene Einträge direkt über die Termin-IDs prüfen, um Duplikate zu vermeiden
      const { data: existing, error: existingError } = await supabase
        .from('person_attendances')
        .select('attendance_id')
        .eq('person_id', person.id)
        .in('attendance_id', attData.map((att: Attendance) => att.id));

      if (existingError) {
        throw existingError;
      }

      const existingAttendanceIds = new Set((existing ?? []).map((pa: any) => pa.attendance_id));

      const attToAdd: PersonAttendance[] = attData
        .filter((att: Attendance) => {
          // Skip if person already has an entry for this attendance
          if (existingAttendanceIds.has(att.id)) {
            return false;
          }

          const attType = this.attendanceTypes().find((type: AttendanceType) => type.id === att.type_id);
          if (!attType) {
            return false;
          }
          return !attType.relevant_groups?.length || attType.relevant_groups.includes(group);
        })
        .filter((att: Attendance) => {
          const attType = this.attendanceTypes().find((type: AttendanceType) => type.id === att.type_id);
          if (attType.additional_fields_filter?.key && attType.additional_fields_filter?.option != null && this.tenant().additional_fields?.find(field => field.id === attType.additional_fields_filter.key)) {
            const defaultValue = this.tenant().additional_fields.find(field => field.id === attType.additional_fields_filter.key)?.defaultValue;
            const additionalField = person.additional_fields?.[attType.additional_fields_filter.key] ?? defaultValue;
            return additionalField === attType.additional_fields_filter.option;
          }

          return true;
        })
        .map((att: Attendance) => {
          const attType = this.attendanceTypes().find((type: AttendanceType) => type.id === att.type_id);

          if (!attType) {
            throw new Error(translate('db.loadAttendanceTypeFailed'));
          }

          let status = attType.default_status;
          let notes = '';

          if (shiftId && !attType.all_day) {
            const shift = this.shifts().find((s: ShiftPlan) => s.id === shiftId);

            const result = Utils.getStatusByShift(
              shift,
              att.date,
              att.start_time,
              att.end_time,
              status,
              person.shift_start,
              person.shift_name
            );

            status = result.status;
            notes = result.note;
          }

          return {
            attendance_id: att.id,
            person_id: person.id,
            notes,
            status,
          };
        });

      if (attToAdd.length > 0) {
        await this.addPersonAttendances(attToAdd);
      }
    }
  }

  async removePlayerFromUpcomingAttendances(id: number, left?: string, from?: string, tenantId?: number) {
    let attData: Attendance[];

    if (left) {
      attData = await this.getAttendancesByDate(left, tenantId);
    } else if (from) {
      // Pause with a start date: drop the player from every attendance on/after `from`
      // (including past ones), so historical and upcoming participation both reflect the pause.
      const fromIso = dayjs(from).startOf('day').toISOString();
      const { data } = await supabase
        .from('attendance')
        .select('*')
        .eq('tenantId', tenantId ?? this.tenant().id)
        .gte('date', fromIso)
        .order('date', { ascending: false });
      attData = (data as any) ?? [];
    } else {
      attData = await this.getUpcomingAttendances(tenantId);
    }

    if (attData?.length) {
      await this.deletePersonAttendances(attData.map((att: Attendance) => att.id), id);
    }
  }

  /**
   * Sync player with upcoming attendances based on additional_fields_filter changes.
   * When a player's additional_field value changes and an attendance type has a filter
   * on that field, this method adds or removes the player from upcoming attendances.
   *
   * @param player The player with updated additional_fields
   * @param oldAdditionalFields The previous additional_fields values
   */
  /**
   * Recompute a player's membership in all upcoming attendances after a
   * change to a filter-relevant property (group / `instrument` or an
   * additional field). Attendance types can be scoped by `relevant_groups`
   * and/or `additional_fields_filter`; when a bulk "Einteilung" moves a person
   * between groups or changes such a field, the person must be added to
   * attendances they now match and removed from ones they no longer match.
   *
   * Only touches attendance types that actually declare a filter, and only
   * runs when the group or a filter-relevant additional field changed — so a
   * no-op edit costs one attendanceTypes() scan and nothing else.
   */
  async syncPlayerWithUpcomingAttendances(
    player: Player,
    oldInstrument: number | undefined,
    oldAdditionalFields: Record<string, any> | undefined
  ): Promise<void> {
    // Types that scope participation by group and/or additional field.
    const filteredTypes = this.attendanceTypes().filter(
      (type: AttendanceType) =>
        (type.relevant_groups?.length > 0) ||
        (type.additional_fields_filter?.key && type.additional_fields_filter?.option != null)
    );

    if (filteredTypes.length === 0) {
      return;
    }

    const groupChanged = oldInstrument !== player.instrument;

    // Determine which additional fields (used by any filtered type) changed.
    const changedFields = new Set<string>();
    const newFields = player.additional_fields || {};
    const oldFields = oldAdditionalFields || {};
    for (const type of filteredTypes) {
      const filterKey = type.additional_fields_filter?.key;
      if (!filterKey) {continue;}
      const fieldDef = this.tenant().additional_fields?.find(f => f.id === filterKey);
      if (!fieldDef) {continue;}
      const oldValue = oldFields[filterKey] ?? fieldDef.defaultValue;
      const newValue = newFields[filterKey] ?? fieldDef.defaultValue;
      if (oldValue !== newValue) {
        changedFields.add(filterKey);
      }
    }

    if (!groupChanged && changedFields.size === 0) {
      return;
    }

    const upcomingAttendances = await this.getUpcomingAttendances();
    if (!upcomingAttendances?.length) {
      return;
    }

    const existingPersonAttendances = await this.getPersonAttendances(player.id, false);
    const existingAttendanceIds = new Set(existingPersonAttendances.map(pa => pa.attendance_id));

    const attToAdd: PersonAttendance[] = [];
    const attToRemove: number[] = [];

    for (const att of upcomingAttendances) {
      const attType = filteredTypes.find(t => t.id === att.type_id);
      if (!attType) {continue;}

      // Skip this attendance unless a change we made could affect its filter.
      const affectsGroup = groupChanged && attType.relevant_groups?.length > 0;
      const filterKey = attType.additional_fields_filter?.key;
      const affectsField = !!filterKey && changedFields.has(filterKey);
      if (!affectsGroup && !affectsField) {continue;}

      const shouldBeInAttendance = this.playerMatchesAttendanceType(player, attType);
      const isInAttendance = existingAttendanceIds.has(att.id);

      if (shouldBeInAttendance && !isInAttendance) {
        attToAdd.push({
          attendance_id: att.id,
          person_id: player.id,
          notes: '',
          status: attType.default_status,
        });
      } else if (!shouldBeInAttendance && isInAttendance) {
        attToRemove.push(att.id);
      }
    }

    if (attToAdd.length > 0) {
      await this.addPersonAttendances(attToAdd);
    }
    if (attToRemove.length > 0) {
      await this.deletePersonAttendances(attToRemove, player.id);
    }
  }

  /** Whether a player currently satisfies an attendance type's group + additional-field filters. */
  private playerMatchesAttendanceType(player: Player, attType: AttendanceType): boolean {
    if (player.paused) {return false;}

    if (attType.relevant_groups?.length > 0 && !attType.relevant_groups.includes(player.instrument)) {
      return false;
    }

    const filterKey = attType.additional_fields_filter?.key;
    if (filterKey && attType.additional_fields_filter?.option != null) {
      const fieldDef = this.tenant().additional_fields?.find(f => f.id === filterKey);
      if (fieldDef) {
        const playerValue = player.additional_fields?.[filterKey] ?? fieldDef.defaultValue;
        if (playerValue !== attType.additional_fields_filter.option) {
          return false;
        }
      }
    }

    return true;
  }

  async syncPlayerWithUpcomingAttendancesByAdditionalFields(
    player: Player,
    oldAdditionalFields: Record<string, any> | undefined
  ): Promise<void> {
    // Get all attendance types that have additional_fields_filter
    const typesWithFilter = this.attendanceTypes().filter(
      (type: AttendanceType) => type.additional_fields_filter?.key && type.additional_fields_filter?.option != null
    );

    if (typesWithFilter.length === 0) {
      return;
    }

    // Check which fields changed
    const changedFields = new Set<string>();
    const newFields = player.additional_fields || {};
    const oldFields = oldAdditionalFields || {};

    for (const type of typesWithFilter) {
      const filterKey = type.additional_fields_filter.key;
      const fieldDef = this.tenant().additional_fields?.find(f => f.id === filterKey);
      if (!fieldDef) {continue;}

      const oldValue = oldFields[filterKey] ?? fieldDef.defaultValue;
      const newValue = newFields[filterKey] ?? fieldDef.defaultValue;

      if (oldValue !== newValue) {
        changedFields.add(filterKey);
      }
    }

    if (changedFields.size === 0) {
      return;
    }

    // Get all upcoming attendances
    const upcomingAttendances = await this.getUpcomingAttendances();

    if (!upcomingAttendances?.length) {
      return;
    }

    // Get existing person_attendances for this player
    const existingPersonAttendances = await this.getPersonAttendances(player.id, false);
    const existingAttendanceIds = new Set(existingPersonAttendances.map(pa => pa.attendance_id));

    const attToAdd: PersonAttendance[] = [];
    const attToRemove: number[] = []; // attendance IDs to remove player from

    for (const att of upcomingAttendances) {
      const attType = typesWithFilter.find(t => t.id === att.type_id);
      if (!attType) {continue;}

      const filterKey = attType.additional_fields_filter.key;
      if (!changedFields.has(filterKey)) {continue;}

      // Check if player should be in this attendance based on other criteria first
      if (player.paused) {continue;}
      if (attType.relevant_groups.length > 0 && !attType.relevant_groups.includes(player.instrument)) {continue;}

      const fieldDef = this.tenant().additional_fields?.find(f => f.id === filterKey);
      if (!fieldDef) {continue;}

      const playerValue = (player.additional_fields?.[filterKey] ?? fieldDef.defaultValue);
      const shouldBeInAttendance = playerValue === attType.additional_fields_filter.option;
      const isInAttendance = existingAttendanceIds.has(att.id);

      if (shouldBeInAttendance && !isInAttendance) {
        // Add player to attendance
        attToAdd.push({
          attendance_id: att.id,
          person_id: player.id,
          notes: '',
          status: attType.default_status,
        });
      } else if (!shouldBeInAttendance && isInAttendance) {
        // Remove player from attendance
        attToRemove.push(att.id);
      }
    }

    // Execute additions
    if (attToAdd.length > 0) {
      await this.addPersonAttendances(attToAdd);
    }

    // Execute removals
    if (attToRemove.length > 0) {
      await this.deletePersonAttendances(attToRemove, player.id);
    }
  }

  async updatePlayer(
    player: Player,
    pausedAction?: boolean,
    createAccount?: boolean,
    role?: Role,
    updateShifts?: boolean,
    pauseFrom?: string
  ): Promise<Player[]> {
    this.checkDemoRestriction();
    const dataToUpdate: Player = { ...player };
    delete dataToUpdate.id;
    delete dataToUpdate.created_at;
    delete dataToUpdate.groupName;
    delete dataToUpdate.firstOfInstrument;
    delete dataToUpdate.isNew;
    delete dataToUpdate.instrumentLength;
    delete dataToUpdate.teacherName;
    delete dataToUpdate.criticalReasonText;
    delete dataToUpdate.isPresent;
    delete dataToUpdate.text;
    delete dataToUpdate.attStatus;
    delete dataToUpdate.person_attendances;
    delete dataToUpdate.percentage;
    delete dataToUpdate.lateCount;  // Computed field, not stored in DB

    if (createAccount && player.email && role) {
      const appId: string = await this.registerUser(player.email, player.firstName, role);
      dataToUpdate.appId = appId;
    }

    const { data, error } = await supabase
      .from('player')
      .update(pickPersonFields({
        ...dataToUpdate,
        history: dataToUpdate.history as any,
      }) as any)
      .match({ id: player.id })
      .select();

    if (error) {
      throw new Error(translate('db.updatePlayerFailed'));
    }

    if (pausedAction) {
      if (player.paused) {
        this.removePlayerFromUpcomingAttendances(player.id, undefined, pauseFrom);
      } else {
        this.addPlayerToUpcomingAttendances(player, player.instrument, player.shift_id).catch((e) => {
          console.error('Eintragen in kommende Termine fehlgeschlagen', player.id, e);
          Utils.showToast(translate('svc.addPersonAttendancesFailed'), 'danger');
        });
      }
    }

    if (updateShifts) {
      await this.updateShiftAssignmentsForPerson(player);
    }

    return data.map((player) => ({
        ...player,
        history: player.history as any,
      })) as unknown as Player[];
  }

  async pausePlayerInOtherTenant(
    playerId: number,
    tenantId: number,
    paused: boolean,
    pausedUntil: string | null,
    history: PlayerHistoryEntry[],
    pauseFrom?: string
  ): Promise<void> {
    const { error } = await supabase
      .from('player')
      .update({ paused, paused_until: pausedUntil, history: history as any })
      .eq('id', playerId);

    if (error) {
      throw new Error(translate('db.pauseOtherFailed'));
    }

    if (paused) {
      await this.removePlayerFromUpcomingAttendances(playerId, undefined, pauseFrom, tenantId);
    }
  }

  async checkAndUnpausePlayers(): Promise<void> {
    const today = dayjs().format('YYYY-MM-DD');

    const { data: pausedPlayers, error } = await supabase
      .from('player')
      .select('*')
      .eq('tenantId', this.tenant().id)
      .eq('paused', true)
      .not('paused_until', 'is', null)
      .lte('paused_until', today);

    if (error) {
      console.error('Fehler beim Prüfen pausierter Personen', error);
      return;
    }

    for (const player of pausedPlayers || []) {
      // Erst in die Termine eintragen, dann die Pause aufheben. Schlägt das Eintragen
      // fehl, bleibt die Person pausiert und wird beim nächsten Aufruf erneut versucht.
      // Sonst wäre sie reaktiviert, würde aber in allen kommenden Terminen fehlen.
      try {
        await this.addPlayerToUpcomingAttendances(player as unknown as Person, player.instrument, player.shift_id);
      } catch (e) {
        console.error('Automatische Reaktivierung: Eintragen in Termine fehlgeschlagen', player.id, e);
        continue;
      }

      const history: PlayerHistoryEntry[] = (player.history as unknown as PlayerHistoryEntry[]) || [];
      history.push({
        date: new Date().toISOString(),
        text: 'Automatisch reaktiviert (Pausendatum erreicht)',
        type: PlayerHistoryType.UNPAUSED,
      });

      try {
        await this.updatePlayer({
          ...player,
          paused: false,
          paused_until: null,
          history,
        } as Player);
      } catch (e) {
        console.error('Automatische Reaktivierung fehlgeschlagen', player.id, e);
      }
    }
  }

  async updateShiftAssignmentsForPerson(person: Person) {
    const attData: PersonAttendance[] = await this.getPersonAttendances(person.id);
    const shift = this.shifts().find((s: ShiftPlan) => s.id === person.shift_id);

    // Phase 1: Reset all future shift-excused entries to default (always, before re-applying).
    // Also mutates the local attData so Phase 2 sees the reset status.
    for (const att of attData) {
      if (dayjs(att.attendance.date).isBefore(dayjs(), 'day')) { continue; }
      if (!Utils.isWorkExcused(att.notes) || att.status !== AttendanceStatus.Excused) { continue; }
      const type = this.attendanceTypes().find((t: AttendanceType) => t.id === att.attendance.type_id);
      if (!type) { continue; }
      await this.updatePersonAttendance(att.id, { status: type.default_status, notes: '' });
      att.status = type.default_status;
      att.notes = '';
    }

    // Phase 2: Apply new shift if present.
    if (!shift) { return; }
    for (const att of attData) {
      if (dayjs(att.attendance.date).isBefore(dayjs(), 'day')) { continue; }
      const type = this.attendanceTypes().find((t: AttendanceType) => t.id === att.attendance.type_id);
      if (!type) { continue; }
      let result: { status: AttendanceStatus; note: string };
      try {
        result = Utils.getStatusByShift(
          shift,
          att.attendance?.date,
          att.attendance?.start_time ?? type.start_time,
          att.attendance?.end_time ?? type.end_time,
          type.default_status,
          person.shift_start,
          person.shift_name,
        );
      } catch {
        continue; // shift_name not found in new plan — skip rather than abort the loop
      }
      if (result.status === AttendanceStatus.Excused && att.status === type.default_status) {
        await this.updatePersonAttendance(att.id, { status: result.status, notes: result.note });
      }
    }
  }

  /**
   * Recompute shift-based statuses for every person in a single attendance.
   * Counterpart to updateShiftAssignmentsForPerson: that method fixes all of
   * one person's attendances after their shift changes; this one fixes all
   * persons in one attendance after the attendance's time window changes.
   *
   * Guarded the same way as updateShiftAssignmentsForPerson so a manually-set
   * status is never overwritten:
   *  - set -> Excused only when the row still carries the type default,
   *  - reset -> default only when the row is still a shift-caused Excused that
   *    no longer conflicts (or the person lost their shift entirely).
   *
   * Skips past events and all-day types (shift overlap is time-based).
   */
  async updateShiftAssignmentsForAttendance(attendanceId: number): Promise<void> {
    const att = await this.getAttendanceById(attendanceId);
    if (dayjs(att.date).isBefore(dayjs(), 'day')) {
      return;
    }

    const type = this.attendanceTypes().find((t: AttendanceType) => t.id === att.type_id);
    if (!type || type.all_day) {
      return;
    }

    // person_attendances (att.persons) don't carry shift fields — those live on
    // the player row. Fetch players once and index by id.
    const players = await this.getPlayers(true);
    const byId = new Map(players.map((p: Person) => [p.id, p]));

    for (const pa of att.persons ?? []) {
      const person = byId.get(pa.person_id);
      const shift = person?.shift_id
        ? this.shifts().find((s: ShiftPlan) => s.id === person.shift_id)
        : undefined;

      if (shift) {
        const result = Utils.getStatusByShift(
          shift,
          att.date,
          att.start_time ?? type.start_time,
          att.end_time ?? type.end_time,
          type.default_status,
          person.shift_start,
          person.shift_name,
        );

        if (result.status === AttendanceStatus.Excused && pa.status === type.default_status) {
          await this.updatePersonAttendance(pa.id, {
            status: result.status,
            notes: result.note,
          });
        } else if (
          result.status !== AttendanceStatus.Excused &&
          Utils.isWorkExcused(pa.notes) &&
          pa.status === AttendanceStatus.Excused
        ) {
          // Previously shift-excused, but the new time no longer overlaps.
          await this.updatePersonAttendance(pa.id, {
            status: type.default_status,
            notes: '',
          });
        }
      } else if (Utils.isWorkExcused(pa.notes) && pa.status === AttendanceStatus.Excused) {
        // Person no longer has a shift but the row is still shift-excused.
        await this.updatePersonAttendance(pa.id, {
          status: type.default_status,
          notes: '',
        });
      }
    }
  }

  async updatePlayerHistory(id: number, history: PlayerHistoryEntry[]) {
    this.checkDemoRestriction();
    return this.playerSvc.updatePlayerHistory(id, history);
  }

  async setGlobalPersonId(playerIds: number[], globalPersonId: string): Promise<void> {
    this.checkDemoRestriction();
    await this.playerSvc.setGlobalPersonId(playerIds, globalPersonId);
    const organisationId = this.organisation()?.id;
    if (organisationId) {
      const defaultValues = Object.fromEntries(
        (this.organisation()?.additional_fields ?? [])
          .map(field => [field.id, field.defaultValue])
      );
      await this.updateSharedPersonFieldValues({ global_person_id: globalPersonId }, defaultValues);
    }
  }

  async removePlayer(player: Person): Promise<void> {
    this.checkDemoRestriction();
    await this.playerSvc.removePlayer(player);
    if (player.appId) {
      await this.removeEmailFromAuth(player.appId, player.email, false, player.id);
    }
  }

  /**
   * Removes the account's access (tenantUsers row) from the current tenant.
   * Pass `personId` when unlinking a single person: if the same account is
   * still linked to another active person in this tenant, access is kept.
   */
  async removeUserFromTenant(appId: string, deleteAdmin: boolean = false, personId?: number): Promise<void> {
    if (deleteAdmin) {
      const { error } = await supabase
        .from('tenantUsers')
        .delete()
        .eq('tenantId', this.tenant().id)
        .eq('role', Role.ADMIN)
        .match({ userId: appId });

      if (error) {
        throw new Error(translate('db.removeFromTenantFailed'));
      }
      return;
    }

    const { data } = await supabase
      .from('tenantUsers')
      .select('*')
      .eq('role', Role.ADMIN)
      .eq('userId', appId)
      .eq('tenantId', this.tenant().id)
      .single();

    if (data) {
      return;
    }

    if (personId !== undefined) {
      const { data: otherPersons } = await supabase
        .from('player')
        .select('id')
        .eq('tenantId', this.tenant().id)
        .eq('appId', appId)
        .is('left', null)
        .neq('id', personId)
        .limit(1);

      if (otherPersons?.length) {
        return;
      }
    }

    const { error } = await supabase
      .from('tenantUsers')
      .delete()
      .eq('tenantId', this.tenant().id)
      .match({ userId: appId });

    if (error) {
      throw new Error(translate('db.removeFromTenantFailed'));
    }
  }

  async removeEmailFromAuth(appId: string, email: string, deleteAdmin: boolean = false, personId?: number): Promise<void> {
    await this.removeUserFromTenant(appId, deleteAdmin, personId);

    if (await this.getAppIdByEmail(email, this.tenant().id)) {
      return;
    }
  }

  async archivePlayer(player: Player, left: string, notes: string): Promise<void> {
    this.checkDemoRestriction();
    let clearAppId = false;
    if (player.appId && player.email) {
      await this.removeEmailFromAuth(player.appId, player.email, false, player.id);
      delete player.appId;
      clearAppId = true;
    }

    player.history.push({
      date: new Date().toISOString(),
      text: notes || 'Kein Grund angegeben',
      type: PlayerHistoryType.ARCHIVED,
    });

    await supabase
      .from('player')
      .update({ left, history: player.history as any, ...(clearAppId ? { appId: null } : {}) })
      .match({ id: player.id });

    await this.removePlayerFromUpcomingAttendances(player.id, left);
  }

  /** The groups a visitor can choose on the registration form of a link. */
  async getRegisterGroups(registerId: string | null | undefined, tenantId: number): Promise<Group[]> {
    return this.groupSvc.getRegisterGroups(registerId, tenantId);
  }

  async getGroups(tenantId?: number): Promise<Group[]> {
    return this.groupSvc.getGroups(tenantId ?? this.tenant().id);
  }

  getMainGroup(): Group | undefined {
    return this.groups().find((inst: Group) => inst.maingroup);
  }

  async addGroup(name: string, maingroup: boolean = false, tenantId?: number, category?: number | null): Promise<Group[]> {
    this.checkDemoRestriction();
    const data = await this.groupSvc.addGroup(name, tenantId || this.tenant().id, maingroup, category);
    if (this.tenant() && this.tenant().id) {
      this.groups.set(await this.getGroups());
    }
    return data;
  }

  async updateGroup(att: Partial<Group>, id: number): Promise<Group[]> {
    this.checkDemoRestriction();
    const data = await this.groupSvc.updateGroup(att, id);
    this.groups.set(await this.getGroups());
    return data;
  }

  async removeGroup(id: number): Promise<Group[]> {
    this.checkDemoRestriction();
    const data = await this.groupSvc.removeGroup(id, this.tenant().id);
    this.groups.set(await this.getGroups());
    return data;
  }

  async getPeopleInGroup(groupId: number): Promise<GroupMemberRef[]> {
    return this.groupSvc.getPeopleInGroup(groupId, this.tenant().id);
  }

  async movePeopleToGroup(personIds: number[], fromGroupId: number, toGroupId: number): Promise<void> {
    this.checkDemoRestriction();
    await this.groupSvc.movePeopleToGroup(personIds, fromGroupId, toGroupId, this.tenant().id);
  }

  async addAttendance(attendance: Attendance): Promise<number> {
    this.checkDemoRestriction();
    return this.attendanceSvc.addAttendance(attendance, this.tenant().id);
  }

  async addPersonAttendances(personAttendances: PersonAttendance[]): Promise<void> {
    return this.attendanceSvc.addPersonAttendances(personAttendances);
  }

  async deletePersonAttendances(ids: number[], personId: number): Promise<void> {
    return this.attendanceSvc.deletePersonAttendances(ids, personId);
  }

  async getAttendance(all: boolean = false, withPersonAttendance: boolean = false): Promise<Attendance[]> {
    let res: any[];
    if (withPersonAttendance) {
      const { data } = await supabase
        .from('attendance')
        .select(`*, persons:person_attendances(
          *, person:person_id(
            firstName, lastName, img, instrument(id, name), joined, sort_order
          )
        )`)
        .eq('tenantId', this.tenant().id)
        .gt('date', all ? dayjs('2020-01-01').toISOString() : this.getCurrentAttDate())
        .order('date', {
          ascending: false,
        });

      res = (data ?? []).map((att) => ({
        ...att,
        persons: (att.persons ?? []).filter((pa: any) => pa?.person).map((pa) => ({
            ...pa,
            firstName: (pa as any).person.firstName,
            lastName: (pa as any).person.lastName,
            img: (pa as any).person.img,
            instrument: (pa as any).person.instrument?.id ?? null,
            groupName: (pa as any).person.instrument?.name ?? '',
            joined: (pa as any).person.joined,
          }))
      }) as any
      );
    } else {
      const { data } = await supabase
        .from('attendance')
        .select('*')
        .eq('tenantId', this.tenant().id)
        .gt('date', all ? dayjs('2020-01-01').toISOString() : this.getCurrentAttDate())
        .order('date', {
          ascending: false,
        });

      res = data;
    }

    return filterArchivedForRole(res ?? [], this.tenantUser()?.role).map((att: any): Attendance => {
      if (att.plan) {
        att.plan.time = dayjs(att.plan.time).isValid() ? dayjs(att.plan.time).format('HH:mm') : att.plan.time;
      }
      return att;
    });
  }

  /** `includeRunning` also returns mehrtägige Termine that started earlier and are still running. */
  async getUpcomingAttendances(tenantId?: number, includeRunning = false): Promise<Attendance[]> {
    const from = includeRunning ? dayjs().startOf('day').subtract(31, 'day') : dayjs().startOf('day');
    const { data } = await supabase
      .from('attendance')
      .select('*')
      .eq('tenantId', tenantId ?? this.tenant().id)
      .gt('date', from.toISOString())
      .order('date', {
        ascending: true,
      });

    if (includeRunning) {
      return ((data as any) ?? []).filter((att: Attendance) => !attendanceHasEnded(att));
    }
    return data as any;
  }

  async getAttendancesByDate(date, tenantId?: number): Promise<Attendance[]> {
    const { data } = await supabase
      .from('attendance')
      .select('*')
      .eq('tenantId', tenantId || this.tenant().id)
      .gt('date', dayjs(date).startOf('day').toISOString())
      .order('date', {
        ascending: false,
      });

    return data as any;
  }

  async getAttendanceById(id: number): Promise<Attendance> {
    return this.attendanceSvc.getAttendanceById(id);
  }

  async getAttendanceByIdRobust(
    id: number,
    opts: { context?: 'modal_open' | 'visibility_resume' } = {}
  ): Promise<Attendance> {
    return this.attendanceSvc.getAttendanceByIdRobust(id, opts);
  }

  async updateAttendance(att: Partial<Attendance>, id: number): Promise<Attendance> {
    this.checkDemoRestriction();
    return this.attendanceSvc.updateAttendance(att, id);
  }

  async removeAttendance(id: number): Promise<void> {
    this.checkDemoRestriction();
    return this.attendanceSvc.removeAttendance(id);
  }

  async getPersonAttendances(id: number, all: boolean = false): Promise<PersonAttendance[]> {
    const { data } = await supabase
      .from('person_attendances')
      .select('*, attendance:attendance_id(id, date, type, typeInfo, songs, type_id, start_time, end_time, deadline, duration_days, plan, extra_plans, share_plan, description, attachment_url, attachment_name, files_folder, place, archived, attType:type_id(id, highlight, include_in_average, name, color, registration_fields, duty_mode))')
      .eq('person_id', id)
      .gt('attendance.date', all ? dayjs('2020-01-01').toISOString() : this.getCurrentAttDate()) as any;

    // Archivierte Termine fallen für Mitglieder ganz raus, also auch aus ihrem Durchschnitt.
    const showArchived = canSeeArchivedAttendances(this.tenantUser()?.role);
    return (data ?? []).filter((a: any) => Boolean(a.attendance) && (showArchived || !a.attendance.archived)).map((att: any): PersonAttendance => {
      const attText = Utils.getAttText(att);
      const attType = att.attendance.attType ?? this.attendanceTypes().find((type: AttendanceType) => type.id === att.attendance.type_id);
      let title = '';

      if (attType) {
        title = Utils.getTypeTitle(attType, att.attendance.typeInfo);
      }

      return {
        id: att.id,
        status: att.status,
        date: att.attendance.date,
        attended: att.status === AttendanceStatus.Present || att.status === AttendanceStatus.Late || att.status === AttendanceStatus.LateExcused || (this.tenant()?.shift_excused_as_present && att.status === AttendanceStatus.Excused && Utils.isWorkExcused(att.notes)),
        title,
        text: attText,
        notes: att.notes,
        songs: att.attendance.songs,
        attId: att.attendance.id,
        typeId: att.attendance.type_id,
        attendance: att.attendance,
        highlight: attType ? attType.highlight : att.attendance.type === 'vortrag',
        // Duties only count for persons who were assigned.
        include_in_average: (attType?.include_in_average ?? false) && !(attType?.duty_mode && !att.duty_state),
        duty_state: att.duty_state ?? null,
      } as any;
    });
  }

  async getAllUpcomingAttendancesForSignout(playerId: number): Promise<PersonAttendance[]> {
    const { data: allAtts } = await supabase
      .from('attendance')
      .select('id, date, type, typeInfo, songs, type_id, start_time, end_time, deadline, duration_days, plan, extra_plans, share_plan, description, attachment_url, attachment_name, files_folder, place, attType:type_id(id, highlight, include_in_average, name, color, registration_fields, duty_mode)')
      .eq('tenantId', this.tenant().id)
      // Look back a bit so mehrtägige Termine that started earlier and are still running stay included.
      .gt('date', dayjs().startOf('day').subtract(31, 'day').toISOString())
      .order('date', { ascending: true }) as any;

    const runningAtts = (allAtts ?? []).filter((att: any) => !attendanceHasEnded(att));
    if (!runningAtts.length) { return []; }

    const { data: playerPAs } = await supabase
      .from('person_attendances')
      .select('id, attendance_id, status, notes, registration_answers, duty_state')
      .eq('person_id', playerId)
      .in('attendance_id', runningAtts.map((a: any) => a.id)) as any;

    const paMap = new Map<number, any>((playerPAs ?? []).map((pa: any) => [pa.attendance_id, pa]));

    return runningAtts.map((att: any): PersonAttendance => {
      const attType = att.attType ?? this.attendanceTypes().find((t: AttendanceType) => t.id === att.type_id);
      const title = attType ? Utils.getTypeTitle(attType, att.typeInfo) : '';
      const playerPa = paMap.get(att.id);

      return {
        id: playerPa?.id ?? null,
        attendance_id: att.id,
        person_id: playerId,
        status: playerPa?.status ?? AttendanceStatus.Neutral,
        date: att.date,
        attended: playerPa?.status === AttendanceStatus.Present || playerPa?.status === AttendanceStatus.Late,
        title,
        text: playerPa ? Utils.getAttText({ ...playerPa, attendance: att }) : '',
        notes: playerPa?.notes ?? '',
        songs: att.songs,
        attId: att.id,
        typeId: att.type_id,
        attendance: att,
        highlight: attType?.highlight ?? att.type === 'vortrag',
        include_in_average: attType?.include_in_average ?? false,
        isMember: !!playerPa,
        duty_state: playerPa?.duty_state ?? null,
      } as any;
    });
  }

  async getParentAttendances(player: Person[], attendances: Attendance[]): Promise<any[]> {
    return this.attendanceSvc.getParentAttendances(
      player.map(p => p.id),
      attendances.map(a => a.id)
    );
  }

  async updatePersonAttendance(id: string, att: Partial<PersonAttendance>): Promise<void> {
    return this.attendanceSvc.updatePersonAttendance(id, att, this.user?.id);
  }

  async deletePersonAttendanceById(id: string): Promise<void> {
    return this.attendanceSvc.deletePersonAttendanceById(id);
  }

  async getHistory(tenantId?: number): Promise<History[]> {
    return this.historySvc.getHistory(tenantId ?? this.tenant().id);
  }

  /** Song history entries carry their own date; keep it in sync when a Termin moves. */
  async updateHistoryDatesForAttendance(attendance_id: number, date: string): Promise<void> {
    this.checkDemoRestriction();
    const { error } = await supabase
      .from('history')
      .update({ date })
      .eq('tenantId', this.tenant().id)
      .eq('attendance_id', attendance_id);
    if (error) {
      throw new Error(translate('db.updateSongHistoryFailed'));
    }
  }

  async getHistoryByAttendanceId(attendance_id: number): Promise<History[]> {
    return this.historySvc.getHistoryByAttendanceId(attendance_id, this.tenant().id);
  }

  async getHistoryForAttendances(attendanceIds: number[]): Promise<{ songId: number; attendance_id: number; conductorName: string }[]> {
    return this.historySvc.getHistoryForAttendances(attendanceIds, this.tenant().id);
  }

  async updateHistoryEntry(id: number, history: Partial<History>): Promise<History[]> {
    this.checkDemoRestriction();
    return this.historySvc.updateHistoryEntry(id, history);
  }

  async addHistoryEntry(history: History[]): Promise<History[]> {
    this.checkDemoRestriction();
    return this.historySvc.addHistoryEntry(history, this.tenant().id);
  }

  async removeHistoryEntry(id: number): Promise<History[]> {
    this.checkDemoRestriction();
    return this.historySvc.removeHistoryEntry(id);
  }

  async addSongsToHistory(historyEntries: History[]) {
    return this.historySvc.addSongsToHistory(historyEntries);
  }

  async getHistoryBySongId(songId: number, tenantId?: number): Promise<History[]> {
    return this.historySvc.getHistoryBySongId(songId, tenantId ?? this.tenant().id);
  }

  async getTeachers(): Promise<Teacher[]> {
    return this.teacherSvc.getTeachers(this.tenant().id);
  }

  async addTeacher(teacher: Teacher): Promise<Teacher[]> {
    this.checkDemoRestriction();
    return this.teacherSvc.addTeacher(teacher, this.tenant().id);
  }

  async updateTeacher(teacher: Partial<Teacher>, id: number): Promise<Teacher[]> {
    this.checkDemoRestriction();
    return this.teacherSvc.updateTeacher(teacher, id);
  }

  effectiveSongTenantId(): number {
    return this.tenant()?.song_source_tenant_id ?? this.tenant().id;
  }

  async getSongs(tenantId?: number): Promise<Song[]> {
    return this.songSvc.getSongs(tenantId ?? this.effectiveSongTenantId());
  }

  async getSong(id: number, tenantId?: number): Promise<Song> {
    return this.songSvc.getSong(id, tenantId ?? this.effectiveSongTenantId());
  }

  async addSong(song: Song): Promise<Song> {
    this.checkDemoRestriction();
    return this.songSvc.addSong(song, this.effectiveSongTenantId());
  }

  async removeSong(song: Song): Promise<void> {
    this.checkDemoRestriction();
    return this.songSvc.removeSong(song, this.effectiveSongTenantId());
  }

  async editSong(id: number, song: Song): Promise<Song[]> {
    this.checkDemoRestriction();
    return this.songSvc.editSong(id, song);
  }

  async getSongCategories(): Promise<SongCategory[]> {
    const data = await this.songCategorySvc.getSongCategories(this.effectiveSongTenantId());
    this.songCategories.set(data);
    return data;
  }

  async addSongCategory(category: Partial<SongCategory>) {
    this.checkDemoRestriction();
    await this.songCategorySvc.addSongCategory(category, this.effectiveSongTenantId());
    await this.getSongCategories();
  }

  async updateSongCategory(category: Partial<SongCategory>, id: string): Promise<SongCategory[]> {
    this.checkDemoRestriction();
    const data = await this.songCategorySvc.updateSongCategory(category, id);
    await this.getSongCategories();
    return data;
  }

  async removeSongCategory(id: string): Promise<void> {
    this.checkDemoRestriction();
    await this.songCategorySvc.removeSongCategory(id);
    await this.getSongCategories();
  }

  // ── Agenda Items ──

  async getAgendaItems(): Promise<AgendaItem[]> {
    return this.agendaItemSvc.getAgendaItems(this.tenant().id);
  }

  async getAgendaItem(id: string): Promise<AgendaItem> {
    return this.agendaItemSvc.getAgendaItem(id);
  }

  async getAgendaItemsByIds(ids: string[]): Promise<AgendaItem[]> {
    return this.agendaItemSvc.getAgendaItemsByIds(ids);
  }

  async addAgendaItem(item: Omit<AgendaItem, 'id'>): Promise<AgendaItem> {
    this.checkDemoRestriction();
    return this.agendaItemSvc.addAgendaItem({ ...item, tenant_id: this.tenant().id });
  }

  /** A member suggests a topic for the leadership. */
  async proposeAgendaItem(title: string, description?: string): Promise<void> {
    this.checkDemoRestriction();
    const person = await this.loadTeamPerson();
    if (!person) throw new Error(translate('db.noPersonFound'));
    return this.agendaItemSvc.proposeAgendaItem({
      tenant_id: this.tenant().id,
      title,
      description,
      proposed_by: person.id,
    });
  }

  async updateAgendaItem(id: string, updates: Partial<AgendaItem>): Promise<AgendaItem> {
    this.checkDemoRestriction();
    return this.agendaItemSvc.updateAgendaItem(id, updates);
  }

  async deleteAgendaItem(id: string): Promise<void> {
    this.checkDemoRestriction();
    return this.agendaItemSvc.deleteAgendaItem(id);
  }

  async getAgendaItemHistory(agendaItemId: string): Promise<AgendaItemHistoryEntry[]> {
    return this.agendaItemSvc.getHistory(agendaItemId);
  }

  // ── Protocols ─────────────────────────────────────────────

  async getProtocolForAttendance(attendanceId: number): Promise<Protocol | null> {
    return this.protocolSvc.getProtocolForAttendance(attendanceId);
  }

  /** Leadership: all protocols. Members: published protocols of their circle (RLS). */
  async getProtocols(): Promise<Protocol[]> {
    return this.protocolSvc.getProtocols(this.tenant().id);
  }

  async saveProtocolSection(attendanceId: number, fieldId: string, changes: { doc?: Record<string, unknown>; outcome?: ProtocolOutcome | null }): Promise<Protocol> {
    this.checkDemoRestriction();
    return this.protocolSvc.saveSection(attendanceId, fieldId, changes);
  }

  async publishProtocol(attendanceId: number): Promise<Protocol> {
    this.checkDemoRestriction();
    return this.protocolSvc.publish(attendanceId);
  }

  async deleteProtocol(id: string): Promise<void> {
    this.checkDemoRestriction();
    return this.protocolSvc.deleteProtocol(id);
  }

  // ── Teamorganisation: current person ───────────────────────

  /** Loads (and caches per tenant) the signed-in person, needed for "my tasks" and the circle check. */
  async loadTeamPerson(force = false): Promise<Player | null> {
    const tenantId = this.tenant()?.id;
    if (!tenantId || !this.user) return null;
    if (!force && this.teamPersonTenantId === tenantId) return this.teamPerson();
    let person: Player | null = null;
    try {
      person = await this.getPlayerByAppId(false);
    } catch {
      person = null;
    }
    this.teamPersonTenantId = tenantId;
    this.teamPerson.set(person ?? null);
    return person ?? null;
  }

  async getMyTasks(): Promise<Task[]> {
    const person = await this.loadTeamPerson();
    if (!person) return [];
    return this.taskSvc.getTasksForPerson(this.tenant().id, [person.id]);
  }

  /** Sends a team notification (assignment, published protocol, decided suggestion). Never throws. */
  async notifyTeam(body: Record<string, unknown>): Promise<void> {
    try {
      const { error } = await supabase.functions.invoke('team-notify', { body: { ...body, tenantId: this.tenant().id } });
      if (error) console.error('team-notify error', error);
    } catch (e) {
      console.error('team-notify error', e);
    }
  }

  // ── Tasks ─────────────────────────────────────────────────

  async getTasks(): Promise<Task[]> {
    return this.taskSvc.getTasks(this.tenant().id);
  }

  async getTask(id: string): Promise<Task> {
    return this.taskSvc.getTask(id);
  }

  async getTasksForProtocol(protocolId: string): Promise<Task[]> {
    return this.taskSvc.getTasksForProtocol(protocolId);
  }

  async getTasksForAgendaItem(agendaItemId: string): Promise<Task[]> {
    return this.taskSvc.getTasksForAgendaItem(agendaItemId);
  }

  async getTasksForAttendance(attendanceId: number): Promise<Task[]> {
    return this.taskSvc.getTasksForAttendance(attendanceId);
  }

  async addTask(task: Omit<Task, 'id'>): Promise<Task> {
    this.checkDemoRestriction();
    return this.taskSvc.addTask({ ...task, tenant_id: this.tenant().id });
  }

  async updateTask(id: string, updates: Partial<Task>): Promise<Task> {
    this.checkDemoRestriction();
    return this.taskSvc.updateTask(id, updates);
  }

  async deleteTask(id: string): Promise<void> {
    this.checkDemoRestriction();
    return this.taskSvc.deleteTask(id);
  }

  async signout(attIds: string[], reason: string, isLateExcused: boolean, isParents: boolean = false, isSelf: boolean = false): Promise<void> {
    return this.signInOutSvc.signout(attIds, reason, isLateExcused, isParents, isSelf);
  }

  async signin(attId: string, status: string, notes: string = ''): Promise<void> {
    return this.signInOutSvc.signin(attId, status, notes, this.user?.id);
  }

  async updateAttendanceNote(attId: string, notes: string): Promise<void> {
    return this.signInOutSvc.updateAttendanceNote(attId, notes, this.user?.id);
  }

  async sendPlanPerTelegram(blob: Blob, name: string, asImage: boolean = false): Promise<void> {
    return this.telegramSvc.sendPlanPerTelegram(blob, name, this.tenantUser().telegram_chat_id, asImage);
  }

  async sendSongPerTelegram(url: string): Promise<void> {
    return this.telegramSvc.sendSongPerTelegram(url, this.tenantUser().telegram_chat_id);
  }

  async notifyPerTelegram(attId: string, type: string = 'signin', reason?: string, isParents: boolean = false, notes: string = ''): Promise<void> {
    return this.telegramSvc.notifyPerTelegram(attId, type, reason, isParents, notes);
  }

  async removeImage(id: number, imgPath: string, newUser: boolean = false, appId: string = '') {
    this.checkDemoRestriction();
    return this.imageSvc.removeImage(id, imgPath, newUser, appId, this.user?.id);
  }

  async updateImage(id: number, image: File | Blob, appId: string, registerLink?: string) {
    this.checkDemoRestriction();
    return this.imageSvc.updateImage(id, image, appId, this.user?.id, registerLink);
  }

  async updateAttImage(id: number, image: File) {
    this.checkDemoRestriction();
    return this.imageSvc.updateAttendanceImage(id, image);
  }

  async getCurrentSongs(tenantId?: number): Promise<{ date: string; history: History[] }[]> {
    const { data, error } = await supabase
      .from('history')
      .select(`
        id,
        person_id (
          firstName, lastName
        ),
        date,
        otherConductor,
        song:songId (*),
        attendance_id (
          id,
          date,
          type_id,
          typeInfo
        )
      `)
      .eq('tenantId', tenantId ?? this.tenant().id)
      .gt('date', dayjs().startOf('day').toISOString());

    if (error) {
      throw new Error(error.message);
    }

    // Load attendance types for this tenant
    const attendanceTypes = tenantId ? await this.getAttendanceTypes(tenantId) : this.attendanceTypes();

    const groupedData: { [key: string]: History[] } = {};

    data.forEach((his: any) => {
      const dateStr = his.attendance_id ? dayjs(his.attendance_id.date).format('DD.MM.YYYY') : dayjs(his.date).format('DD.MM.YYYY');

      // Build a unique key with date and attendance type info
      let groupKey = dateStr;
      if (his.attendance_id) {
        const attType = attendanceTypes.find(type => type.id === his.attendance_id.type_id);
        const typeInfo = his.attendance_id.typeInfo || (attType && !attType.hide_name ? attType.name : '');
        if (typeInfo) {
          groupKey = `${dateStr} | ${typeInfo}`;
        }
      }

      if (!groupedData[groupKey]) {
        groupedData[groupKey] = [];
      }
      groupedData[groupKey].push({
        ...his,
        conductorName: his.person_id ? `${his.person_id.firstName} ${his.person_id.lastName}` : his.otherConductor || '',
      });
    });

    // Sort by date descending, then by attendance_id descending for same date
    const sortedKeys = Object.keys(groupedData).sort((a, b) => {
      const dateA = a.split(' | ')[0];
      const dateB = b.split(' | ')[0];
      const dateDiff = dayjs(dateB, 'DD.MM.YYYY').diff(dayjs(dateA, 'DD.MM.YYYY'));
      if (dateDiff !== 0) {return dateDiff;}

      // Same date: sort by attendance_id descending (newest first)
      const aIds = groupedData[a].map(h => (h.attendance_id as any)?.id ?? 0);
      const bIds = groupedData[b].map(h => (h.attendance_id as any)?.id ?? 0);
      const maxAId = Math.max(...aIds);
      const maxBId = Math.max(...bIds);
      return maxBId - maxAId;
    }).reverse();

    return sortedKeys.map(date => ({
      date,
      // Sort history entries by attendance_id (descending) to match attendance list order
      // Events at the same date are ordered by their attendance_id
      history: groupedData[date].sort((a, b) => {
        const aId = (a.attendance_id as any)?.id ?? 0;
        const bId = (b.attendance_id as any)?.id ?? 0;
        return bId - aId;
      }),
    }));
  }


  async getUpcomingHistory(): Promise<History[]> {
    const { data, error } = await (supabase as any)
      .from('history')
      .select(`
        id,
        person_id (
          firstName, lastName
        ),
        date,
        otherConductor,
        songId,
        attendance_id (
          date
        )
      `)
      .eq('tenantId', this.tenant().id);

    if (error) {
      throw new Error(error.message);
    }

    return data.map((his: any) => ({
        ...his,
        conductorName: his.person_id ? `${his.person_id.firstName} ${his.person_id.lastName}` : his.otherConductor || '',
      })).filter((h: any) => {
      const date = h.attendance_id ? dayjs(h.attendance_id.date) : dayjs(h.date);
      return date.isAfter(dayjs().startOf('day'));
    });
  }

  async getNotifcationConfig(userId: string) {
    return this.notificationSvc.getNotificationConfig(userId);
  }

  async updateNotificationConfig(config: NotificationConfig) {
    return this.notificationSvc.updateNotificationConfig(config);
  }

  getUserNotifications() {
    return this.userNotificationSvc.getNotifications(this.user.id, this.tenant().id);
  }

  getAllUserNotifications() {
    return this.userNotificationSvc.getAllNotifications(this.user.id);
  }

  getUnreadNotificationCount() {
    return this.userNotificationSvc.getUnreadCount(this.user.id, this.tenant().id);
  }

  markNotificationRead(id: string) {
    return this.userNotificationSvc.markRead(id);
  }

  markNotificationUnread(id: string) {
    return this.userNotificationSvc.markUnread(id);
  }

  deleteNotification(id: string) {
    return this.userNotificationSvc.deleteOne(id);
  }

  markMatchingNotificationsRead(type: string, attendanceId?: string | number | null, tenantId?: number) {
    return this.userNotificationSvc.markMatchingRead(this.user.id, tenantId ?? this.tenant().id, type, attendanceId);
  }

  markNotificationsReadByAttendance(attendanceId: string | number, tenantId?: number) {
    return this.userNotificationSvc.markReadByAttendance(this.user.id, tenantId ?? this.tenant().id, attendanceId);
  }

  markAllNotificationsRead() {
    return this.userNotificationSvc.markAllRead(this.user.id, this.tenant().id);
  }

  markAllNotificationsReadAllTenants() {
    return this.userNotificationSvc.markAllReadAllTenants(this.user.id);
  }

  deleteAllNotifications() {
    return this.userNotificationSvc.deleteAll(this.user.id, this.tenant().id);
  }

  deleteAllNotificationsAllTenants() {
    return this.userNotificationSvc.deleteAllAllTenants(this.user.id);
  }

  async deleteInstance(tenantId: number): Promise<void> {
    this.checkDemoRestriction();
    const { error } = await supabase
      .from('tenants')
      .delete()
      .match({ id: tenantId });

    if (error) {
      Utils.showToast(translate('db.deleteInstanceFailed'), 'danger');
      throw new Error(error.message);
    }

    await this.setTenant();

    if (this.tenantUser()) {
      this.router.navigateByUrl(Utils.getUrl(this.tenantUser().role));
    } else {
      this.router.navigateByUrl('/register');
    }

    Utils.showToast(translate('db.instanceDeleted'));
  }

  async setFavoriteTenant(tenantId: number, favorite: boolean): Promise<void> {
    const { error } = await supabase
      .from('tenantUsers')
      .update({ favorite })
      .eq('userId', this.user.id)
      .eq('tenantId', tenantId);

    this.tenantUsers.set((await this.getTenantsByUserId()));
    this.tenants.set(await this.getTenants());

    if (error) {
      Utils.showToast(translate('db.favoriteFailed'), 'danger');
      throw new Error(error.message);
    }
  }

  async createInstance(tenant: Tenant, mainGroupName: string): Promise<void> {
    this.checkDemoRestriction();
    const { data, error } = await supabase
      .from('tenants')
      .insert(tenant as any)
      .select<string, Tenant>(TENANT_COLUMNS)
      .single();

    if (error) {
      Utils.showToast(translate('db.createInstanceFailed'), 'danger');
      throw new Error(error.message);
    }

    const usersToAdd = [{
      userId: '665fe2b4-d53f-4f17-a66b-46c0949af99a',
      role: Role.ADMIN,
      tenantId: data.id,
      email: SUPER_DEVELOPER_EMAIL
    }];

    if (!this.isSuperDeveloper()) {
      usersToAdd.push({
        userId: this.user.id,
        role: Role.ADMIN,
        tenantId: data.id,
        email: this.user.email,
      });
    }

    const { error: userError } = await supabase
      .from('tenantUsers')
      .insert(usersToAdd);

    if (userError) {
      Utils.showToast(translate('db.createUserFailed'), 'danger');
      throw new Error(userError.message);
    }

    await this.addGroup(mainGroupName, true, data.id);

    await this.addDefaultAttendanceTypes(data.id, tenant.type);

    Utils.showToast(translate('db.instanceCreated'));

    await this.setTenant(data.id);
    this.router.navigateByUrl(Utils.getUrl(Role.ADMIN));
  }

  async addDefaultAttendanceTypes(tenantId: number, type: string): Promise<void> {
    const defaultTypes = Utils.getDefaultAttendanceTypes(tenantId, type);

    const { error } = await supabase
      .from('attendance_types')
      .insert(defaultTypes as any[]);

    if (error) {
      Utils.showToast(translate('db.addDefaultTypesFailed'), 'danger');
      throw error;
    }
  }

  async getPossiblePersonsByName(firstName: string, lastName: string, onlyWithAccount: boolean = false): Promise<RankedMatch<Player>[]> {
    const linkedTenants = await this.getLinkedTenants();
    return this.crossTenantSvc.getPossiblePersonsByName(firstName, lastName, linkedTenants, onlyWithAccount);
  }

  async getPossiblePersonsByEmail(email: string): Promise<Player[]> {
    const linkedTenants = await this.getLinkedTenants();
    return this.crossTenantSvc.getPossiblePersonsByEmail(email, linkedTenants);
  }

  async getPossibleDuplicatesInTenant(firstName: string, lastName: string, excludeId: number): Promise<RankedMatch<Player>[]> {
    return this.playerSvc.getPossibleDuplicatesInTenant(this.tenant().id, firstName, lastName, excludeId);
  }

  /**
   * Merges a pending self-registered applicant into an already-existing,
   * account-less player: reassigns attendance/absence history onto the
   * existing player (existing wins on conflicts), adopts the applicant's
   * account, then removes the now-redundant pending row.
   */
  async mergePendingPlayerIntoExisting(pending: Player, target: Player): Promise<void> {
    await this.attendanceSvc.reassignPersonAttendances(pending.id, target.id);
    await this.playerSvc.reassignPlayerAbsences(pending.id, target.id);

    const history: PlayerHistoryEntry[] = [
      ...(target.history ?? []),
      {
        date: new Date().toISOString(),
        text: `Zusammengeführt mit Registrierung von ${pending.firstName} ${pending.lastName} (genehmigt von ${this.tenantUser().email})`,
        type: PlayerHistoryType.APPROVED,
      },
    ];

    await this.updatePlayer({
      ...target,
      appId: pending.appId,
      email: target.email ?? pending.email,
      self_register: true,
      history,
      pending: false,
    });
    await this.updateTenantUser({ role: Role.PLAYER }, pending.appId);
    // Notification/backfill are best-effort — the merge itself (data + account) already
    // succeeded above, so a flaky email API or attendance backfill must not block cleanup.
    try {
      await this.informUserAboutApproval(target.email, target.firstName, Role.PLAYER);
    } catch (error) {
      console.warn('mergePendingPlayerIntoExisting: informUserAboutApproval failed (non-blocking)', error);
    }
    try {
      await this.addPlayerToAttendancesByDate(target);
    } catch (error) {
      console.warn('mergePendingPlayerIntoExisting: addPlayerToAttendancesByDate failed (non-blocking)', error);
    }
    await this.playerSvc.removePlayer(pending);
  }

  async getLinkedTenants(): Promise<Tenant[]> {
    const { data: tenantGroupTenants, error: tenantGroupTenantsError } = await supabase
      .from('tenant_group_tenants')
      .select<string, any>(`*, ${tenantEmbed('tenant:tenant_id')}`);

    if (tenantGroupTenantsError) {
      Utils.showToast(translate('db.loadGroupMembersFailed'), 'danger');
      throw tenantGroupTenantsError;
    }

    const groups = tenantGroupTenants.filter((tgt) => tgt.tenant_id === this.tenant().id);
    return tenantGroupTenants.filter((tgt) =>
      groups.some((g) => g.tenant_group === tgt.tenant_group) && tgt.tenant_id !== this.tenant().id
    ).map((tgt) => tgt.tenant) as unknown as Tenant[];
  }

  async getUserRolesForTenants(userId: string): Promise<{ tenantId: number; role: Role }[]> {
    return this.crossTenantSvc.getUserRolesForTenants(userId);
  }

  async getTenantsFromUser(userId: string): Promise<Tenant[]> {
    const { data, error } = await supabase
      .from('tenantUsers')
      .select<string, any>(`*, ${tenantEmbed('tenantId')}`)
      .eq('userId', userId);

    if (error) {
      Utils.showToast(translate('db.loadTenantsFailed2'), 'danger');
      throw error;
    }

    const linkedTenants = await this.getLinkedTenants();

    return data
      .map((tu) => ({
          ...(tu as any).tenantId,
          role: tu.role,
        }))
      .filter((t: Tenant) => linkedTenants.find((lt) => lt.id === t.id) && t.role !== Role.VIEWER);
  }

  async getUsersFromTenant(tenantId: number): Promise<TenantUser[]> {
    return this.crossTenantSvc.getUsersFromTenant(tenantId);
  }

  async getPersonIdFromTenant(userId: string, tenantId: number): Promise<{ id: number } | null> {
    return this.crossTenantSvc.getPersonIdFromTenant(userId, tenantId);
  }

  isDemo() {
    return this.user?.email === environment.demoMail;
  }

  /**
   * Checks if demo mode is active and throws an error with toast if so.
   * Call this at the beginning of any method that should be restricted in demo mode.
   */
  private checkDemoRestriction(): void {
    if (this.isDemo()) {
      Utils.showToast(translate('db.demoRestricted'), 'warning');
      throw new Error('Demo mode restriction');
    }
  }

  async getGroupCategories(tenantId?: number) {
    return this.groupCategorySvc.getGroupCategories(tenantId ?? this.tenant().id);
  }

  async addGroupCategory(name: string) {
    this.checkDemoRestriction();
    return this.groupCategorySvc.addGroupCategory(name, this.tenant().id);
  }

  async updateGroupCategory(id: number, name: string) {
    this.checkDemoRestriction();
    return this.groupCategorySvc.updateGroupCategory(id, name);
  }

  async updateGroupCategorySortOrder(id: number, sortOrder: number) {
    this.checkDemoRestriction();
    return this.groupCategorySvc.updateGroupCategorySortOrder(id, sortOrder);
  }

  async deleteGroupCategory(id: number) {
    this.checkDemoRestriction();
    return this.groupCategorySvc.deleteGroupCategory(id);
  }

  async getHolidays(region: string) {
    return this.holidaySvc.getHolidays(region);
  }

  async getAdmins(): Promise<Admin[]> {
    return this.adminSvc.getAdmins(this.tenant().id);
  }

  async createAdmin(admin: string) {
    this.checkDemoRestriction();
    return await this.registerUser(admin as string, '' as string, Role.ADMIN);
  }

  async activatePlayer(player: Player): Promise<void> {
    this.checkDemoRestriction();
    if (player.email) {
      await this.createAccount(player);
    }

    player.history.push({
      date: new Date().toISOString(),
      text: 'Person wieder aktiviert',
      type: PlayerHistoryType.RETURNED,
    });

    await supabase
      .from('player')
      .update({ left: null, history: player.history as any })
      .match({ id: player.id });

    await this.addPlayerToUpcomingAttendances(player, player.instrument, player.shift_id);
  }

  async createOrganisation(name: string): Promise<Organisation> {
    this.checkDemoRestriction();
    const data = await this.orgSvc.createOrganisation(name);
    await this.linkTenantToOrganisation(this.tenant().id, data);
    return data;
  }

  async linkTenantToOrganisation(tenantId: number, organisation: Organisation): Promise<void> {
    this.checkDemoRestriction();
    await this.orgSvc.linkTenantToOrganisation(tenantId, organisation);
    this.organisation.set(organisation);
  }

  async unlinkTenantFromOrganisation(orgId: number): Promise<void> {
    this.checkDemoRestriction();
    await this.orgSvc.unlinkTenantFromOrganisation(this.tenant().id, orgId);
  }

  async getOrganisationFromTenant(): Promise<Organisation | null> {
    return this.orgSvc.getOrganisationFromTenant(this.tenant().id);
  }

  async getInstancesOfOrganisations(orgId: number): Promise<Tenant[]> {
    return this.orgSvc.getInstancesOfOrganisation(orgId);
  }

  async getAllPersonsFromOrganisation(tenants: Tenant[]): Promise<Player[]> {
    return this.orgSvc.getAllPersonsFromOrganisation(tenants);
  }

  async getOrganisationsFromUser(): Promise<Organisation[]> {
    return this.orgSvc.getOrganisationsFromUser(this.tenantUser().userId);
  }

  async getTenantsFromOrganisation(): Promise<Tenant[]> {
    return this.orgSvc.getTenantsFromOrganisation(this.tenant().id);
  }

  async handoverPersons(persons: Player[], targetTenant: Tenant, groupMapping: { [key: number]: number } = {}, stayInInstance: boolean, mainGroup: number | null): Promise<Player[]> {
    this.checkDemoRestriction();
    const failedPersons: Player[] = [];

    for (const person of persons) {
      try {
        if (await this.personExistsInTenant(person, targetTenant.id)) {
          failedPersons.push(person);
          continue;
        }
        await this.handoverPerson(person, targetTenant, groupMapping[person.id], stayInInstance, mainGroup);
      } catch (error) {
        failedPersons.push(person);
      }
    }

    return failedPersons;
  }

  /**
   * Import a batch of persons into the current tenant. Each person is inserted
   * via `addPlayer` (which handles the player row + attendance backfill, and —
   * only when `createAccounts` is on and the person has an email — the auth
   * account + tenantUsers link + invitation email). Role is derived from group:
   * a person in the main group becomes RESPONSIBLE, otherwise PLAYER. Failures
   * are collected per-row rather than aborting the whole import.
   */
  async importPlayers(
    players: Player[],
    opts: { createAccounts: boolean; onProgress?: (done: number, total: number) => void },
  ): Promise<{ imported: Player[]; failed: { player: Player; reason: string }[] }> {
    this.checkDemoRestriction();
    const imported: Player[] = [];
    const failed: { player: Player; reason: string }[] = [];
    const mainGroupId = this.getMainGroup()?.id;
    const total = players.length;
    let done = 0;

    for (const player of players) {
      try {
        const role = player.instrument === mainGroupId ? Role.RESPONSIBLE : Role.PLAYER;
        const register = opts.createAccounts && Boolean(player.email);
        await this.addPlayer(player, register, role);
        imported.push(player);
      } catch (error) {
        failed.push({ player, reason: error?.message ?? translate('common.unknownError') });
      } finally {
        done++;
        opts.onProgress?.(done, total);
      }
    }

    return { imported, failed };
  }

  /**
   * Return the set of lowercased, non-empty emails already used by players in
   * the tenant, for duplicate detection during import. Paginated to defeat the
   * PostgREST 1000-row default read cap on large tenants.
   */
  async getExistingEmails(tenantId?: number): Promise<Set<string>> {
    const id = tenantId ?? this.tenant().id;
    const emails = new Set<string>();
    const pageSize = 1000;
    let from = 0;

    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { data, error } = await supabase
        .from('player')
        .select('email')
        .eq('tenantId', id)
        .range(from, from + pageSize - 1);

      if (error) {
        throw new Error(error.message);
      }

      for (const row of data ?? []) {
        const email = (row.email ?? '').trim().toLowerCase();
        if (email) {
          emails.add(email);
        }
      }

      if (!data || data.length < pageSize) {
        break;
      }
      from += pageSize;
    }

    return emails;
  }

  /**
   * Return composite song-number keys (`${prefix ?? ''}${number}`) already in
   * the tenant's songs table, for duplicate detection during import. Paginated
   * to defeat the PostgREST 1000-row default read cap on large tenants.
   */
  async getExistingNumbers(tenantId?: number): Promise<Set<string>> {
    const id = tenantId ?? this.effectiveSongTenantId();
    const keys = new Set<string>();
    const pageSize = 1000;
    let from = 0;

    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { data, error } = await supabase
        .from('songs')
        .select('number, prefix')
        .eq('tenantId', id)
        .range(from, from + pageSize - 1);

      if (error) {
        throw new Error(error.message);
      }

      for (const row of data ?? []) {
        keys.add(`${row.prefix ?? ''}${row.number}`);
      }

      if (!data || data.length < pageSize) {
        break;
      }
      from += pageSize;
    }

    return keys;
  }

  /**
   * Import a batch of songs into the current tenant. Each song is inserted via
   * `addSong`. Failures are collected per-row rather than aborting the whole import.
   */
  async importSongs(
    songs: Partial<Song>[],
    opts: { onProgress?: (done: number, total: number) => void } = {},
  ): Promise<{ imported: Song[]; failed: { song: Partial<Song>; reason: string }[] }> {
    this.checkDemoRestriction();
    const imported: Song[] = [];
    const failed: { song: Partial<Song>; reason: string }[] = [];
    const total = songs.length;
    let done = 0;

    for (const song of songs) {
      try {
        imported.push(await this.addSong(song as Song));
      } catch (error) {
        failed.push({ song, reason: error?.message ?? translate('common.unknownError') });
      } finally {
        done++;
        opts.onProgress?.(done, total);
      }
    }

    return { imported, failed };
  }

  /**
   */
  async personExistsInTenant(person: Player, targetTenantId: number): Promise<boolean> {
    const email = (person.email ?? '').trim();

    if (email) {
      const { data, error } = await supabase
        .from('player')
        .select('id')
        .eq('tenantId', targetTenantId)
        .ilike('email', email)
        .limit(1);
      if (error) { throw error; }
      if ((data?.length ?? 0) > 0) { return true; }
    }

    // Fallback: match by first+last name when no email is set
    const firstName = (person.firstName ?? '').trim();
    const lastName = (person.lastName ?? '').trim();
    if (!firstName && !lastName) { return false; }

    const { data: nameData, error: nameError } = await supabase
      .from('player')
      .select('id')
      .eq('tenantId', targetTenantId)
      .ilike('firstName', firstName)
      .ilike('lastName', lastName)
      .limit(1);
    if (nameError) { throw nameError; }
    return (nameData?.length ?? 0) > 0;
  }

  async handoverPerson(person: Player, targetTenant: Tenant, groupId: number, stayInInstance: boolean = false, mainGroup: number | null): Promise<void> {
    if (await this.personExistsInTenant(person, targetTenant.id)) {
      throw new Error(person.email
        ? translate('db.personExistsWithEmail', { email: person.email })
        : translate('db.personExistsWithName', { name: `${person.firstName} ${person.lastName}` }));
    }

    const newPerson: Player = {
      tenantId: targetTenant.id,
      firstName: person.firstName,
      lastName: person.lastName,
      instrument: groupId,
      img: person.img || DEFAULT_IMAGE,
      joined: dayjs().startOf('day').utc(true).toISOString(),
      email: person.email,
      appId: person.appId,
      hasTeacher: person.hasTeacher,
      teacher: person.teacher,
      playsSince: person.playsSince,
      correctBirthday: person.correctBirthday,
      birthday: person.birthday,
      isLeader: false,
      isCritical: false,
      notes: person.notes,
      history: [],
      pending: false,
      self_register: false,
    };

    if (stayInInstance) {
      newPerson.history.push({
        date: new Date().toISOString(),
        text: `Person wurde von der Instanz "${this.tenant().longName}" übertragen.`,
        type: PlayerHistoryType.COPIED_FROM,
      });
    } else {
      newPerson.history.push({
        date: new Date().toISOString(),
        text: `Person wurde von der Instanz "${this.tenant().longName}" übertragen.`,
        type: PlayerHistoryType.TRANSFERRED_FROM,
      });
    }

    const { userId: newPlayerId } = await this.addPlayer(newPerson, true, groupId === mainGroup ? Role.RESPONSIBLE : Role.PLAYER, targetTenant.id);

    // addPlayer never writes `img` (pickPersonFields leaves it out), so the
    // profile picture has to be carried over separately.
    try {
      await this.imageSvc.copyProfileImage(person.img, newPlayerId);
    } catch (error) {
      console.error('handoverPerson: copying profile image failed', error);
    }

    if (stayInInstance) {
      await this.updatePlayer({
        ...person,
        history: person.history.concat([{
          date: new Date().toISOString(),
          text: `Person wurde zu "${targetTenant.longName}" kopiert.`,
          type: PlayerHistoryType.COPIED_TO,
        }])
      });
    } else {
      await this.updatePlayer({
        ...person,
        history: person.history.concat([{
          date: new Date().toISOString(),
          text: `Person wurde zu "${targetTenant.longName}" übertragen.`,
          type: PlayerHistoryType.TRANSFERRED_TO,
        }]),
        left: new Date().toISOString(),
      });
    }
  }

  private async getAttendanceTypes(tenantId?: number): Promise<AttendanceType[]> {
    return this.attTypeSvc.getAttendanceTypes(tenantId || this.tenant().id);
  }

  /**
   * Re-fetch the attendance type catalog for the current tenant and update the
   * signal. Use when a consumer (e.g. AttendancePage cold-start) reads
   * attendanceTypes() and finds it empty or missing the type it expects —
   * deterministic recovery instead of crashing on undefined.
   */
  async refreshAttendanceTypes(): Promise<AttendanceType[]> {
    const fresh = await this.getAttendanceTypes();
    this.attendanceTypes.set(fresh);
    return fresh;
  }

  async getAttendanceType(id: string): Promise<AttendanceType> {
    return this.attTypeSvc.getAttendanceType(id);
  }

  async updateAttendanceType(id: string, attType: Partial<AttendanceType>): Promise<AttendanceType> {
    this.checkDemoRestriction();
    const data = await this.attTypeSvc.updateAttendanceType(id, attType);
    this.attendanceTypes.set(await this.getAttendanceTypes());
    return data;
  }

  async addAttendanceType(attType: AttendanceType): Promise<AttendanceType> {
    this.checkDemoRestriction();
    const data = await this.attTypeSvc.addAttendanceType(attType);
    this.attendanceTypes.set(await this.getAttendanceTypes());
    return data;
  }

  async deleteAttendanceType(id: string): Promise<void> {
    this.checkDemoRestriction();
    await this.attTypeSvc.deleteAttendanceType(id);
    this.attendanceTypes.set(await this.getAttendanceTypes());
  }

  async getTenantBySongSharingId(sharingId: string): Promise<Tenant | null> {
    return this.tenantSvc.getTenantBySongSharingId(sharingId);
  }

  async getTenantByRegisterId(registerId: string): Promise<Tenant | null> {
    return this.tenantSvc.getTenantByRegisterId(registerId);
  }

  /** The registration link id of the current instance (admins and Verantwortliche only). */
  async getTenantRegisterId(): Promise<string | null> {
    return this.tenantSvc.getRegisterId(this.tenant().id, this.tenantUser()?.role);
  }

  async loadShifts(): Promise<void> {
    const data = await this.shiftSvc.loadShifts(this.tenant().id);
    this.shifts.set(data);
  }

  async isShiftUsed(id: string): Promise<boolean> {
    return this.shiftSvc.isShiftUsed(id);
  }

  async addShift(shift: ShiftPlan): Promise<ShiftPlan> {
    this.checkDemoRestriction();
    const result = await this.shiftSvc.addShift(shift, this.tenant().id);
    await this.loadShifts();
    return this.shifts().find(s => s.name === shift.name);
  }

  async addShiftToTenant(shift: ShiftPlan, tenantId: number): Promise<string> {
    this.checkDemoRestriction();
    return await this.shiftSvc.addShift(shift, tenantId);
  }

  async getPlayersWithShift(tenantId: number, shiftId: string): Promise<{ id: number; appId: string; shift_name: string; shift_start: string }[]> {
    return await this.shiftSvc.getPlayersWithShift(tenantId, shiftId);
  }

  async assignShiftToPlayersInTenant(
    targetTenantId: number,
    newShiftId: string,
    appIds: string[],
    shiftData: { appId: string; shift_name: string; shift_start: string }[]
  ): Promise<{ assignedCount: number; assignedPlayerIds: number[]; playerAppIdMap: { id: number; appId: string }[] }> {
    this.checkDemoRestriction();
    return await this.shiftSvc.assignShiftToPlayersInTenant(targetTenantId, newShiftId, appIds, shiftData);
  }

  async updateShiftAttendancesInTenant(
    targetTenantId: number,
    shift: ShiftPlan,
    assignedPlayerIds: number[],
    shiftData: { appId: string; shift_name: string; shift_start: string }[],
    playerAppIdMap: { id: number; appId: string }[]
  ): Promise<void> {
    return await this.shiftSvc.updateShiftAttendancesInTenant(
      targetTenantId,
      shift,
      assignedPlayerIds,
      shiftData,
      playerAppIdMap
    );
  }

  async updateShift(shift: ShiftPlan): Promise<ShiftPlan> {
    this.checkDemoRestriction();
    await this.shiftSvc.updateShift(shift);
    await this.loadShifts();
    return;
  }

  async deleteShift(id: string): Promise<void> {
    this.checkDemoRestriction();
    const affected = (await this.getPlayers(true)).filter((p: Person) => p.shift_id === id);
    await Promise.all(affected.map((p: Person) => this.updateShiftAssignmentsForPerson({ ...p, shift_id: null })));
    await this.shiftSvc.deleteShift(id);
    await this.loadShifts();
  }

  async getChurches(): Promise<Church[]> {
    return this.churchSvc.getChurches();
  }

  async createChurch(name: string): Promise<string> {
    this.checkDemoRestriction();
    const id = await this.churchSvc.createChurch(name, this.user?.id);
    this.churches.set(await this.getChurches());
    return id;
  }

  async renameChurch(id: string, name: string): Promise<void> {
    this.checkDemoRestriction();
    await this.churchSvc.updateChurch(id, name);
    this.churches.set(await this.getChurches());
  }

  async mergeChurches(targetId: string, duplicateId: string): Promise<number> {
    this.checkDemoRestriction();
    const count = await this.churchSvc.mergeChurches(targetId, duplicateId);
    this.churches.set(await this.getChurches());
    return count;
  }

  async sendQuestion(message: string, phone: string): Promise<void> {
    return this.feedbackSvc.sendQuestion(message, phone, this.tenant().id, this.user?.id);
  }

  async sendFeedback(message: string, rating: number, anonymous: boolean, phone: string): Promise<void> {
    return this.feedbackSvc.sendFeedback(message, rating, anonymous, phone, anonymous ? null : this.tenant().id, anonymous ? null : this.user?.id);
  }

  // Cross-Tenant Attendance Overview - Signal-based cache
  public crossTenantAttendances: WritableSignal<CrossTenantPersonAttendance[]> = signal([]);
  public crossTenantAttendancesLoading: WritableSignal<boolean> = signal(false);
  private crossTenantAttendanceTypes: Map<number, AttendanceType[]> = new Map();
  private tenantColors: Map<number, string> = new Map();

  // Predefined distinct colors for better visual separation
  private readonly distinctColors: string[] = [
    '#E53935', // Red
    '#1E88E5', // Blue
    '#43A047', // Green
    '#FB8C00', // Orange
    '#8E24AA', // Purple
    '#00ACC1', // Cyan
    '#F4511E', // Deep Orange
    '#3949AB', // Indigo
    '#7CB342', // Light Green
    '#C2185B', // Pink
    '#00897B', // Teal
    '#6D4C41', // Brown
    '#5E35B1', // Deep Purple
    '#039BE5', // Light Blue
    '#D81B60', // Pink Dark
    '#FFB300', // Amber
  ];

  /**
   * Generates a deterministic color for a tenant based on its index in the user's tenant list
   */
  private getTenantColor(tenantId: number): string {
    if (this.tenantColors.has(tenantId)) {
      return this.tenantColors.get(tenantId)!;
    }
    // Use tenant index in the list for color assignment to ensure distinct colors
    const tenantIds = this.tenantUsers()?.map(tu => tu.tenantId) || [];
    const index = tenantIds.indexOf(tenantId);
    const colorIndex = index >= 0 ? index % this.distinctColors.length : Math.abs(tenantId) % this.distinctColors.length;
    const color = this.distinctColors[colorIndex];
    this.tenantColors.set(tenantId, color);
    return color;
  }

  /**
   * Gets person ID for the current user in a specific tenant
   */
  async getPersonIdForTenant(tenantId: number): Promise<number | null> {
    const { data, error } = await supabase
      .from('player')
      .select('id')
      .eq('tenantId', tenantId)
      .eq('appId', this.user.id)
      .single();

    if (error || !data) {
      return null;
    }
    return data.id;
  }

  /**
   * Gets person attendances for a specific person in a specific tenant
   */
  async getPersonAttendancesForTenant(personId: number, tenantId: number): Promise<PersonAttendance[]> {
    const tenantData = await this.tenantSvc.getTenantById(tenantId);
    const seasonStart = tenantData?.seasonStart || dayjs('2023-01-01').toISOString();

    const { data } = await supabase
      .from('person_attendances')
      .select('*, attendance:attendance_id(id, date, type, typeInfo, songs, type_id, start_time, end_time, deadline, duration_days, description, attachment_url, attachment_name, files_folder, tenantId)')
      .eq('person_id', personId)
      .gt('attendance.date', seasonStart) as any;

    if (!data) {return [];}

    const attendanceTypes = this.crossTenantAttendanceTypes.get(tenantId) || [];

    return data.filter((a) => Boolean(a.attendance) && a.attendance.tenantId === tenantId).map((att): PersonAttendance => {
      const attText = Utils.getAttText(att);
      const attType = attendanceTypes.find((type: AttendanceType) => type.id === att.attendance.type_id);
      let title = '';

      if (attType) {
        title = Utils.getTypeTitle(attType, att.attendance.typeInfo);
      }

      return {
        id: att.id,
        status: att.status,
        date: att.attendance.date,
        attended: att.status === AttendanceStatus.Present || att.status === AttendanceStatus.Late || att.status === AttendanceStatus.LateExcused || (this.tenant()?.shift_excused_as_present && att.status === AttendanceStatus.Excused && Utils.isWorkExcused(att.notes)),
        title,
        text: attText,
        notes: att.notes,
        songs: att.attendance.songs,
        attId: att.attendance.id,
        typeId: att.attendance.type_id,
        attendance: att.attendance,
        highlight: attType ? attType.highlight : att.attendance.type === 'vortrag',
      } as any;
    });
  }

  /**
   * Gets attendance types for multiple tenants in parallel
   */
  async getAttendanceTypesForTenants(tenantIds: number[]): Promise<Map<number, AttendanceType[]>> {
    const results = await Promise.all(
      tenantIds.map(async (tenantId) => {
        const { data, error } = await supabase
          .from('attendance_types')
          .select('*')
          .eq('tenant_id', tenantId)
          .order('index', { ascending: true });

        if (error || !data) {
          return { tenantId, types: [] };
        }

        return {
          tenantId,
          types: data.map((att: any): AttendanceType => ({
            ...att,
            default_plan: att.default_plan as any,
          }))
        };
      })
    );

    const typeMap = new Map<number, AttendanceType[]>();
    results.forEach(({ tenantId, types }) => {
      typeMap.set(tenantId, types);
    });

    return typeMap;
  }

  /**
   * Loads all person attendances across all tenants the user belongs to
   * Uses Promise.all for parallel loading and caches results in a signal
   */
  async loadAllPersonAttendancesAcrossTenants(forceRefresh: boolean = false): Promise<CrossTenantPersonAttendance[]> {
    // Return cached data if available and not forcing refresh
    if (!forceRefresh && this.crossTenantAttendances().length > 0) {
      return this.crossTenantAttendances();
    }

    this.crossTenantAttendancesLoading.set(true);

    try {
      const tenantUsers = this.tenantUsers();
      if (!tenantUsers || tenantUsers.length === 0) {
        this.crossTenantAttendances.set([]);
        return [];
      }

      const tenants = this.tenants();
      const tenantIds = tenantUsers.map(tu => tu.tenantId);

      // Load attendance types for all tenants in parallel
      this.crossTenantAttendanceTypes = await this.getAttendanceTypesForTenants(tenantIds);

      // Load person IDs and attendances for all tenants in parallel
      const attendanceResults = await Promise.all(
        tenantUsers.map(async (tu) => {
          const personId = await this.getPersonIdForTenant(tu.tenantId);
          if (!personId) {
            return [];
          }

          const attendances = (await this.getPersonAttendancesForTenant(personId, tu.tenantId))
            .filter(att => canSeeArchivedAttendances(tu.role) || !att.attendance?.archived);
          const tenant = tenants?.find(t => t.id === tu.tenantId);
          const tenantColor = this.getTenantColor(tu.tenantId);
          const attendanceTypes = this.crossTenantAttendanceTypes.get(tu.tenantId) || [];

          return attendances.map((att): CrossTenantPersonAttendance => ({
            ...att,
            tenantId: tu.tenantId,
            tenantName: tenant?.longName || tenant?.shortName || 'Unbekannt',
            tenantColor,
            attendanceType: attendanceTypes.find(t => t.id === att.typeId),
          }));
        })
      );

      // Flatten and sort by date
      const allAttendances = attendanceResults
        .reduce((acc, curr) => acc.concat(curr), [])
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      this.crossTenantAttendances.set(allAttendances);
      return allAttendances;
    } finally {
      this.crossTenantAttendancesLoading.set(false);
    }
  }

  /**
   * Gets the attendance type for a cross-tenant attendance
   */
  getCrossTenantAttendanceType(att: CrossTenantPersonAttendance): AttendanceType | undefined {
    return this.crossTenantAttendanceTypes.get(att.tenantId)?.find(t => t.id === att.typeId);
  }

  /**
   * Clears the cross-tenant attendance cache
   */
  clearCrossTenantCache(): void {
    this.crossTenantAttendances.set([]);
    this.crossTenantAttendanceTypes.clear();
  }

  // ==================== ROLE PERMISSIONS ====================

  getPermissionForRole(role: number): TenantRolePermission | undefined {
    return this.rolePermissions().find((p: TenantRolePermission) => p.role === role);
  }

  async updateRolePermission(id: number, data: Partial<TenantRolePermission>): Promise<void> {
    const updated = await this.rolePermissionSvc.updatePermission(id, data);
    this.rolePermissions.set(
      this.rolePermissions().map((p: TenantRolePermission) => p.id === id ? updated : p)
    );
  }

  async getPlayerAbsences(personId: number): Promise<PlayerAbsence[]> {
    return this.playerAbsenceSvc.getAbsencesForPerson(personId, this.tenant().id);
  }

  async getPlayerAbsencesForTenant(): Promise<PlayerAbsence[]> {
    return this.playerAbsenceSvc.getAbsencesForTenant(this.tenant().id);
  }

  async addPlayerAbsence(absence: PlayerAbsence): Promise<PlayerAbsence> {
    this.checkDemoRestriction();
    return this.playerAbsenceSvc.addAbsence(absence);
  }

  async deletePlayerAbsence(id: string): Promise<void> {
    this.checkDemoRestriction();
    return this.playerAbsenceSvc.deleteAbsence(id);
  }
}
