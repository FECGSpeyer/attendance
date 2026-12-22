import { Component, HostListener, OnInit, effect, untracked } from '@angular/core';
import { AlertController, IonModal, NavController } from '@ionic/angular/lazy';
import { format, parseISO } from 'date-fns';
import dayjs from 'dayjs';
import { DbService } from 'src/app/services/db.service';
import { AttendanceStatus, DEFAULT_ABSENCE_REASONS, DEFAULT_LATE_REASONS, defaultShowAllAttendancesInfoText, Role } from 'src/app/utilities/constants';
import { AttendanceType, CriticalRule, Tenant, CriticalRuleOperator, CriticalRulePeriodType, CriticalRuleThresholdType } from 'src/app/utilities/interfaces';
import { Utils } from 'src/app/utilities/Utils';
import { translate } from '@jsverse/transloco';

const SINCE_TYPE_PERIOD = 'since_type';

@Component({
  selector: 'app-general',
  templateUrl: './general.page.html',
  styleUrls: ['./general.page.scss'],
  standalone: false
})
export class GeneralPage implements OnInit {
  public holidayStates = [
    { name: 'Baden-Württemberg', code: 'BW' },
    { name: 'Bayern', code: 'BY' },
    { name: 'Berlin', code: 'BE' },
    { name: 'Brandenburg', code: 'BB' },
    { name: 'Bremen', code: 'HB' },
    { name: 'Hamburg', code: 'HH' },
    { name: 'Hessen', code: 'HE' },
    { name: 'Mecklenburg-Vorpommern', code: 'MV' },
    { name: 'Niedersachsen', code: 'NI' },
    { name: 'Nordrhein-Westfalen', code: 'NW' },
    { name: 'Rheinland-Pfalz', code: 'RP' },
    { name: 'Saarland', code: 'SL' },
    { name: 'Sachsen', code: 'SN' },
    { name: 'Sachsen-Anhalt', code: 'ST' },
    { name: 'Schleswig-Holstein', code: 'SH' },
    { name: 'Thüringen', code: 'TH' },
  ];
  public practiceStart: string;
  public practiceEnd: string;
  public shortName = '';
  public longName = '';
  public maintainTeachers = false;
  public showHolidays = false;
  public region = 'RP';
  public attDateString: string = format(new Date(), 'dd.MM.yyyy');
  public attDate: string = new Date().toISOString();
  public parentsEnabled = false;
  public showMembersList = false;
  public isOrchestra = false;
  public isSuperAdmin = false;
  public isGeneral = false;
  public max: string = new Date().toISOString();
  public songSharingEnabled = false;
  public registerAllowed = false;
  /**
   * The registration link id as stored (read through
   * `DbService.getTenantRegisterId`, not from the loaded tenant row).
   * `registerIdState`: until it is 'loaded' the switch is disabled and saving
   * leaves the link and its settings untouched.
   */
  public registerId: string | null = null;
  public registerIdState: 'loading' | 'loaded' | 'failed' = 'loading';
  /** The instance `registerId` belongs to (the page stays cached across a group switch). */
  private registerIdTenantId: number | null = null;
  /** Counts link reads, so a late answer for an earlier read is dropped. */
  private registerIdLoadSeq = 0;
  /** The instance the form was filled from. */
  private loadedTenantId: number | null = null;
  public autoApproveRegistrations = false;
  public registerFields: { key: string; label: string; disabled: boolean }[] = GeneralPage.baseRegisterFields();
  public selectedRegisterFields: string[] = ['firstName', 'lastName', 'birthDate', 'group'];

  // Shift worker config
  public shiftExcusedAsPresent = false;

  // Show all attendances config
  public showAllAttendances = false;
  public dutyView = false;
  public showAllAttendancesInfoText = '';

  // Absence and late reasons
  public absenceReasons: string[] = [];
  public lateReasons: string[] = [];

  // Critical rules
  public criticalRules: CriticalRule[] = [];
  public attendanceTypes: AttendanceType[] = [];
  public newCriticalRule: CriticalRule = this.getEmptyCriticalRule();
  public AttendanceStatus = AttendanceStatus;
  public CriticalRuleThresholdType = CriticalRuleThresholdType;
  public CriticalRuleOperator = CriticalRuleOperator;
  public CriticalRulePeriodType = CriticalRulePeriodType;
  /** Period choice "Seit dem letzten Termin der Art …" in the new-rule form only; saved as period_type 'all' + since_type_ids. */
  public readonly SINCE_TYPE: string = SINCE_TYPE_PERIOD;

