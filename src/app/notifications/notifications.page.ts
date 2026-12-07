import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { AlertController } from '@ionic/angular/lazy';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { DbService } from 'src/app/services/db.service';
import { PushService } from 'src/app/services/push/push.service';
import { LiveActivityService } from 'src/app/services/live-activity/live-activity.service';
import { Role } from 'src/app/utilities/constants';
import { NotificationConfig } from 'src/app/utilities/interfaces';
import { translate } from '@jsverse/transloco';
import { GemeindeAppChatService, canSendToGemeindeApp } from 'src/app/services/gemeinde-app-chat/gemeinde-app-chat.service';

@Component({
    selector: 'app-notifications',
    templateUrl: './notifications.page.html',
    styleUrls: ['./notifications.page.scss'],
    standalone: false
})
export class NotificationsPage implements OnInit, OnDestroy {
  /** Only show the "Dienste" toggle when the tenant uses the Dienstplan. */
  get hasDutyTypes(): boolean {
    return this.db.attendanceTypes().some(t => t.duty_mode);
  }
  public notificationConfig: NotificationConfig;
  public isAdmin: boolean;
  public isNative: boolean;
  public isIos: boolean;
  /** Only app builds that contain the native Live Activity plugin show the toggle. */
  public hasLiveActivity: boolean;
  private sub: RealtimeChannel;
  /** Name of the connected Gemeinde App account, null when not connected (FECG leaders only). */
  public gemeindeAppName: string | null = null;
  private gemeindeAppChat = inject(GemeindeAppChatService);

  constructor(
    public db: DbService,
    private alertController: AlertController,
    private pushService: PushService,
    private liveActivity: LiveActivityService,
  ) {
    this.isNative = Capacitor.isNativePlatform();
    this.isIos = Capacitor.getPlatform() === 'ios';
    this.hasLiveActivity = LiveActivityService.hasNativePlugin();
  }

  async ngOnInit() {
    this.notificationConfig = await this.db.getNotifcationConfig(this.db.tenantUser().userId);
    this.isAdmin = this.db.tenantUser().role === Role.ADMIN || this.db.tenantUser().role === Role.RESPONSIBLE;
    if (this.canSendToGemeindeApp) {
      void this.gemeindeAppChat.connectStatus(this.db.tenant().id).then(s => { this.gemeindeAppName = s.linked ? (s.name ?? '') : null; });
    }

    this.sub = this.db.getSupabase()
      .channel('noti-changes').on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications' },
        (payload: RealtimePostgresChangesPayload<any>) => {
          if ((payload.new as any)?.id === this.notificationConfig?.id) {
            this.notificationConfig = payload.new as NotificationConfig;
          }
        })
      .subscribe();
  }

  async ngOnDestroy() {
    await this.sub?.unsubscribe();
  }

  async updateNotificationConfig() {
    this.db.updateNotificationConfig(this.notificationConfig);
  }

  get canSendToGemeindeApp(): boolean {
    return canSendToGemeindeApp(this.db.organisation(), this.db.tenantUser()?.role);
  }

  async connectGemeindeApp() {
    const name = await this.gemeindeAppChat.openConnect();
    if (name !== null) { this.gemeindeAppName = name; }
  }

  connectTelegram() {
    Browser.open({ url: `https://t.me/attendix_bot?start=${this.db.tenantUser().userId}` });
  }

  async disconnectTelegram() {
    const alert = await this.alertController.create({
      header: translate('notif.disconnectConfirm'),
      message: translate('notif.disconnectHint'),
      buttons: [{
        text: translate('common.cancel'),
      }, {
        text: translate('common.yes'),
        handler: async () => {
          await this.db.updateNotificationConfig({
            ...this.notificationConfig,
            telegram_chat_id: '',
          });
        }
      }]
    });

    await alert.present();
  }

  isTenantEnabled(tenantId: number): boolean {
    const tenants = this.notificationConfig.enabled_tenants;
    if (!tenants || tenants.length === 0) return false;
    return tenants.map(Number).includes(tenantId);
  }

  toggleTenant(tenantId: number) {
    const tenants = (this.notificationConfig.enabled_tenants || []).map(Number);
    if (tenants.includes(tenantId)) {
      this.notificationConfig.enabled_tenants = tenants.filter(id => id !== tenantId);
    } else {
      this.notificationConfig.enabled_tenants = [...tenants, tenantId];
    }
    this.updateNotificationConfig();
  }

  async toggleLiveActivity(enabled: boolean) {
    this.notificationConfig.live_activity = enabled;
    await this.db.updateNotificationConfig(this.notificationConfig);
    await this.liveActivity.setEnabled(enabled);
  }

  async togglePush() {
    await this.pushService.togglePush(
      this.notificationConfig.push_enabled,
      this.notificationConfig.id
    );
  }

}
