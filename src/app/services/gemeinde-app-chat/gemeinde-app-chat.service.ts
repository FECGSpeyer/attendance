import { Injectable } from '@angular/core';
import { ActionSheetController } from '@ionic/angular/lazy';
import { translate } from '@jsverse/transloco';
import { getSupabase, supabase } from '../base/supabase';
import { Role } from '../../utilities/constants';
import { Organisation } from '../../utilities/interfaces';
import { Utils } from '../../utilities/Utils';

export interface GemeindeAppChat {
  id: string;
  title: string;
}

/** Roles that lead a group (same as the Telegram card): they may send into the Gemeinde App chat. */
export const GEMEINDE_APP_SENDER_ROLES: number[] = [Role.ADMIN, Role.HELPER, Role.RESPONSIBLE, Role.VOICE_LEADER, Role.VOICE_LEADER_HELPER];

/** Show the "send to the Gemeinde App" entries: organisation linked and the user leads the group. */
export function canSendToGemeindeApp(org: Organisation | null | undefined, role: number | null | undefined): boolean {
  return !!org?.fecg_link_enabled && role != null && GEMEINDE_APP_SENDER_ROLES.includes(role);
}

/**
 * Sends the attendance card or a file into a chat of the Gemeinde App group that is linked to this
 * group (FECG Speyer, FECG Schwegenheim), like Telegram does for a phone's Telegram group.
 * The edge function `gemeinde-app-chat` checks the role and signs the call to the Gemeinde App.
 */
@Injectable({ providedIn: 'root' })
export class GemeindeAppChatService {
  constructor(private actionSheetController: ActionSheetController) {}

  private async call(body: Record<string, unknown>): Promise<{ data: any; error: string | null }> {
    const { data, error } = await getSupabase().functions.invoke('gemeinde-app-chat', { body, method: 'POST' });
    if (error) {
      // The function answers with { message } on a refusal; the client wraps it as an error with a response.
      let message: string | null = null;
      try {
        message = (await (error as any).context?.json?.())?.message ?? null;
      } catch { /* no body */ }
      return { data: null, error: message ?? translate('gemeindeAppChat.failed') };
    }
    return { data, error: null };
  }

  /** The chats of the linked group the user may write to; null when the group is not linked. */
  async chats(tenantId: number): Promise<{ linked: boolean; chats: GemeindeAppChat[]; error?: string }> {
    const { data, error } = await this.call({ action: 'chats', tenantId });
    if (error) { return { linked: false, chats: [], error }; }
    return { linked: !!data?.linked, chats: (data?.chats ?? []) as GemeindeAppChat[] };
  }

  /** Lets the user pick the chat ("Alle", "Verantwortliche", …); null when cancelled or none available. */
  async pickChat(tenantId: number): Promise<string | null> {
    const loading = await Utils.getLoadingElement(99999);
    await loading.present();
    let result: Awaited<ReturnType<GemeindeAppChatService['chats']>>;
    try {
      result = await this.chats(tenantId);
    } finally {
      await loading.dismiss();
    }
    if (result.error) { Utils.showToast(result.error, 'danger'); return null; }
    if (!result.linked) { Utils.showToast(translate('gemeindeAppChat.notLinked'), 'warning'); return null; }
    if (!result.chats.length) { Utils.showToast(translate('gemeindeAppChat.noChats'), 'warning'); return null; }
    if (result.chats.length === 1) { return result.chats[0].id; }
    return new Promise<string | null>(async (resolve) => {
      const sheet = await this.actionSheetController.create({
        header: translate('gemeindeAppChat.chooseChat'),
        buttons: [
          ...result.chats.map(chat => ({ text: chat.title, icon: 'chatbubbles-outline', handler: () => resolve(chat.id) })),
          { text: translate('common.cancel'), role: 'cancel', handler: () => resolve(null) },
        ],
      });
      sheet.onDidDismiss().then(() => resolve(null));
      await sheet.present();
    });
  }

  async sendCard(tenantId: number, chatId: string, attendanceId: number): Promise<boolean> {
    return this.send({ action: 'card', tenantId, chatId, attendanceId });
  }

  /** Uploads the file shortly to the storage (like the Telegram flow) and lets the Gemeinde App fetch it. */
  async sendBlob(tenantId: number, chatId: string, blob: Blob, name: string, extension: string, contentType: string): Promise<boolean> {
    const path = `gemeinde-app/${Date.now()}_${Math.floor(100 + Math.random() * 900)}${extension}`;
    const { error } = await supabase.storage.from('attendances').upload(path, blob, { upsert: true, contentType });
    if (error) { Utils.showToast(translate('gemeindeAppChat.failed'), 'danger'); return false; }
    const { data: urlData } = supabase.storage.from('attendances').getPublicUrl(path);
    try {
      return await this.sendUrl(tenantId, chatId, urlData.publicUrl, name + extension, contentType);
    } finally {
      window.setTimeout(() => { void supabase.storage.from('attendances').remove([path]); }, 15000);
    }
  }

  async sendUrl(tenantId: number, chatId: string, url: string, name: string, contentType?: string): Promise<boolean> {
    return this.send({ action: 'file', tenantId, chatId, url, name, contentType });
  }

  private async send(body: Record<string, unknown>): Promise<boolean> {
    const loading = await Utils.getLoadingElement(99999);
    await loading.present();
    try {
      const { error } = await this.call(body);
      if (error) { Utils.showToast(error, 'danger'); return false; }
      Utils.showToast(translate('gemeindeAppChat.sent'));
      return true;
    } finally {
      await loading.dismiss();
    }
  }
}