  // Change tracking
  private originalState = '';

  // Browser/PWA: Warn before closing tab with unsaved changes
  @HostListener('window:beforeunload', ['$event'])
  unloadNotification($event: BeforeUnloadEvent) {
    if (this.hasUnsavedChanges()) {
      $event.returnValue = true;
    }
  }

  constructor(
    public db: DbService,
    private alertController: AlertController,
    private navController: NavController,
  ) {
    // Ionic keeps this page alive while the group is switched elsewhere:
    // refill the form (and the link) for the new group.
    effect(() => {
      const tenantId = this.db.tenant()?.id;
      untracked(() => {
        if (this.loadedTenantId !== null && tenantId && tenantId !== this.loadedTenantId) {
          void this.loadFromTenant();
        }
      });
    });
  }

  private static baseRegisterFields(): { key: string; label: string; disabled: boolean }[] {
    return [
      { key: 'picture', label: translate('settings.passPhoto'), disabled: false },
      { key: 'firstName', label: translate('people.firstName'), disabled: true },
      { key: 'lastName', label: translate('people.lastName'), disabled: true },
      { key: 'group', label: translate('people.group'), disabled: true },
      { key: 'birthDate', label: translate('people.birthday'), disabled: false },
      { key: 'phone', label: translate('settings.mobile'), disabled: false },
    ];
  }

  async ngOnInit() {
    await this.loadFromTenant();
  }

  async ionViewWillEnter() {
    const tenantId = this.db.tenant()?.id;
    if (this.loadedTenantId !== null && tenantId && tenantId !== this.loadedTenantId) {
      await this.loadFromTenant();
    }
  }

  /** Whether the current role may see and change the registration link. */
  get canManageRegistration(): boolean {
    const role = this.db.tenantUser()?.role;
    return role === Role.ADMIN || role === Role.RESPONSIBLE;
  }

  /** Fills the form from the current instance and reads its registration link. */
  private async loadFromTenant(): Promise<void> {
    this.loadedTenantId = this.db.tenant()?.id ?? null;
    this.registerId = null;
    this.registerIdTenantId = null;
    this.registerIdState = 'loading';
    this.registerFields = GeneralPage.baseRegisterFields();
    this.shortName = this.db.tenant().shortName;
    this.longName = this.db.tenant().longName;
    this.maintainTeachers = this.db.tenant().maintainTeachers;
    this.region = this.db.tenant().region;
    this.showHolidays = this.db.tenant().showHolidays;
    this.practiceStart = this.db.tenant().practiceStart || '18:00';
    this.practiceEnd = this.db.tenant().practiceEnd || '20:00';
    this.parentsEnabled = this.db.tenant().parents || false;
    this.showMembersList = this.db.tenant().showMembersList || false;
    this.attDate = this.db.getCurrentAttDate();
    this.attDateString = format(new Date(this.attDate), 'dd.MM.yyyy');
    this.isOrchestra = this.db.tenant().type === 'orchestra';
    this.isSuperAdmin = this.db.tenantUser().role === Role.ADMIN;
    this.isGeneral = this.db.tenant().type === 'general';
    this.songSharingEnabled = !!this.db.tenant().song_sharing_id;
    this.registerAllowed = false;
    this.autoApproveRegistrations = this.db.tenant().auto_approve_registrations || false;
    this.shiftExcusedAsPresent = this.db.tenant().shift_excused_as_present || false;
    this.showAllAttendances = this.db.tenant().show_all_attendances || false;
    this.dutyView = this.db.tenant().duty_view || false;
    this.showAllAttendancesInfoText = this.db.tenant().show_all_attendances_info_text
      || defaultShowAllAttendancesInfoText();

    if (this.db.tenant().additional_fields?.length) {
      this.registerFields = this.registerFields.concat(this.db.tenant().additional_fields.map(field => ({
        key: field.id,
        label: field.name,
        disabled: false,
      })));
    }
    this.selectedRegisterFields = this.db.tenant().registration_fields?.length ? this.db.tenant().registration_fields : this.registerFields.filter(f => f.disabled).map(f => f.key);

    // Load absence and late reasons (use defaults if not configured)
    this.absenceReasons = this.db.tenant().absence_reasons?.length
      ? [...this.db.tenant().absence_reasons]
      : [...DEFAULT_ABSENCE_REASONS];
    this.lateReasons = this.db.tenant().late_reasons?.length
      ? [...this.db.tenant().late_reasons]
      : [...DEFAULT_LATE_REASONS];

    // Migrate legacy rules: add period_type if missing
    this.criticalRules = (this.db.tenant().critical_rules ?? []).map(rule => ({
      ...rule,
      period_type: rule.period_type ?? CriticalRulePeriodType.DAYS,
    }));

    this.loadAttendanceTypes();

    // Store original state for change detection
    this.originalState = this.getCurrentStateJson();

    await this.loadRegisterId();
  }

