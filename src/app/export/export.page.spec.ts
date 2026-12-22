import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ModalController, AlertController } from '@ionic/angular/lazy';

import { ExportPage } from './export.page';
import { DbService } from '../services/db.service';
import { GemeindeAppPrintService } from '../services/gemeinde-app-print/gemeinde-app-print.service';
import { PrintService } from '../services/print/print.service';
import { Utils } from '../utilities/Utils';
import { createDbServiceMock } from '../../testing/mocks/db-service.mock';
import { createModalControllerMock, createAlertControllerMock } from '../../testing/mocks/ionic.mock';

vi.mock('jspdf', () => ({
  jsPDF: class {
    autoTable() {}
    getNumberOfPages() { return 1; }
    output() { return new Blob(['pdf']); }
  },
}));
vi.mock('jspdf-autotable', () => ({}));

describe('ExportPage', () => {
  let component: ExportPage;
  let fixture: ComponentFixture<ExportPage>;

  const printBlob = vi.fn();

  beforeEach(async () => {
    printBlob.mockReset().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      declarations: [ExportPage],
      providers: [
        { provide: DbService, useValue: createDbServiceMock() },
        { provide: PrintService, useValue: { printBlob } },
        { provide: GemeindeAppPrintService, useValue: { printers: async () => [{ id: 'office' }] } },
        { provide: ModalController, useValue: createModalControllerMock() },
        { provide: AlertController, useValue: createAlertControllerMock() },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(ExportPage);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('prints the finished PDF instead of saving it, without the loading window on top', async () => {
    const loading = { present: vi.fn(), dismiss: vi.fn().mockResolvedValue(true) };
    vi.spyOn(Utils, 'getLoadingElement').mockResolvedValue(loading as any);
    vi.spyOn(Utils, 'buildTenantBranding').mockResolvedValue(undefined as any);
    vi.spyOn(Utils, 'addBrandingHeader').mockReturnValue(10);
    vi.spyOn(Utils, 'registerExportFont').mockResolvedValue(undefined as any);
    const save = vi.spyOn(Utils, 'downloadFileNative').mockResolvedValue(undefined as any);
    (component as any).db.getBrandingSource = () => ({});
    component.players = [{ id: 1, firstName: 'Anna', lastName: 'Muster' } as any];
    printBlob.mockImplementation(async () => { expect(loading.dismiss).toHaveBeenCalled(); });

    await component.export(true);
    expect(printBlob).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.pdf$/));
    expect(save).not.toHaveBeenCalled();

    printBlob.mockClear();
    await component.export();
    expect(save).toHaveBeenCalledTimes(1);
    expect(printBlob).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
