import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ActionSheetController, AlertController, ModalController, IonRouterOutlet } from '@ionic/angular/lazy';
import { Router } from '@angular/router';

import { SettingsPage } from './settings.page';
import { DbService } from 'src/app/services/db.service';
import { GemeindeAppPrintService } from 'src/app/services/gemeinde-app-print/gemeinde-app-print.service';
import { PrintService } from 'src/app/services/print/print.service';
import { Utils } from 'src/app/utilities/Utils';
import { createDbServiceMock } from '../../../testing/mocks/db-service.mock';
import {
  createAlertControllerMock,
  createModalControllerMock,
  createActionSheetControllerMock,
} from '../../../testing/mocks/ionic.mock';

describe('SettingsPage', () => {
  let component: SettingsPage;
  let fixture: ComponentFixture<SettingsPage>;
  let dbServiceMock: ReturnType<typeof createDbServiceMock>;

  const mockRouter = {
    navigate: vi.fn(),
    navigateByUrl: vi.fn(),
  };

  const mockRouterOutlet = {
    canGoBack: vi.fn().mockReturnValue(false),
    nativeEl: {},
  };

  let printers: { id: string }[] = [];
  const printBlob = vi.fn();

  beforeEach(async () => {
    printers = [];
    dbServiceMock = createDbServiceMock();

    await TestBed.configureTestingModule({
      declarations: [SettingsPage],
      providers: [
        { provide: DbService, useValue: dbServiceMock },
        { provide: ActionSheetController, useValue: createActionSheetControllerMock() },
        { provide: AlertController, useValue: createAlertControllerMock() },
        { provide: ModalController, useValue: createModalControllerMock() },
        { provide: PrintService, useValue: { printBlob } },
        { provide: GemeindeAppPrintService, useValue: { printers: async () => printers } },
        { provide: IonRouterOutlet, useValue: mockRouterOutlet },
        { provide: Router, useValue: mockRouter },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    })
      // Only the class is tested; the template needs far more of the database service.
      .overrideComponent(SettingsPage, { set: { template: '' } })
      .compileComponents();

    fixture = TestBed.createComponent(SettingsPage);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should initialize with empty arrays', () => {
    expect(component.leftPlayers).toEqual([]);
    expect(component.viewers).toEqual([]);
    expect(component.parents).toEqual([]);
    expect(component.admins).toEqual([]);
  });

  it('should have version defined', () => {
    expect(component.version).toBeDefined();
  });

  it('offers printing the certificates only with a church printer', async () => {
    const create = vi.spyOn(TestBed.inject(AlertController), 'create');
    const buttons = () => create.mock.lastCall![0]!.buttons as { text: string; handler?: (ids: number[]) => unknown }[];
    await component.generateVorkursCertificates();
    expect(buttons()).toHaveLength(2);

    printers = [{ id: 'office' }];
    await component.generateVorkursCertificates();
    expect(buttons()).toHaveLength(3);

    const loading = { present: vi.fn(), dismiss: vi.fn().mockResolvedValue(true) };
    vi.spyOn(Utils, 'getLoadingElement').mockResolvedValue(loading as any);
    vi.spyOn(Utils, 'generateVorkursCertificates').mockImplementation(async (_players, _city, deliver) => {
      await deliver!(new Blob(['x']), 'Urkunden.pdf');
    });
    (dbServiceMock as any).getPlayers = vi.fn().mockResolvedValue([{ id: 1, instrument: 5 }]);
    buttons()[2].handler!([5]);
    await vi.waitFor(() => expect(printBlob).toHaveBeenCalledWith(expect.any(Blob), 'Urkunden.pdf'));
    expect(loading.dismiss).toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
