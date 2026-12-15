import { Role } from './constants';
import { canSendReminder, canSendSingleReminder } from './reminder-roles';

describe('reminder roles (same as send-ad-hoc-reminder on the server)', () => {
  it('whole Termin: Admin, Verantwortlicher, Stimmführer-Helfer', () => {
    expect([Role.ADMIN, Role.RESPONSIBLE, Role.VOICE_LEADER_HELPER].every(canSendReminder)).toBe(true);
    for (const role of [Role.PLAYER, Role.VIEWER, Role.HELPER, Role.PARENT, Role.APPLICANT, Role.VOICE_LEADER, Role.NONE]) {
      expect(canSendReminder(role), `role ${role}`).toBe(false);
    }
    expect(canSendReminder(undefined)).toBe(false);
  });

  it('one person: also Helfer, never Beobachter', () => {
    expect(canSendSingleReminder(Role.HELPER)).toBe(true);
    expect(canSendSingleReminder(Role.ADMIN)).toBe(true);
    expect(canSendSingleReminder(Role.VIEWER)).toBe(false);
    expect(canSendSingleReminder(Role.PLAYER)).toBe(false);
  });
});
