import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { AlertController } from '@ionic/angular/lazy';

import { GeneralPage } from './general.page';
import { DbService } from 'src/app/services/db.service';
import { createDbServiceMock } from '../../../testing/mocks/db-service.mock';
import { Role } from 'src/app/utilities/constants';
import { createAlertControllerMock } from '../../../testing/mocks/ionic.mock';

describe('GeneralPage', () => {
  let component: GeneralPage;
  let fixture: ComponentFixture<GeneralPage>;
  let dbServiceMock: ReturnType<typeof createDbServiceMock>;

  beforeEach(async () => {
    dbServiceMock = createDbServiceMock();

    await TestBed.configureTestingModule({
      declarations: [GeneralPage],
      providers: [
        { provide: DbService, useValue: dbServiceMock },
        { provide: AlertController, useValue: createAlertControllerMock() },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(GeneralPage);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should have holiday states defined', () => {
    expect(component.holidayStates.length).toBeGreaterThan(0);
  });

  describe('registration link', () => {
    const LINK = '0b1f6a52-3c1d-4c0e-9a8e-2f7d5f0c1a2b';
    const update = () => (component as any).registrationUpdate();

    const load = async (result: string | null | Error) => {
      (dbServiceMock as any).getTenantRegisterId = result instanceof Error
        ? vi.fn().mockRejectedValue(result)
        : vi.fn().mockResolvedValue(result);
      (component as any).originalState = (component as any).getCurrentStateJson();
      await component.loadRegisterId();
    };

    it('follows the stored link and stays saved', async () => {
      await load(LINK);
      expect(component.registerIdState).toBe('loaded');
      expect(component.registerAllowed).toBe(true);
      expect(component.getRegisterLink()).toBe(`https://attendix.de/register/${LINK}`);
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('keeps the link when saving with registration on', async () => {
      await load(LINK);
      expect(update()).not.toHaveProperty('register_id');
      expect(update()).toMatchObject({ registration_fields: component.selectedRegisterFields });
    });

    it('creates a link only when switching registration on', async () => {
      await load(null);
      expect(component.registerAllowed).toBe(false);
      expect(update()).not.toHaveProperty('register_id');
      component.registerAllowed = true;
      expect(update().register_id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('removes the link only when switching registration off', async () => {
      await load(LINK);
      component.registerAllowed = false;
      expect(update()).toEqual({ auto_approve_registrations: false, registration_fields: [], register_id: null });
    });

    it('leaves the link and its settings untouched when it could not be read', async () => {
      await load(new Error('offline'));
      expect(component.registerIdState).toBe('failed');
      expect(update()).toEqual({});
    });

    it('does not count the loaded link as an unsaved change', async () => {
      (component as any).originalState = (component as any).getCurrentStateJson();
      component.longName = 'changed';
      (dbServiceMock as any).getTenantRegisterId = vi.fn().mockResolvedValue(LINK);
      await component.loadRegisterId();
      component.longName = (JSON.parse((component as any).originalState)).longName;
      expect(component.hasUnsavedChanges()).toBe(false);
    });
    it('leaves the registration settings untouched while registration stays off', async () => {
      await load(null);
      component.autoApproveRegistrations = true;
      expect(update()).toEqual({});
    });

    it('does not read the link for other roles', async () => {
      dbServiceMock.tenantUser.set({ ...dbServiceMock.tenantUser(), role: Role.VIEWER });
      await load(LINK);
      expect((dbServiceMock as any).getTenantRegisterId).not.toHaveBeenCalled();
      expect(component.registerId).toBeNull();
      expect(update()).toEqual({});
    });

    it('drops a link answer that arrives after a group switch', async () => {
      let resolve!: (v: string) => void;
      (dbServiceMock as any).getTenantRegisterId = vi.fn(() => new Promise<string>(r => { resolve = r; }));
      const pending = component.loadRegisterId();
      dbServiceMock.tenant.set({ ...dbServiceMock.tenant(), id: 999 });
      resolve(LINK);
      await pending;
      expect(component.registerId).toBeNull();
      expect(component.registerIdState).not.toBe('loaded');
      expect(component.getRegisterLink()).toBe('');
      expect(update()).toEqual({});
    });

    it('neither shows nor saves the link of the previous group after a switch', async () => {
      await load(LINK);
      dbServiceMock.tenant.set({ ...dbServiceMock.tenant(), id: 999 });
      const writeText = vi.fn();
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      component.copyRegisterLink();
      vi.unstubAllGlobals();
      expect(writeText).not.toHaveBeenCalled();
      expect(component.getRegisterLink()).toBe('');
      component.registerAllowed = false;
      expect(update()).toEqual({});
    });

    it('refills the form and reads the link again when the group changes', async () => {
      const first = { ...dbServiceMock.tenant(), id: 1, longName: 'Erste Gruppe' };
      dbServiceMock.tenant.set(first);
      (dbServiceMock as any).getCurrentAttDate = vi.fn().mockReturnValue(new Date().toISOString());
      (dbServiceMock as any).getTenantRegisterId = vi.fn().mockResolvedValue(LINK);
      await component.ngOnInit();
      expect(component.longName).toBe('Erste Gruppe');

      const OTHER = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
      (dbServiceMock as any).getTenantRegisterId = vi.fn().mockResolvedValue(OTHER);
      dbServiceMock.tenant.set({ ...first, id: 2, longName: 'Zweite Gruppe' });
      TestBed.tick();
      await vi.waitFor(() => expect(component.registerId).toBe(OTHER));
      expect(component.longName).toBe('Zweite Gruppe');
      expect(component.getRegisterLink()).toBe(`https://attendix.de/register/${OTHER}`);
      expect(component.hasUnsavedChanges()).toBe(false);
    });
  });
});
