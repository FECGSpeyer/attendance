import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Call { op: string; args: unknown[] }

const state = vi.hoisted(() => ({
  calls: [] as Call[],
  rpc: new Map<string, { data: unknown; error: unknown }>(),
  rows: { data: null as unknown, error: null as unknown },
}));

vi.mock('../base/supabase', () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'in', 'order', 'match', 'update', 'insert']) {
      b[op] = (...args: unknown[]) => { state.calls.push({ op: `${table}.${op}`, args }); return b; };
    }
    b.maybeSingle = async () => state.rows;
    b.single = async () => state.rows;
    return b;
  };
  return {
    supabase: {
      from: (table: string) => builder(table),
      rpc: async (fn: string, args: unknown) => {
        state.calls.push({ op: `rpc.${fn}`, args: [args] });
        return state.rpc.get(fn) ?? { data: null, error: null };
      },
    },
  };
});

vi.mock('@jsverse/transloco', () => ({ translate: (key: string) => key }));

import { TenantService } from './tenant.service';
import { Role } from '../../utilities/constants';
import { REGISTER_TENANT_COLUMNS, TENANT_COLUMNS } from '../../utilities/register-link';

const LINK = '0b1f6a52-3c1d-4c0e-9a8e-2f7d5f0c1a2b';
const missing = { code: 'PGRST202', message: 'Could not find the function' };

describe('TenantService registration link', () => {
  const svc = new TenantService();

  beforeEach(() => {
    state.calls.length = 0;
    state.rpc.clear();
    state.rows = { data: null, error: null };
  });

  describe('getRegisterId', () => {
    it('reads the link through tenant_register_id', async () => {
      state.rpc.set('tenant_register_id', { data: ` ${LINK} `, error: null });
      expect(await svc.getRegisterId(7, Role.ADMIN)).toBe(LINK);
      expect(state.calls).toEqual([{ op: 'rpc.tenant_register_id', args: [{ p_tenant_id: 7 }] }]);
    });

    it('is null while registration is off or for other roles', async () => {
      state.rpc.set('tenant_register_id', { data: null, error: null });
      expect(await svc.getRegisterId(7, Role.ADMIN)).toBeNull();
    });

    it('falls back to the column while the function is missing', async () => {
      state.rpc.set('tenant_register_id', { data: null, error: missing });
      state.rows = { data: { register_id: LINK }, error: null };
      expect(await svc.getRegisterId(7, Role.ADMIN)).toBe(LINK);
      expect(state.calls.map(c => c.op)).toEqual(['rpc.tenant_register_id', 'tenants.select', 'tenants.eq']);
      expect(state.calls[1].args).toEqual(['register_id']);
    });

    it('throws on other errors instead of reporting "off"', async () => {
      state.rpc.set('tenant_register_id', { data: null, error: { code: '42501', message: 'denied' } });
      await expect(svc.getRegisterId(7, Role.ADMIN)).rejects.toMatchObject({ code: '42501' });
    });

    it('reads nothing for roles other than admins and Verantwortliche', async () => {
      state.rpc.set('tenant_register_id', { data: null, error: missing });
      state.rows = { data: { register_id: LINK }, error: null };
      for (const role of [Role.PLAYER, Role.VIEWER, Role.HELPER, Role.APPLICANT, undefined]) {
        expect(await svc.getRegisterId(7, role)).toBeNull();
      }
      expect(state.calls).toEqual([]);
      state.rpc.set('tenant_register_id', { data: LINK, error: null });
      expect(await svc.getRegisterId(7, Role.RESPONSIBLE)).toBe(LINK);
    });

    it('throws when the fallback fails', async () => {
      state.rpc.set('tenant_register_id', { data: null, error: { code: '42883' } });
      state.rows = { data: null, error: { code: '42501' } };
      await expect(svc.getRegisterId(7, Role.ADMIN)).rejects.toMatchObject({ code: '42501' });
    });
  });

  describe('getTenantByRegisterId', () => {
    const tenant = { id: 3, longName: 'Chor', registration_fields: ['birthDate'] };

    it('ignores a malformed link without asking the database', async () => {
      expect(await svc.getTenantByRegisterId('not-a-link')).toBeNull();
      expect(state.calls).toEqual([]);
    });

    it('reads the group through public_register_tenant and keeps the link', async () => {
      state.rpc.set('public_register_tenant', { data: tenant, error: null });
      expect(await svc.getTenantByRegisterId(` ${LINK}`)).toEqual({ ...tenant, register_id: LINK });
      expect(state.calls).toEqual([{ op: 'rpc.public_register_tenant', args: [{ p_register_id: LINK }] }]);
    });

    it('is null for an unknown link', async () => {
      state.rpc.set('public_register_tenant', { data: null, error: null });
      expect(await svc.getTenantByRegisterId(LINK)).toBeNull();
    });

    it('throws instead of reporting an invalid link when the check fails', async () => {
      state.rpc.set('public_register_tenant', { data: null, error: { message: 'Failed to fetch' } });
      await expect(svc.getTenantByRegisterId(LINK)).rejects.toMatchObject({ message: 'Failed to fetch' });
      state.rpc.set('public_register_tenant', { data: null, error: missing });
      state.rows = { data: null, error: { message: 'Failed to fetch' } };
      await expect(svc.getTenantByRegisterId(LINK)).rejects.toMatchObject({ message: 'Failed to fetch' });
    });

    it('falls back to the same columns while the function is missing', async () => {
      state.rpc.set('public_register_tenant', { data: null, error: missing });
      state.rows = { data: tenant, error: null };
      expect(await svc.getTenantByRegisterId(LINK)).toEqual({ ...tenant, register_id: LINK });
      expect(state.calls.slice(1)).toEqual([
        { op: 'tenants.select', args: [REGISTER_TENANT_COLUMNS] },
        { op: 'tenants.eq', args: ['register_id', LINK] },
      ]);
    });
  });

  describe('tenant rows', () => {
    it('loads and saves tenants with the fixed column list', async () => {
      state.rows = { data: { id: 1 }, error: null };
      await svc.getTenantById(1);
      await svc.updateTenantData({ longName: 'x' }, 1);
      await svc.getTenantBySongSharingId('s');
      const selects = state.calls.filter(c => c.op === 'tenants.select').map(c => c.args);
      expect(selects).toEqual([[TENANT_COLUMNS], [TENANT_COLUMNS], [TENANT_COLUMNS]]);
    });
  });
});
