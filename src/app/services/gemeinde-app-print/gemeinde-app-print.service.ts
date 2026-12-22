import { Injectable, inject } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';
import { translate } from '@jsverse/transloco';
import { supabase } from '../base/supabase';
import { DbService } from '../db.service';
import { GemeindeAppChatService } from '../gemeinde-app-chat/gemeinde-app-chat.service';

export interface GemeindeAppTray {
  source: string;
  name: string | null;
  level: number | null;
  media_size: string | null;
}

/** A printer the user may use in the Gemeinde App (its `PrinterOut`, without the technical data). */
export interface GemeindeAppPrinter {
  id: string;
  favorite: boolean;
  name: string;
  site: string;
  location: string;
  supports_duplex: boolean;
  color_allowed: boolean;
  online: boolean;
  default_media_source: string | null;
  trays: GemeindeAppTray[];
  anywhere: boolean;
  wifi_ssid: string | null;
  on_site_network: boolean;
}

/** What gets printed; several options are layouts of the same thing (A4, 2× A5). */
export interface GemeindeAppPrintItem {
  title: string;
  subtitle?: string;
  options: { id: string; label: string; build: () => Promise<Blob | null | undefined> }[];
  /** Offer the device's own print dialog as well. */
  otherPrinter?: boolean;
}

export interface GemeindeAppPrintJob {
  printerId: string;
  copies: number;
  duplex: boolean;
  color: boolean;
  /** "1-3, 5", empty = all */
  pages: string;
  /** null = automatic */
  mediaSource: string | null;
}

/** Same limit as the download in the Gemeinde App. */
export const PRINT_MAX_BYTES = 25 * 1024 * 1024;

/** Chosen without a tap: the user's choice, else the favourite, else the only printer. */
export function preselectPrinter(printers: GemeindeAppPrinter[], chosenId: string | null): GemeindeAppPrinter | null {
  return printers.find(p => p.id === chosenId)
    ?? printers.find(p => p.favorite)
    ?? (printers.length === 1 ? printers[0] : null);
}

/** "On site only" printers need the Wi-Fi of the building. */
export function mayPrintHere(printer: GemeindeAppPrinter): boolean {
  return printer.anywhere || printer.on_site_network;
}

/** The tray holding the file's paper size (A5, A3 …); A4 stays automatic, like in the Gemeinde App. */
export function suggestTray(pageSize: string | null | undefined, trays: GemeindeAppTray[]): string | null {
  if (!pageSize || pageSize === 'a4') { return null; }
  return trays.find(t => t.media_size === pageSize && t.level !== 0)?.source ?? null;
}

/**
 * Printing on the church printers through the Gemeinde App (FECG Speyer, FECG Schwegenheim).
 * Printers, shares and the job log stay in the Gemeinde App; the edge function `gemeinde-app-chat`
 * signs the calls. Whoever has no printer there never notices any of this.
 */
@Injectable({ providedIn: 'root' })
export class GemeindeAppPrintService {
  private modalController = inject(ModalController);
  private db = inject(DbService);
  private chat = inject(GemeindeAppChatService);
  private cache: { key: string; until: number; printers: Promise<GemeindeAppPrinter[]> } | null = null;

  private get tenantId(): number {
    return this.db.tenant().id;
  }

  /**
   * The user's printers, favourite first; empty when there are none, when the group does not belong to
   * a linked organisation and when the Gemeinde App does not answer in time. Kept for a minute.
   */
  printers(): Promise<GemeindeAppPrinter[]> {
    if (!this.db.organisation()?.fecg_link_enabled || !this.db.tenant()?.id) { return Promise.resolve([]); }
    const key = `${this.db.user?.id}:${this.tenantId}`;
    if (this.cache?.key !== key || this.cache.until < Date.now()) {
      this.cache = { key, until: Date.now() + 60_000, printers: this.load() };
    }
    return this.cache.printers;
  }

  private async load(): Promise<GemeindeAppPrinter[]> {
    const timeout = new Promise<null>(resolve => window.setTimeout(() => resolve(null), 5000));
    try {
      const answer = await Promise.race([this.chat.call({ action: 'printers', tenantId: this.tenantId }), timeout]);
      if (!answer) { this.cache = null; }
      return (answer?.data?.printers ?? []) as GemeindeAppPrinter[];
    } catch {
      this.cache = null;
      return [];
    }
  }

  /** Opens the print window. 'other' = the user wants the device's own print dialog. */
  async open(item: GemeindeAppPrintItem): Promise<'sent' | 'other' | 'cancel'> {
    const { GemeindeAppPrintComponent } = await import('../../shared/gemeinde-app-print/gemeinde-app-print.component');
    const modal = await this.modalController.create({
      component: GemeindeAppPrintComponent,
      componentProps: { item, printers: await this.printers() },
      breakpoints: [0, 0.85, 1],
      initialBreakpoint: 0.85,
    });
    await modal.present();
    const { role } = await modal.onWillDismiss();
    return role === 'sent' || role === 'other' ? role : 'cancel';
  }

  /** Prints an Ablaufplan: one page A4 or two A5 side by side. */
  openPlan(title: string, subtitle: string, build: (sideBySide: boolean) => () => Promise<Blob | null | undefined>): Promise<unknown> {
    return this.open({
      title,
      subtitle,
      options: [
        { id: 'pdf', label: 'A4', build: build(false) },
        { id: 'pdf2x', label: '2 × A5', build: build(true) },
      ],
    });
  }

  /** Remembers the favourite printer (null = none); the error text when it did not work. */
  async setFavorite(printerId: string | null): Promise<string | null> {
    const { data, error } = await this.chat.call({ action: 'print_favorite', tenantId: this.tenantId, printerId });
    this.cache = null;
    return error ?? (data?.ok ? null : translate('gemeindeAppPrint.failed'));
  }

  /** Hands the file to the Gemeinde App and prints it; the error text when it did not work. */
  async print(blob: Blob, name: string, job: GemeindeAppPrintJob, printer: GemeindeAppPrinter): Promise<string | null> {
    if (blob.size > PRINT_MAX_BYTES) { return translate('gemeindeAppPrint.tooLarge'); }
    // Signed upload: members have no write access to the storage of their own
    const { data: slot } = await this.chat.call({ action: 'print_upload', tenantId: this.tenantId });
    if (!slot?.path || !slot.token) { return translate('gemeindeAppPrint.failed'); }
    const storage = supabase.storage.from('attendances');
    const { error: uploadError } = await storage.uploadToSignedUrl(slot.path, slot.token, blob, { contentType: 'application/pdf' });
    if (uploadError) { return translate('gemeindeAppPrint.failed'); }
    const { data: file, error: fileError } = await this.chat.call({
      action: 'print_file',
      tenantId: this.tenantId,
      name: `${name.slice(0, 190)}.pdf`,
      path: slot.path,
      url: storage.getPublicUrl(slot.path).data.publicUrl,
    });
    if (fileError || !file?.id) { return fileError ?? translate('gemeindeAppPrint.failed'); }
    const { data, error } = await this.chat.call({
      action: 'print',
      tenantId: this.tenantId,
      uploadId: file.id,
      printerId: job.printerId,
      copies: job.copies,
      duplex: job.duplex,
      color: job.color,
      pages: job.pages.trim() || undefined,
      mediaSource: job.mediaSource ?? suggestTray(file.page_size, printer.trays) ?? undefined,
    });
    return error ?? (data?.ok ? null : translate('gemeindeAppPrint.failed'));
  }
}