  /**
   * Reads the registration link of the instance. The switch follows it; a
   * failed read keeps the switch disabled so saving never turns the link off
   * by mistake. Only for admins and Verantwortliche; an answer that arrives
   * after a group switch (or a newer read) is dropped.
   */
  async loadRegisterId(): Promise<void> {
    const seq = ++this.registerIdLoadSeq;
    const tenantId = this.db.tenant()?.id ?? null;
    this.registerIdState = 'loading';
    this.registerId = null;
    this.registerIdTenantId = null;
    if (!this.canManageRegistration || tenantId === null) {
      this.registerIdState = 'failed';
      return;
    }
    const isCurrent = () => seq === this.registerIdLoadSeq && tenantId === (this.db.tenant()?.id ?? null);
    try {
      const registerId = await this.db.getTenantRegisterId();
      if (!isCurrent()) {
        return;
      }
      this.registerId = registerId;
      this.registerIdTenantId = tenantId;
      const allowed = Boolean(this.registerId);
      const pristine = !this.hasUnsavedChanges();
      this.registerAllowed = allowed;
      this.registerIdState = 'loaded';
      if (pristine) {
        this.markAsSaved();
      } else {
        const original = JSON.parse(this.originalState);
        original.registerAllowed = allowed;
        this.originalState = JSON.stringify(original);
      }
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      console.warn('Could not load the registration link:', error);
      this.registerId = null;
      this.registerIdState = 'failed';
    }
  }

  /** Whether the link shown and saved belongs to the current instance and was read successfully. */
  private get registerIdIsCurrent(): boolean {
    return this.registerIdState === 'loaded'
      && this.registerIdTenantId !== null
      && this.registerIdTenantId === (this.db.tenant()?.id ?? null);
  }

  /**
   * The registration fields to write on save: `register_id` only when the
   * switch turns the link on (new id) or off (null), never otherwise, and
   * nothing at all while the stored link is unknown or belongs to another
   * instance. While registration is off and stays off, the registration
   * settings are left as stored.
   */
  private registrationUpdate(): Partial<Tenant> {
    if (!this.registerIdIsCurrent) {
      return {};
    }
    if (!this.registerAllowed && !this.registerId) {
      return {};
    }
    const update: Partial<Tenant> = {
      auto_approve_registrations: this.registerAllowed ? this.autoApproveRegistrations : false,
      registration_fields: this.registerAllowed ? this.selectedRegisterFields : [],
    };
    if (this.registerAllowed && !this.registerId) {
      update.register_id = crypto.randomUUID();
    } else if (!this.registerAllowed && this.registerId) {
      update.register_id = null;
    }
    return update;
  }

  /**
   * Get current state as JSON string for comparison
   */
  private getCurrentStateJson(): string {
    return JSON.stringify({
      shortName: this.shortName,
      longName: this.longName,
      maintainTeachers: this.maintainTeachers,
      region: this.region,
      showHolidays: this.showHolidays,
      practiceStart: this.practiceStart,
      practiceEnd: this.practiceEnd,
      parentsEnabled: this.parentsEnabled,
      showMembersList: this.showMembersList,
      attDate: this.attDate,
      songSharingEnabled: this.songSharingEnabled,
      registerAllowed: this.registerAllowed,
      autoApproveRegistrations: this.autoApproveRegistrations,
      selectedRegisterFields: this.selectedRegisterFields,
      criticalRules: this.criticalRules,
      shiftExcusedAsPresent: this.shiftExcusedAsPresent,
      showAllAttendances: this.showAllAttendances,
      showAllAttendancesInfoText: this.showAllAttendancesInfoText,
      dutyView: this.dutyView,
    });
  }

