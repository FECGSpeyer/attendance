import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  inserts: [] as { table: string; values: unknown; headers: Record<string, string> }[],
}));

vi.mock('../base/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      insert: (values: unknown) => {
        const entry = { table, values, headers: {} as Record<string, string> };
        state.inserts.push(entry);
        const query = {
          setHeader: (name: string, value: string) => { entry.headers[name] = value; return query; },
          then: (resolve: (r: { error: null }) => unknown) => resolve({ error: null }),
        };
        return query;
      },
    }),
  },
}));

vi.mock('@jsverse/transloco', () => ({ translate: (key: string) => key }));

import { UserRegistrationService } from './user-registration.service';
import { Role } from '../../utilities/constants';

describe('UserRegistrationService.addUserToTenant', () => {
  const svc = new UserRegistrationService();

  beforeEach(() => {
    state.inserts.length = 0;
  });

  it('proves a sign-up by link with the x-register-id header', async () => {
    await svc.addUserToTenant('u1', Role.APPLICANT, 'a@b.de', 3, 'link-id');
    expect(state.inserts).toEqual([{
      table: 'tenantUsers',
      values: { userId: 'u1', role: Role.APPLICANT, tenantId: 3, email: 'a@b.de' },
      headers: { 'x-register-id': 'link-id' },
    }]);
  });

  it('sends no header when a lead adds someone', async () => {
    await svc.addUserToTenant('u1', Role.PLAYER, 'a@b.de', 3);
    expect(state.inserts[0].headers).toEqual({});
  });
});
