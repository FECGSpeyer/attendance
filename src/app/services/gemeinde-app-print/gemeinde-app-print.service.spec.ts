import { describe, expect, it } from 'vitest';
import { GemeindeAppPrinter, GemeindeAppTray, mayPrintHere, preselectPrinter, suggestTray } from './gemeinde-app-print.service';

const printer = (id: string, more: Partial<GemeindeAppPrinter> = {}): GemeindeAppPrinter => ({
  id, favorite: false, name: id, site: 'speyer', location: '', supports_duplex: true, color_allowed: false, online: true,
  default_media_source: null, trays: [], anywhere: false, wifi_ssid: null, on_site_network: false, ...more,
});
const tray = (source: string, media_size: string | null, level: number | null = null): GemeindeAppTray => ({ source, name: null, level, media_size });

describe('Printing through the Gemeinde App', () => {
  it('selects the choice, then the favourite, then the only printer', () => {
    const a = printer('a');
    const b = printer('b', { favorite: true });
    expect(preselectPrinter([a, b], 'a')).toBe(a);
    expect(preselectPrinter([a, b], null)).toBe(b);
    expect(preselectPrinter([a], null)).toBe(a);
    expect(preselectPrinter([a, printer('c')], null)).toBeNull();
    expect(preselectPrinter([], 'a')).toBeNull();
  });

  it('prints away from the building only with the share "anywhere"', () => {
    expect(mayPrintHere(printer('a'))).toBe(false);
    expect(mayPrintHere(printer('a', { on_site_network: true }))).toBe(true);
    expect(mayPrintHere(printer('a', { anywhere: true }))).toBe(true);
  });

  it('takes the tray with the paper size of the file, but not an empty one', () => {
    const trays = [tray('tray-1', 'a4'), tray('tray-2', 'a3', 0), tray('tray-3', 'a3', 50)];
    expect(suggestTray('a3', trays)).toBe('tray-3');
    expect(suggestTray('a4', trays)).toBeNull();
    expect(suggestTray('a5', trays)).toBeNull();
    expect(suggestTray(null, trays)).toBeNull();
  });
});
