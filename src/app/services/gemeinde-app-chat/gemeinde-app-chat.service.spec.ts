import { Role } from '../../utilities/constants';
import { Organisation } from '../../utilities/interfaces';
import { canSendToGemeindeApp } from './gemeinde-app-chat.service';

const org = (extra: Partial<Organisation> = {}): Organisation => ({ name: 'FECG Speyer', fecg_link_enabled: true, ...extra } as Organisation);

describe('canSendToGemeindeApp', () => {
  it('lets leaders of a linked organisation send', () => {
    for (const role of [Role.ADMIN, Role.RESPONSIBLE, Role.HELPER, Role.VOICE_LEADER, Role.VOICE_LEADER_HELPER]) {
      expect(canSendToGemeindeApp(org(), role)).toBe(true);
    }
  });

  it('is off for members, viewers and parents', () => {
    for (const role of [Role.PLAYER, Role.VIEWER, Role.PARENT, Role.APPLICANT, Role.NONE]) {
      expect(canSendToGemeindeApp(org(), role)).toBe(false);
    }
  });

  it('is off without the link or without a role', () => {
    expect(canSendToGemeindeApp(org({ fecg_link_enabled: false }), Role.ADMIN)).toBe(false);
    expect(canSendToGemeindeApp(null, Role.ADMIN)).toBe(false);
    expect(canSendToGemeindeApp(org(), undefined)).toBe(false);
  });
});
