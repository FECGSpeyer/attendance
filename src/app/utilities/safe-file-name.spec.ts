import { describe, expect, it } from 'vitest';
import { Utils } from './Utils';

describe('Utils.safeFileName', () => {
  it('keeps normal export names', () => {
    expect(Utils.safeFileName('JCI_Anwesenheit_Stand_22.12.2026.pdf')).toBe('JCI_Anwesenheit_Stand_22.12.2026.pdf');
  });

  it('replaces slashes from Termin-Titeln and dates so no folder is expected', () => {
    expect(Utils.safeFileName('Probe 1/2_22_12_2026_Anwesenheit.xlsx')).toBe('Probe 1-2_22_12_2026_Anwesenheit.xlsx');
    expect(Utils.safeFileName('JCI_attendance_22/12/2026.pdf')).toBe('JCI_attendance_22-12-2026.pdf');
  });

  it('replaces other characters file systems reject', () => {
    expect(Utils.safeFileName('a:b*c?"d"<e>|f\\g.pdf')).toBe('a-b-c-d-e-f-g.pdf');
  });

  it('never returns an empty or hidden name', () => {
    expect(Utils.safeFileName('')).toBe('export');
    expect(Utils.safeFileName('..pdf')).toBe('pdf');
  });
});
