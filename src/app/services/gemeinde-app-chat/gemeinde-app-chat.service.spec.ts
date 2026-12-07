import { Role } from '../../utilities/constants';
import { Organisation } from '../../utilities/interfaces';
import { canSendToGemeindeApp, formatConnectCode, preselectChat } from './gemeinde-app-chat.service';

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

describe('preselectChat', () => {
  const chats = [{ id: 'a', title: 'Alle' }, { id: 'v', title: 'Verantwortliche' }];

  it('keeps the last chat used in this group', () => {
    expect(preselectChat(chats, 'v')).toBe('v');
  });

  it('falls back to the first chat when the last one is gone or unknown', () => {
    expect(preselectChat(chats, 'weg')).toBe('a');
    expect(preselectChat(chats, null)).toBe('a');
  });

  it('is null without chats', () => {
    expect(preselectChat([], 'a')).toBeNull();
  });
});

describe('formatConnectCode', () => {
  it('splits the 6 digits for reading', () => {
    expect(formatConnectCode('482917')).toBe('482 917');
    expect(formatConnectCode('012345')).toBe('012 345');
  });

  it('leaves anything else as digits', () => {
    expect(formatConnectCode('')).toBe('');
    expect(formatConnectCode(null)).toBe('');
    expect(formatConnectCode('12a3')).toBe('123');
  });
});
