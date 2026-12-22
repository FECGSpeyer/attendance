import { Component, Input, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule, ModalController } from '@ionic/angular/lazy';
import { TranslocoModule, translate } from '@jsverse/transloco';
import {
  GemeindeAppPrintItem,
  GemeindeAppPrintService,
  GemeindeAppPrinter,
  GemeindeAppTray,
  mayPrintHere,
  preselectPrinter,
} from '../../services/gemeinde-app-print/gemeinde-app-print.service';
import { Utils } from '../../utilities/Utils';

const MAX_COPIES = 50;

/** Print window for the church printers of the Gemeinde App (4.19.56). */
@Component({
  selector: 'app-gemeinde-app-print',
  templateUrl: './gemeinde-app-print.component.html',
  standalone: true,
  imports: [FormsModule, IonicModule, TranslocoModule],
})
export class GemeindeAppPrintComponent implements OnInit {
  @Input() item!: GemeindeAppPrintItem;
  @Input() printers: GemeindeAppPrinter[] = [];

  private modalController = inject(ModalController);
  private service = inject(GemeindeAppPrintService);

  printerId: string | null = null;
  /** All printers, or only the chosen one (after a choice or with a favourite) */
  showAll = true;
  optionId = '';
  copies = 1;
  duplex = false;
  color = false;
  pages = '';
  tray = '';
  sending = false;
  readonly mayPrintHere = mayPrintHere;

  get printer(): GemeindeAppPrinter | null {
    return this.printers.find(p => p.id === this.printerId) ?? null;
  }

  get visiblePrinters(): GemeindeAppPrinter[] {
    return this.showAll || !this.printer ? this.printers : [this.printer];
  }

  ngOnInit(): void {
    this.optionId = this.item.options[0]?.id ?? '';
    this.printerId = preselectPrinter(this.printers, null)?.id ?? null;
    this.showAll = !this.printer?.favorite;
  }

  choose(printer: GemeindeAppPrinter): void {
    if (this.printerId !== printer.id) { this.tray = ''; }
    this.printerId = printer.id;
    this.showAll = false;
  }

  async toggleFavorite(event: Event, printer: GemeindeAppPrinter): Promise<void> {
    event.stopPropagation();
    const id = printer.favorite ? null : printer.id;
    const before = this.printers;
    this.printers = before.map(p => ({ ...p, favorite: p.id === id }));
    const error = await this.service.setFavorite(id);
    if (error) {
      this.printers = before;
      Utils.showToast(error, 'danger');
    }
  }

  changeCopies(by: number): void {
    this.copies = Math.min(MAX_COPIES, Math.max(1, this.copies + by));
  }

  place(printer: GemeindeAppPrinter): string {
    const site = printer.site ? printer.site.charAt(0).toUpperCase() + printer.site.slice(1) : '';
    return [site, printer.location].filter(Boolean).join(' · ');
  }

  trayLabel(tray: GemeindeAppTray): string {
    const n = /^tray-(\d+)$/.exec(tray.source)?.[1];
    const known: Record<string, string> = {
      'auto': 'trayDefault', 'by-pass-tray': 'trayBypass', 'bypass-tray': 'trayBypass', 'manual': 'trayManual', 'main': 'trayMain',
    };
    const name = n
      ? translate('gemeindeAppPrint.trayN', { n })
      : known[tray.source] ? translate(`gemeindeAppPrint.${known[tray.source]}`) : (tray.name || tray.source);
    return [name, tray.media_size?.toUpperCase()].filter(Boolean).join(' · ');
  }

  async print(): Promise<void> {
    const printer = this.printer;
    const option = this.item.options.find(o => o.id === this.optionId);
    if (!printer || !option || this.sending) { return; }
    this.sending = true;
    try {
      const blob = await option.build();
      const error = blob
        ? await this.service.print(blob, this.item.title, {
          printerId: printer.id,
          copies: this.copies,
          duplex: printer.supports_duplex && this.duplex,
          color: printer.color_allowed && this.color,
          pages: this.pages,
          mediaSource: this.tray || null,
        }, printer)
        : translate('gemeindeAppPrint.failed');
      if (error) {
        Utils.showToast(error, 'danger');
        return;
      }
      Utils.showToast(translate('gemeindeAppPrint.sent', { name: printer.name }), 'success');
      await this.modalController.dismiss(null, 'sent');
    } catch (err) {
      console.error('Printing through the Gemeinde App failed:', err);
      Utils.showToast(translate('gemeindeAppPrint.failed'), 'danger');
    } finally {
      this.sending = false;
    }
  }

  otherPrinter(): void {
    void this.modalController.dismiss(null, 'other');
  }

  dismiss(): void {
    void this.modalController.dismiss(null, 'cancel');
  }
}
