import { TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/lazy';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GemeindeAppPrintService, GemeindeAppPrinter } from '../../services/gemeinde-app-print/gemeinde-app-print.service';
import { GemeindeAppPrintComponent } from './gemeinde-app-print.component';

const printer = (id: string, more: Partial<GemeindeAppPrinter> = {}): GemeindeAppPrinter => ({
  id, favorite: false, name: id, site: 'speyer', location: 'Büro', supports_duplex: true, color_allowed: false, online: true,
  default_media_source: null, trays: [], anywhere: true, wifi_ssid: null, on_site_network: false, ...more,
});

describe('GemeindeAppPrintComponent', () => {
  const service = { print: vi.fn(), setFavorite: vi.fn() };
  const modal = { dismiss: vi.fn() };
  let component: GemeindeAppPrintComponent;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: GemeindeAppPrintService, useValue: service },
        { provide: ModalController, useValue: modal },
      ],
    });
    component = TestBed.runInInjectionContext(() => new GemeindeAppPrintComponent());
    component.item = { title: 'Noten', options: [{ id: 'pdf', label: 'PDF', build: async () => new Blob(['x']) }] };
  });

  it('starts with the favourite, collapsed to this one printer', () => {
    component.printers = [printer('a'), printer('b', { favorite: true })];
    component.ngOnInit();
    expect(component.printerId).toBe('b');
    expect(component.visiblePrinters.map(p => p.id)).toEqual(['b']);
  });

  it('never sends colour to a printer without it, and closes after sending', async () => {
    service.print.mockResolvedValue(null);
    component.printers = [printer('a')];
    component.ngOnInit();
    component.color = true;
    component.duplex = true;
    component.changeCopies(2);
    await component.print();
    expect(service.print.mock.calls[0][2]).toEqual({ printerId: 'a', copies: 3, duplex: true, color: false, pages: '', mediaSource: null });
    expect(modal.dismiss).toHaveBeenCalledWith(null, 'sent');
  });

  it('stays open when printing failed', async () => {
    service.print.mockResolvedValue('Nur vor Ort');
    component.printers = [printer('a')];
    component.ngOnInit();
    await component.print();
    expect(modal.dismiss).not.toHaveBeenCalled();
    expect(component.sending).toBe(false);
  });

  it('puts the star back when the favourite could not be saved', async () => {
    service.setFavorite.mockResolvedValue('Fehler');
    component.printers = [printer('a'), printer('b')];
    component.ngOnInit();
    await component.toggleFavorite(new Event('click'), component.printers[0]);
    expect(component.printers.some(p => p.favorite)).toBe(false);
  });
});