  /**
   * Check if there are unsaved changes
   */
  hasUnsavedChanges(): boolean {
    return this.getCurrentStateJson() !== this.originalState;
  }

  /**
   * Mark current state as saved
   */
  private markAsSaved(): void {
    this.originalState = this.getCurrentStateJson();
  }

  /**
   * Navigate back with unsaved changes check
   */
  async navigateBack(): Promise<void> {
    if (this.hasUnsavedChanges()) {
      const shouldLeave = await this.confirmUnsavedChanges();
      if (!shouldLeave) {return;}
    }
    this.navController.navigateBack('/tabs/settings');
  }

  /**
   * Show confirmation dialog for unsaved changes
   */
  private async confirmUnsavedChanges(): Promise<boolean> {
    return new Promise(async (resolve) => {
      const alert = await this.alertController.create({
        header: translate('rolePerm.unsaved'),
        message: translate('rolePerm.unsavedMessage'),
        buttons: [
          {
            text: translate('common.cancel'),
            role: 'cancel',
            handler: () => resolve(false)
          },
          {
            text: translate('rolePerm.discard'),
            role: 'destructive',
            handler: () => resolve(true)
          },
          {
            text: translate('common.save'),
            handler: async () => {
              await this.saveGeneralSettings();
              resolve(true);
            }
          }
        ]
      });
      await alert.present();
    });
  }

  loadAttendanceTypes() {
    this.attendanceTypes = [...this.db.attendanceTypes()];
  }

  getEmptyCriticalRule(): CriticalRule {
    return {
      id: '',
      name: '',
      attendance_type_ids: [],
      statuses: [],
      threshold_type: CriticalRuleThresholdType.COUNT,
      threshold_value: 3,
      period_type: CriticalRulePeriodType.DAYS,
      period_days: 30,
      operator: CriticalRuleOperator.OR,
    };
  }

  /** Preselects the highlighted Termin types (e.g. Vortrag) for "seit dem letzten …". */
  onPeriodTypeChange() {
    const rule = this.newCriticalRule;
    if ((rule.period_type as string) === SINCE_TYPE_PERIOD && !rule.since_type_ids?.length) {
      rule.since_type_ids = this.attendanceTypes.filter(t => t.highlight && t.id).map(t => t.id as string);
    }
  }

  getPeriodTypeName(periodType: CriticalRulePeriodType): string {
    switch (periodType) {
      case CriticalRulePeriodType.DAYS:
        return translate('generalSettings.lastXDays');
      case CriticalRulePeriodType.SEASON:
        return translate('generalSettings.sinceSeason');
      case CriticalRulePeriodType.ALL_TIME:
        return translate('generalSettings.allTime');
      default:
        return translate('common.unknown');
    }
  }

  private hasSelectableGroups(): boolean {
    return this.db.groups().some(g => !g.maingroup);
  }

  get noSelectableGroups(): boolean {
    return !this.hasSelectableGroups();
  }

