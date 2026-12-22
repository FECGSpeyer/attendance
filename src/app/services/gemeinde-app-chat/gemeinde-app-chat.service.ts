import { Injectable } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { translate } from '@jsverse/transloco';
import { getSupabase, supabase } from '../base/supabase';
import { Role } from '../../utilities/constants';
import { Organisation } from '../../utilities/interfaces';
import { Utils } from '../../utilities/Utils';
import { LocaleService } from '../../i18n/locale.service';

export interface GemeindeAppChat {
  id: string;
  title: string;
}

/** A file built when the user taps "Senden" (plan as PDF or image). */
export interface GemeindeAppFile {
  blob: Blob;
  name: string;
  extension: string;
  contentType: string;
}

/**
 * One way to send the thing ("Anwesenheit (Karte)", "PDF", "Bild", the file itself, a link).
 * The send window shows them as a segment when there is more than one.
 */
export type GemeindeAppOption =
  | { id: string; label: string; kind: 'card'; attendanceId: number }
  /** Ablaufplan as a plan card; planUid = fecg-bridge id att-<attendanceId>-<index> */
  | { id: string; label: string; kind: 'plan'; planUid: string }
  | { id: string; label: string; kind: 'file'; build: () => Promise<GemeindeAppFile | null> }
  | { id: string; label: string; kind: 'url'; url: () => Promise<string>; name: string; contentType?: string }
  | { id: string; label: string; kind: 'text'; text: string };

/** What the send window shows on top and offers to send. */
export interface GemeindeAppItem {
  title: string;
  subtitle?: string;
  icon?: string;
  options: GemeindeAppOption[];
}

/** Answer of the edge function `gemeinde-app-chat` for "connect". */
export interface GemeindeAppConnect {
  linked: boolean;
  name?: string;
  code?: string;
  url?: string;
  expiresAt?: string;
}

export type GemeindeAppChats =
  | { state: 'ok'; chats: GemeindeAppChat[]; message?: string }
  | { state: 'notLinked' | 'noAccount' | 'error'; chats: GemeindeAppChat[]; message?: string };

/** Roles that lead a group (same as the Telegram card): they may send into the Gemeinde App chat. */
export const GEMEINDE_APP_SENDER_ROLES: number[] = [Role.ADMIN, Role.HELPER, Role.RESPONSIBLE, Role.VOICE_LEADER, Role.VOICE_LEADER_HELPER];

/** Show the "send to the Gemeinde App" entries: organisation linked and the user leads the group. */
export function canSendToGemeindeApp(org: Organisation | null | undefined, role: number | null | undefined): boolean {
  return !!org?.fecg_link_enabled && role != null && GEMEINDE_APP_SENDER_ROLES.includes(role);
}

/** The chat to preselect: the last one used in this group if it is still offered, else the first. */
export function preselectChat(chats: GemeindeAppChat[], last: string | null): string | null {
  if (!chats.length) { return null; }
  return chats.find(c => c.id === last)?.id ?? chats[0].id;
}

/** "482917" → "482 917". */
export function formatConnectCode(code: string | null | undefined): string {
  const c = (code ?? '').replace(/\D/g, '');
  return c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c;
}

const LAST_CHAT_KEY = 'gemeindeAppChat:';

/**
 * Sends the attendance card, a plan, a file or a link into a chat of the Gemeinde App group that is
 * linked to this group (FECG Speyer, FECG Schwegenheim), like Telegram does for a phone's Telegram
 * group. Everything goes through one send window (`GemeindeAppSendComponent`): chat, format,
 * optional message, and "Mit der Gemeinde App verbinden" when the Gemeinde App does not know the
 * account yet (4.19.36). The edge function `gemeinde-app-chat` checks the role and signs the calls.
 */
@Injectable({ providedIn: 'root' })
export class GemeindeAppChatService {
  constructor(private modalController: ModalController, private locale: LocaleService) {}

