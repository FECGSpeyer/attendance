/**
 * Benachrichtigungen je Gruppe (notifications.tenant_settings).
 *
 * Shape: { "<tenantId>": { "<topic>": true|false, … }, … }. A topic a group
 * has no own value for follows the general column of the same name
 * (reminders, messages, duties, birthdays, tasks, checklist, signouts,
 * signins, registrations, criticals). Older app versions only write the
 * general columns.
 *
 * The column may be missing on a database without the migration
 * (supabase/sql/notification_tenant_settings.sql in the Flutter repo), so
 * callers select `*` instead of naming `tenant_settings`.
 */

export type NotificationTopic =
  | 'reminders'
  | 'messages'
  | 'duties'
  | 'birthdays'
  | 'tasks'
  | 'checklist'
  | 'signouts'
  | 'signins'
  | 'registrations'
  | 'criticals';

/** The own value of [topic] in group [tenantId], or undefined. */
export function topicOverride(
  settings: unknown,
  tenantId: number | string,
  topic: NotificationTopic,
): boolean | undefined {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return undefined;
  const group = (settings as Record<string, unknown>)[String(Number(tenantId))];
  if (!group || typeof group !== 'object' || Array.isArray(group)) return undefined;
  const value = (group as Record<string, unknown>)[topic];
  return typeof value === 'boolean' ? value : undefined;
}

/**
 * Whether [config] wants [topic] from group [tenantId]: the group's own value,
 * else [general] (the caller's rule for the general column, e.g.
 * `c.tasks !== false` or `c.reminders === true`).
 */
export function wantsTopic(
  config: object,
  tenantId: number | string,
  topic: NotificationTopic,
  general: boolean,
): boolean {
  const settings = (config as { tenant_settings?: unknown }).tenant_settings;
  return topicOverride(settings, tenantId, topic) ?? general;
}
