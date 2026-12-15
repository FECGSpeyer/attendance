import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Call { op: string; args: unknown[] }

const state = vi.hoisted(() => ({
  calls: [] as Call[],
  rpc: { data: null as unknown, error: null as unknown },
  rows: { data: null as unknown, error: null as unknown },
}));

vi.mock('../base/supabase', () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'order']) {
      b[op] = (...args: unknown[]) => { state.calls.push({ op: `${table}.${op}`, args }); return b; };
    }
    b.then = (resolve: (r: unknown) => unknown) => resolve(state.rows);
    return b;
  };
  return {
    supabase: {
      from: (table: string) => builder(table),
      rpc: async (fn: string, args: unknown) => {
        state.calls.push({ op: `rpc.${fn}`, args: [args] });
        return state.rpc;
      },
    },
  };
});

vi.mock('@jsverse/transloco', () => ({ translate: (key: string) => key }));

import { TestBed } from '@angular/core/testing';
import { GroupService } from './group.service';
import { TrackingService } from '../tracking/tracking.service';

const LINK = '0b1f6a52-3c1d-4c0e-9a8e-2f7d5f0c1a2b';

describe('GroupService.getRegisterGroups', () => {
  let svc: GroupService;

  beforeEach(() => {
    state.calls.length = 0;
    state.rpc = { data: null, error: null };
    state.rows = { data: null, error: null };
    TestBed.configureTestingModule({ providers: [{ provide: TrackingService, useValue: { track: vi.fn() } }] });
    svc = TestBed.inject(GroupService);
  });

  it('reads the groups of the link through public_register_groups', async () => {
    state.rpc = { data: [{ id: 1, name: 'Sopran' }, { id: 2, name: 'Alt' }], error: null };
    expect(await svc.getRegisterGroups(` ${LINK}`, 3)).toEqual([{ id: 1, name: 'Sopran' }, { id: 2, name: 'Alt' }]);
    expect(state.calls).toEqual([{ op: 'rpc.public_register_groups', args: [{ p_register_id: LINK }] }]);
  });

  it('falls back to id, name and maingroup while the function is missing, without main groups', async () => {
    state.rpc = { data: null, error: { code: 'PGRST202' } };
    state.rows = { data: [{ id: 1, name: 'Haupt', maingroup: true }, { id: 2, name: 'Tenor', maingroup: null }], error: null };
    expect(await svc.getRegisterGroups(LINK, 3)).toEqual([{ id: 2, name: 'Tenor' }]);
    expect(state.calls[1]).toEqual({ op: 'instruments.select', args: ['id, name, maingroup'] });
    expect(state.calls[2]).toEqual({ op: 'instruments.eq', args: ['tenantId', 3] });
  });

  it('returns no groups instead of throwing when they cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    state.rpc = { data: null, error: { code: '42501', message: 'denied' } };
    expect(await svc.getRegisterGroups(LINK, 3)).toEqual([]);
    state.rpc = { data: null, error: { code: 'PGRST202' } };
    state.rows = { data: null, error: { message: 'Failed to fetch' } };
    expect(await svc.getRegisterGroups(LINK, 3)).toEqual([]);
  });
});