  /** "So., 14.12.2026" in the app language – the subtitle of a Termin or plan. */
  dateLabel(date: string | null | undefined): string {
    if (!date) { return ''; }
    const d = new Date(date);
    if (isNaN(d.getTime())) { return ''; }
    return new Intl.DateTimeFormat(this.locale.intlLocale, { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' }).format(d);
  }

  /** A plan built as PDF/PNG by the caller, as the file the send window uploads. */
  static planFile(file: { blob: Blob; name: string; asImage: boolean } | null): GemeindeAppFile | null {
    return file ? {
      blob: file.blob,
      name: file.name,
      extension: file.asImage ? '.png' : '.pdf',
      contentType: file.asImage ? 'image/png' : 'application/pdf',
    } : null;
  }

  /** Calls the edge function; also used for printing (GemeindeAppPrintService). */
  async call(body: Record<string, unknown>): Promise<{ data: any; error: string | null; code?: string }> {
    const { data, error } = await getSupabase().functions.invoke('gemeinde-app-chat', { body, method: 'POST' });
    if (error) {
      // The function answers with { error, message } on a refusal; the client wraps it as an error with a response.
      let answer: any = null;
      try {
        answer = await (error as any).context?.json?.();
      } catch { /* no body */ }
      return { data: null, error: answer?.message ?? translate('gemeindeAppChat.failed'), code: answer?.error };
    }
    return { data, error: null };
  }

  /** Opens the send window for this item. Resolves true when something was sent. */
  async open(item: GemeindeAppItem): Promise<boolean> {
    const { GemeindeAppSendComponent } = await import('../../shared/gemeinde-app-send/gemeinde-app-send.component');
    const modal = await this.modalController.create({
      component: GemeindeAppSendComponent,
      componentProps: { item },
      breakpoints: [0, 0.85, 1],
      initialBreakpoint: 0.85,
    });
    await modal.present();
    const { role } = await modal.onWillDismiss();
    return role === 'sent';
  }

  /** Only "Mit der Gemeinde App verbinden" (notification settings). Resolves the name once connected. */
  async openConnect(): Promise<string | null> {
    const { GemeindeAppSendComponent } = await import('../../shared/gemeinde-app-send/gemeinde-app-send.component');
    const modal = await this.modalController.create({
      component: GemeindeAppSendComponent,
      componentProps: { item: { title: translate('gemeindeAppChat.profileTitle'), icon: 'chatbubbles-outline', options: [] }, connectOnly: true },
      breakpoints: [0, 0.85, 1],
      initialBreakpoint: 0.85,
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss();
    return role === 'linked' ? (data?.name ?? '') : null;
  }

  /** The chats of the linked group the user may write to. */
  async chats(tenantId: number): Promise<GemeindeAppChats> {
    const { data, error, code } = await this.call({ action: 'chats', tenantId });
    if (code === 'no_account') { return { state: 'noAccount', chats: [], message: error ?? undefined }; }
    if (error) { return { state: 'error', chats: [], message: error }; }
    if (!data?.linked) { return { state: 'notLinked', chats: [], message: data?.message ?? undefined }; }
    return { state: 'ok', chats: (data?.chats ?? []) as GemeindeAppChat[] };
  }

  /** Starts "Mit der Gemeinde App verbinden": code and link, or linked when it already is. */
  async connect(tenantId: number): Promise<GemeindeAppConnect | null> {
    const { data, error } = await this.call({ action: 'connect', tenantId });
    if (error) { Utils.showToast(error, 'danger'); return null; }
    return data as GemeindeAppConnect;
  }

  async connectStatus(tenantId: number): Promise<GemeindeAppConnect> {
    const { data } = await this.call({ action: 'connect_status', tenantId });
    return { linked: !!data?.linked, name: data?.name };
  }

  lastChat(tenantId: number): string | null {
    try { return localStorage.getItem(LAST_CHAT_KEY + tenantId); } catch { return null; }
  }

  rememberChat(tenantId: number, chatId: string): void {
    try { localStorage.setItem(LAST_CHAT_KEY + tenantId, chatId); } catch { /* private mode */ }
  }

  /** Sends one option into the chat; the error text when it did not work. */
  async send(tenantId: number, chatId: string, option: GemeindeAppOption, text: string): Promise<string | null> {
    const message = text.trim() || undefined;
    switch (option.kind) {
      case 'card':
        return (await this.call({ action: 'card', tenantId, chatId, attendanceId: option.attendanceId, text: message })).error;
      case 'plan':
        return (await this.call({ action: 'plan', tenantId, chatId, plan: option.planUid, text: message })).error;
      case 'text':
        return (await this.call({ action: 'text', tenantId, chatId, text: [message, option.text].filter(Boolean).join('\n') })).error;
      case 'url': {
        const url = await option.url();
        return (await this.call({ action: 'file', tenantId, chatId, url, name: option.name, contentType: option.contentType, text: message })).error;
      }
      case 'file': {
        const file = await option.build();
        if (!file) { return translate('gemeindeAppChat.failed'); }
        return this.sendBlob(tenantId, chatId, file, message);
      }
    }
  }

  /** Uploads the file shortly to the storage (like the Telegram flow) and lets the Gemeinde App fetch it. */
  private async sendBlob(tenantId: number, chatId: string, file: GemeindeAppFile, text?: string): Promise<string | null> {
    const path = `gemeinde-app/${Date.now()}_${Math.floor(100 + Math.random() * 900)}${file.extension}`;
    const { error } = await supabase.storage.from('attendances').upload(path, file.blob, { upsert: true, contentType: file.contentType });
    if (error) { return translate('gemeindeAppChat.failed'); }
    const { data: urlData } = supabase.storage.from('attendances').getPublicUrl(path);
    try {
      return (await this.call({
        action: 'file', tenantId, chatId, url: urlData.publicUrl, name: file.name + file.extension, contentType: file.contentType, text,
      })).error;
    } finally {
      window.setTimeout(() => { void supabase.storage.from('attendances').remove([path]); }, 15000);
    }
  }
}
