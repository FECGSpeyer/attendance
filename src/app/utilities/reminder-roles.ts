import { Role } from './constants';

/**
 * Who may send a reminder for a whole Termin: Admin, Verantwortlicher and
 * Stimmführer-Helfer. Same list as the server
 * (supabase/functions/send-ad-hoc-reminder/guard.ts, SEND_ROLES).
 */
export function canSendReminder(role: Role | number | null | undefined): boolean {
  return [Role.ADMIN, Role.RESPONSIBLE, Role.VOICE_LEADER_HELPER].includes(Number(role));
}

/** Reminder for one person: additionally Helfer (server: SINGLE_PERSON_ROLES). */
export function canSendSingleReminder(role: Role | number | null | undefined): boolean {
  return canSendReminder(role) || Number(role) === Role.HELPER;
}