  async saveGeneralSettings() {
    if (this.loadedTenantId !== (this.db.tenant()?.id ?? null)) {
      // The form shows another instance (group switched meanwhile): refill instead of saving.
      Utils.showToast(translate('generalSettings.saveFailed'), 'danger');
      await this.loadFromTenant();
      return;
    }
    if (!this.longName?.trim()) {
      Utils.showToast(translate('generalSettings.groupNameEmpty'), 'danger');
      return;
    }
    if (!this.shortName?.trim()) {
      Utils.showToast(translate('generalSettings.shortNameEmpty'), 'danger');
      return;
    }

    let song_sharing_id = this.songSharingEnabled ? this.db.tenant().song_sharing_id : null;
    if (this.songSharingEnabled && !this.db.tenant().song_sharing_id) {
      song_sharing_id = crypto.randomUUID();
    }

    if (this.registerAllowed && !this.hasSelectableGroups()) {
      Utils.showToast(translate('generalSettings.registerNoGroups'), 'danger');
      return;
    }

    const registration = this.registrationUpdate();

    const loading = await Utils.getLoadingElement(999999, translate('generalSettings.saving'));
    await loading.present();

    try {
      // Filter out empty reasons
      const filteredAbsenceReasons = this.absenceReasons.filter(r => r && r.trim().length > 0);
      const filteredLateReasons = this.lateReasons.filter(r => r && r.trim().length > 0);

      await this.db.updateTenantData({
        practiceStart: this.practiceStart,
        practiceEnd: this.practiceEnd,
        seasonStart: this.attDate,
        shortName: this.shortName,
        longName: this.longName,
        parents: this.parentsEnabled,
        showMembersList: this.showMembersList,
        region: this.region,
        maintainTeachers: this.maintainTeachers,
        showHolidays: this.showHolidays,
        song_sharing_id: song_sharing_id || null,
        ...registration,
        critical_rules: this.criticalRules,
        shift_excused_as_present: this.shiftExcusedAsPresent,
        show_all_attendances: this.showAllAttendances,
        show_all_attendances_info_text: this.showAllAttendances
          ? (this.showAllAttendancesInfoText?.trim() || defaultShowAllAttendancesInfoText())
          : null,
        absence_reasons: filteredAbsenceReasons.length > 0 ? filteredAbsenceReasons : null,
        late_reasons: filteredLateReasons.length > 0 ? filteredLateReasons : null,
        // Only sent when the tenant uses the Dienstplan at all.
        ...(this.hasDutyTypes ? { duty_view: this.dutyView } : {}),
      });

      if ('register_id' in registration) {
        this.registerId = registration.register_id ?? null;
      }

      // Evaluate critical rules for all players after saving
      try {
        // Only this group: much faster than evaluating every group.
        await this.db.getSupabase().functions.invoke('evaluate-critical-rules', {
          body: { tenantId: this.db.tenant().id },
        });
      } catch (e) {
        console.warn('Could not trigger critical rules evaluation:', e);
      }

      this.markAsSaved();
      await loading.dismiss();
      Utils.showToast(translate('generalSettings.saved'), 'success');

      const alert = await this.alertController.create({
        header: translate('generalSettings.saved'),
        message: translate('generalSettings.savedReload'),
        buttons: [{
          text: translate('common.cancel')
        }, {
          text: translate('generalSettings.reload'),
          handler: () => {
            window?.location?.reload();
          }
        }]
      });

      await alert.present();
    } catch (error) {
      await loading.dismiss();
      Utils.showToast(translate('generalSettings.saveFailed'), 'danger');
    }
  }

  formatDate(value: string): string {
    return format(parseISO(value), 'dd.MM.yyyy');
  }

  onAttDateChange(value: string | string[], dateModal: IonModal) {
    if (parseInt(this.attDateString.substring(0, 2), 10) !== dayjs(this.attDate).date()) {
      dateModal.dismiss();
    }

    this.attDateString = this.formatDate(value as string);
  }

  getSongSharingLink(): string {
    return `https://attendix.de/${this.db.tenant().song_sharing_id}`;
  }

  copySongSharingLink() {
    navigator?.clipboard.writeText(this.getSongSharingLink());
    Utils.showToast(translate('settings.linkCopied'), 'success');
  }

  getRegisterLink(): string {
    if (!this.registerIdIsCurrent || !this.registerId) {
      return '';
    }
    return `https://attendix.de/register/${this.registerId}`;
  }

  copyRegisterLink() {
    const link = this.getRegisterLink();
    if (!link || !this.canManageRegistration) {
      return;
    }
    navigator?.clipboard.writeText(link);
    Utils.showToast(translate('settings.linkCopied'), 'success');
  }

  // Critical rule methods
  getStatusName(status: AttendanceStatus): string {
    switch (status) {
      case AttendanceStatus.Present:
        return translate('common.status.present');
      case AttendanceStatus.Absent:
        return translate('common.status.absent');
      case AttendanceStatus.Excused:
        return translate('common.status.excused');
      case AttendanceStatus.Late:
        return translate('common.status.lateShort');
      case AttendanceStatus.LateExcused:
        return translate('generalSettings.lateExcusedShort');
      case AttendanceStatus.Neutral:
        return translate('generalSettings.neutral');
      default:
        return translate('common.unknown');
    }
  }

  getAvailableStatuses(): AttendanceStatus[] {
    return [
      AttendanceStatus.Present,
      AttendanceStatus.Absent,
      AttendanceStatus.Excused,
      AttendanceStatus.Late,
      AttendanceStatus.LateExcused,
    ];
  }

