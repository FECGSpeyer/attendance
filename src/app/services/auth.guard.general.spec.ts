import { describe, expect, it, vi } from 'vitest';
import { AuthGuard } from './auth.guard';
import { Role } from '../utilities/constants';

function guardFor(role: Role) {
  const db = { checkToken: vi.fn().mockResolvedValue(undefined), tenantUser: () => ({ role }), canAccessFiles: () => false };
  return new AuthGuard(db as any, { navigateByUrl: vi.fn() } as any);
}

describe('AuthGuard: general settings', () => {
  const open = (role: Role, url = '/tabs/settings/general') => guardFor(role).canActivate(null as any, { url } as any);

  it('lets admins and Verantwortliche open the general settings', async () => {
    expect(await open(Role.ADMIN)).toBe(true);
    expect(await open(Role.RESPONSIBLE)).toBe(true);
    expect(await open(Role.ADMIN, '/tabs/settings/general?x=1')).toBe(true);
  });

  it('keeps every other role out, also read-only viewers', async () => {
    for (const role of [Role.VIEWER, Role.HELPER, Role.PLAYER, Role.VOICE_LEADER, Role.PARENT, Role.APPLICANT]) {
      expect(await open(role)).toBe(false);
    }
  });

  it('leaves the sub pages of the general settings as before', async () => {
    expect(await open(Role.VIEWER, '/tabs/settings/general/types')).toBe(true);
  });
});
