import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { AlertController, LoadingController } from '@ionic/angular/lazy';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { DbService } from 'src/app/services/db.service';
import { PushService } from 'src/app/services/push/push.service';
import { LiveActivityService } from 'src/app/services/live-activity/live-activity.service';
import { Role } from 'src/app/utilities/constants';
import { NotificationConfig } from 'src/app/utilities/interfaces';
import { translate } from '@jsverse/transloco';
import { Utils } from 'src/app/utilities/Utils';
import { parseTelegramLinkUrl } from 'src/app/utilities/telegram-link';
import { GemeindeAppChatService } from 'src/app/services/gemeinde-app-chat/gemeinde-app-chat.service';

/** How long "Verbinden" waits for the bot before it gives up (same as the new app). */
const TELEGRAM_LINK_TIMEOUT_MS = 15000;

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
  private loadingController = inject(LoadingController);
  private creatingTelegramLink = false;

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
    if (this.gemeindeAppLinked) {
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

  /** For everyone in a linked organisation: leaders send into chats, all may print. */
  get gemeindeAppLinked(): boolean {
    return !!this.db.organisation()?.fecg_link_enabled;
  }

  async connectGemeindeApp() {
    const name = await this.gemeindeAppChat.openConnect();
    if (name !== null) { this.gemeindeAppName = name; }
  }

  /**
   * Asks the bot for a one-time link of the signed-in account (attendix-bot
   * action link_token, like the new app) and opens it from the alert button,
   * so browsers keep the user gesture. Links with the account id are refused
   * by the bot.
   */
  async connectTelegram() {
    if (this.creatingTelegramLink) { return; }
    this.creatingTelegramLink = true;
    const loading = await this.loadingController.create();
    await loading.present();
    let url: string | null = null;
    let rateLimited = false;
    try {
      // The timeout aborts the request itself (not only the wait for it), and the timer is always cleared.
      const { data, error } = await this.db.getSupabase().functions.invoke('attendix-bot', {
        body: { action: 'link_token' },
        timeout: TELEGRAM_LINK_TIMEOUT_MS,
      });
      if (error) {
        rateLimited = (error as any).context?.status === 429;
        if (!rateLimited) { console.error('attendix-bot link_token failed:', error); }
      } else {
        url = parseTelegramLinkUrl(data);
        if (!url) { console.error('attendix-bot link_token: unexpected answer'); }
      }
    } catch (e) {
      console.error('attendix-bot link_token failed:', e);
    } finally {
      this.creatingTelegramLink = false;
      await loading.dismiss();
    }
    if (!url) {
      Utils.showToast(translate(rateLimited ? 'notif.telegramLinkRateLimited' : 'notif.telegramLinkFailed'), 'danger');
      return;
    }
    const alert = await this.alertController.create({
      header: translate('notif.telegramLinkTitle'),
      message: translate('notif.telegramLinkHint'),
      buttons: [
        { text: translate('common.cancel'), role: 'cancel' },
        { text: translate('notif.telegramLinkOpen'), handler: () => { Browser.open({ url: url! }); } },
      ],
    });
    await alert.present();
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