  addCriticalRule(modal: IonModal) {
    if (this.newCriticalRule.statuses.length === 0) {
      Utils.showToast(translate('generalSettings.selectStatus'), 'danger');
      return;
    }

    if (this.newCriticalRule.threshold_value <= 0) {
      Utils.showToast(translate('generalSettings.thresholdPositive'), 'danger');
      return;
    }

    if (this.newCriticalRule.period_type === CriticalRulePeriodType.DAYS && (!this.newCriticalRule.period_days || this.newCriticalRule.period_days <= 0)) {
      Utils.showToast(translate('generalSettings.periodPositive'), 'danger');
      return;
    }

    const sinceType = (this.newCriticalRule.period_type as string) === SINCE_TYPE_PERIOD;
    if (sinceType && !this.newCriticalRule.since_type_ids?.length) {
      Utils.showToast(translate('generalSettings.sinceTypesRequired'), 'danger');
      return;
    }

    this.newCriticalRule.id = crypto.randomUUID();

    // Clean up period_days if not needed
    if (this.newCriticalRule.period_type !== CriticalRulePeriodType.DAYS) {
      delete this.newCriticalRule.period_days;
    }
    if (sinceType) {
      this.newCriticalRule.period_type = CriticalRulePeriodType.ALL_TIME;
    } else {
      delete this.newCriticalRule.since_type_ids;
    }

    this.criticalRules.push({ ...this.newCriticalRule });
    this.newCriticalRule = this.getEmptyCriticalRule();
    modal.dismiss();
  }

  async removeCriticalRule(index: number) {
    const alert = await this.alertController.create({
      header: translate('generalSettings.deleteRule'),
      message: translate('generalSettings.deleteRuleMessage'),
      buttons: [{
        text: translate('common.cancel')
      }, {
        text: translate('common.delete'),
        handler: () => {
          this.criticalRules.splice(index, 1);
        }
      }]
    });

    await alert.present();
  }

  getCriticalRuleDescription(rule: CriticalRule): string {
    const statusNames = rule.statuses.map(s => this.getStatusName(s)).join(', ');
    const typeNames = rule.attendance_type_ids.length > 0
      ? this.attendanceTypes.filter(t => rule.attendance_type_ids.includes(t.id)).map(t => t.name).join(', ')
      : translate('generalSettings.allTypes');

    let periodText: string;
    const sinceNames = (rule.since_type_ids ?? []).length > 0
      ? this.attendanceTypes.filter(t => rule.since_type_ids.includes(t.id)).map(t => t.name).join(', ')
      : '';
    if (sinceNames) {
      periodText = translate('generalSettings.sinceLastTypeText', { types: sinceNames });
    } else {
      switch (rule.period_type) {
        case CriticalRulePeriodType.DAYS:
          periodText = `in ${rule.period_days} Tagen`;
          break;
        case CriticalRulePeriodType.SEASON:
          periodText = 'seit Saisonbeginn';
          break;
        case CriticalRulePeriodType.ALL_TIME:
          periodText = 'insgesamt';
          break;
        default:
          // Fallback for legacy rules without period_type
          periodText = rule.period_days ? `in ${rule.period_days} Tagen` : 'insgesamt';
      }
    }

    const thresholdSymbol = rule.threshold_type === CriticalRuleThresholdType.COUNT ? 'x' : '%';
    const namePrefix = rule.name ? `${rule.name}: ` : '';
    return `${namePrefix}${rule.threshold_value}${thresholdSymbol} ${statusNames} ${periodText} (${typeNames})`;
  }

  addAbsenceReason() {
    this.absenceReasons.push('');
  }

  removeAbsenceReason(index: number) {
    this.absenceReasons.splice(index, 1);
  }

  resetAbsenceReasons() {
    this.absenceReasons = [...DEFAULT_ABSENCE_REASONS];
  }

  addLateReason() {
    this.lateReasons.push('');
  }

  removeLateReason(index: number) {
    this.lateReasons.splice(index, 1);
  }

  resetLateReasons() {
    this.lateReasons = [...DEFAULT_LATE_REASONS];
  }

  get hasDutyTypes(): boolean {
    return this.db.attendanceTypes().some(t => t.duty_mode);
  }
}
