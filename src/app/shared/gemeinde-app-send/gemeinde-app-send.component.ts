import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule, ModalController } from '@ionic/angular/lazy';
import { TranslocoModule, translate } from '@jsverse/transloco';
import qrcode from 'qrcode-generator';
import { DbService } from '../../services/db.service';
import {
  GemeindeAppChat,
  GemeindeAppChatService,
  GemeindeAppConnect,
  GemeindeAppItem,
  formatConnectCode,
  preselectChat,
} from '../../services/gemeinde-app-chat/gemeinde-app-chat.service';
import { Utils } from '../../utilities/Utils';

type State = 'loading' | 'chats' | 'notLinked' | 'connect' | 'error';

/** How often the window asks whether the account got connected in the Gemeinde App. */
const POLL_MS = 3000;

/**
 * One send window for everything that goes from Attendix into a Gemeinde App chat (4.19.36):
 * what is sent (and in which format), the chat (last one preselected), an optional message.
 * When the Gemeinde App does not know the account yet, the same window shows
 * "Mit der Gemeinde App verbinden" (link, QR code, 6-digit code) and continues once it is done.
 */
@Component({
  selector: 'app-gemeinde-app-send',
  templateUrl: './gemeinde-app-send.component.html',
  standalone: true,
  imports: [CommonModule, FormsModule, IonicModule, TranslocoModule],
})
export class GemeindeAppSendComponent implements OnInit, OnDestroy {
  @Input() item!: GemeindeAppItem;
  /** Only "Mit der Gemeinde App verbinden" (from the notification settings): closes once connected. */
  @Input() connectOnly = false;

  state: State = 'loading';
  chats: GemeindeAppChat[] = [];
  chatId: string | null = null;
  optionId = '';
  text = '';
  message = '';
  sending = false;
  connect: GemeindeAppConnect | null = null;
  qr = '';
  readonly formatCode = formatConnectCode;
  private poll: number | null = null;

  constructor(
    private modalController: ModalController,
    private service: GemeindeAppChatService,
    private db: DbService,
  ) {}

  private get tenantId(): number {
    return this.db.tenant().id;
  }

  get option() {
    return this.item.options.find(o => o.id === this.optionId) ?? this.item.options[0];
  }

  get email(): string {
    return this.db.user?.email ?? '';
  }

  async ngOnInit(): Promise<void> {
    this.optionId = this.item.options[0]?.id ?? '';
    if (this.connectOnly) {
      this.state = 'loading';
      await this.startConnect();
      return;
    }
    await this.load();
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  async load(): Promise<void> {
    this.state = 'loading';
    const result = await this.service.chats(this.tenantId);
    this.message = result.message ?? '';
    if (result.state === 'noAccount') {
      await this.startConnect();
      return;
    }
    if (result.state !== 'ok') {
      this.state = result.state;
      return;
    }
    this.chats = result.chats;
    this.chatId = preselectChat(this.chats, this.service.lastChat(this.tenantId));
    this.state = 'chats';
  }

  private async startConnect(): Promise<void> {
    const answer = await this.service.connect(this.tenantId);
    if (!answer) { this.state = 'error'; return; }
    if (answer.linked) { await this.connected(answer.name); return; }
    this.connect = answer;
    this.qr = this.qrFor(answer.url ?? '');
    this.state = 'connect';
    this.stopPolling();
    this.poll = window.setInterval(() => { void this.checkConnected(); }, POLL_MS);
  }

  private qrFor(url: string): string {
    if (!url) { return ''; }
    try {
      const code = qrcode(0, 'M');
      code.addData(url);
      code.make();
      return code.createDataURL(4, 8);
    } catch {
      return '';
    }
  }

  private async checkConnected(): Promise<void> {
    if (this.state !== 'connect') { this.stopPolling(); return; }
    if (this.connect?.expiresAt && new Date(this.connect.expiresAt).getTime() < Date.now()) {
      this.stopPolling();
      return;
    }
    const status = await this.service.connectStatus(this.tenantId);
    if (status.linked && this.state === 'connect') {
      this.stopPolling();
      Utils.showToast(translate('gemeindeAppChat.connectedAs', { name: status.name || this.email }), 'success');
      await this.connected(status.name);
    }
  }

  private async connected(name?: string): Promise<void> {
    if (this.connectOnly) {
      await this.modalController.dismiss({ name }, 'linked');
      return;
    }
    await this.load();
  }

  private stopPolling(): void {
    if (this.poll !== null) {
      window.clearInterval(this.poll);
      this.poll = null;
    }
  }

  get expired(): boolean {
    return !!this.connect?.expiresAt && new Date(this.connect.expiresAt).getTime() < Date.now();
  }

  openInGemeindeApp(): void {
    if (this.connect?.url) {
      window.open(this.connect.url, '_system');
    }
  }

  async copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.connect?.code ?? '');
      Utils.showToast(translate('gemeindeAppChat.codeCopied'), 'success');
    } catch { /* clipboard not allowed */ }
  }

  async restartConnect(): Promise<void> {
    await this.startConnect();
  }

  async send(): Promise<void> {
    const option = this.option;
    if (!this.chatId || !option || this.sending) { return; }
    this.sending = true;
    try {
      const error = await this.service.send(this.tenantId, this.chatId, option, this.text);
      if (error) {
        Utils.showToast(error, 'danger');
        return;
      }
      this.service.rememberChat(this.tenantId, this.chatId);
      Utils.showToast(translate('gemeindeAppChat.sent'), 'success');
      await this.modalController.dismiss(null, 'sent');
    } finally {
      this.sending = false;
    }
  }

  dismiss(): void {
    void this.modalController.dismiss(null, 'cancel');
  }
}
