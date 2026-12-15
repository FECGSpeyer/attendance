import { describe, it, expect } from 'vitest';
import { Role } from './constants';
import { canPostTelegramCard, parseTelegramLinkUrl } from './telegram-link';

describe('telegram-link', () => {
  const token = 'l' + 'A'.repeat(42) + '_';

  it('accepts the one-time link of the bot', () => {
    expect(parseTelegramLinkUrl({ url: `https://t.me/attendix_bot?start=${token}` }))
      .toBe(`https://t.me/attendix_bot?start=${token}`);
  });

  it('returns a self-built canonical link, not the raw URL of the answer', () => {
    const canonical = `https://t.me/attendix_bot?start=${token}`;
    expect(parseTelegramLinkUrl({ url: `https://T.ME/attendix_bot?start=${token}` })).toBe(canonical);
    expect(parseTelegramLinkUrl({ url: `https://t.me:443/attendix_bot?start=${token}` })).toBe(canonical);
    expect(parseTelegramLinkUrl({ url: `https://t.me/attendix_bot?start=${token}`, extra: 'x' })).toBe(canonical);
  });

  it('refuses old user id links and other hosts or bots', () => {
    expect(parseTelegramLinkUrl({ url: 'https://t.me/attendix_bot?start=3f1c2a8e-0000-4000-8000-000000000000' })).toBeNull();
    expect(parseTelegramLinkUrl({ url: `https://evil.example/attendix_bot?start=${token}` })).toBeNull();
    expect(parseTelegramLinkUrl({ url: `http://t.me/attendix_bot?start=${token}` })).toBeNull();
    expect(parseTelegramLinkUrl({ url: `https://t.me/other_bot?start=${token}` })).toBeNull();
    expect(parseTelegramLinkUrl({ url: `https://t.me/attendix_bot?start=${token}&x=1` })).toBeNull();
    expect(parseTelegramLinkUrl({ url: `https://t.me/attendix_bot?start=${token}#a` })).toBeNull();
    expect(parseTelegramLinkUrl({ url: 'nonsense' })).toBeNull();
    expect(parseTelegramLinkUrl(null)).toBeNull();
    expect(parseTelegramLinkUrl({ error: 'rate_limited' })).toBeNull();
  });

  it('allows the card only for the roles the bot accepts', () => {
    expect(canPostTelegramCard(Role.ADMIN)).toBe(true);
    expect(canPostTelegramCard(Role.RESPONSIBLE)).toBe(true);
    expect(canPostTelegramCard(Role.VOICE_LEADER_HELPER)).toBe(true);
    for (const role of [Role.PLAYER, Role.VIEWER, Role.HELPER, Role.PARENT, Role.APPLICANT, Role.VOICE_LEADER, Role.NONE]) {
      expect(canPostTelegramCard(role)).toBe(false);
    }
    expect(canPostTelegramCard(undefined)).toBe(false);
  });
});
