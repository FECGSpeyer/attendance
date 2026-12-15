# T10c: Audit of the Edge Functions (supabase/functions)

As of 15.12.2026 (PR "T10c"). Scope: every function under
`supabase/functions/`, except `quick-processor` and `attendix-bot` (already done in #8).

The VPS gateway (`verify_jwt`) lets every valid JWT through. **The anon key is a valid
JWT and ships in every app bundle**, so "needs a JWT" means nothing unless the function
checks a user session itself (`auth.getUser`), a secret, or a signature. Functions with
`verify_jwt = false` (config.toml) can be called without any key.

## Fixed in this PR (critical/high)

| Function | Finding | Fix |
|---|---|---|
| send-ad-hoc-reminder | No caller check: with the anon key anyone could send push, Telegram and e-mails with their own title/text for any tenant. The Termin was read by id only, so `tenantId` A plus a Termin of tenant B mailed B's attendees. Sender text went into the mail HTML unescaped. | User JWT (Auth server), role in exactly this tenant (Admin/Verantwortlicher/Stimmführer-Helfer, Helfer only for one person), Termin and type by id AND tenantId, attendees only from that tenant, mail HTML escaped, subject without line breaks, no error details in answers. Also: the main group exclusion read a table `groups` that does not exist (now `instruments`), recipient queries paged/chunked. |
| send-document, send-photo | Open Telegram relay: with the anon key, any file/URL/text to any `chat_id` through @attendix_bot (spam/phishing under our bot's name). | User JWT, `chat_id` must equal the caller's own `notifications.telegram_chat_id`, http(s) URLs only (`_shared/telegram-relay.ts`). |
| new-registration-notifier | With the anon key, arbitrary name/phone/text as push and Telegram (Markdown) to the Admins/Verantwortlichen of any tenant. | Only `record.id` + `record.tenantId` are used; the person is read again (id AND tenantId, `self_register`, created in the last 15 minutes, not archived) and the texts come from the database. Group read with tenantId. |
| send-attendance-reminders | Cron function callable with the anon key; every call inside the 5-minute window sends the reminders again (push/Telegram spam to all attendees). | Only `x-cron-secret` (`CRON_SECRET`) or the service role (`_shared/caller.ts` → `checkCronCaller`). SQL for the cron job: `supabase/sql/cron_secret.sql`. |
| Archived people (player.left) | Leader notifications started from `tenantUsers` without the archived check: attendance-response (manager notices), new-registration-notifier, evaluate-critical-rules, send-auto-messages (copies to leaders), live-activity-tick (live plan to members/leaders, also leaked the plan to departed members). | `_shared/archived.ts` (`dropArchived`, same rule as quick-processor: a `left` row and no active row in that tenant). |
| synonyms-gpt | No user/membership/budget check before the OpenAI call (anon key = unlimited OpenAI cost). | User JWT, a group-editing role (in the given tenant when the app sends `tenantId`), limits 30/h and 200/day per account, 100/h per tenant (`edge_rate_take`, `supabase/sql/edge_rate_limit.sql`). **Not live yet:** the VPS deploy script skips `synonyms-gpt` from this repo; the live version comes from FECGSpeyer/attendix and must be ported there (see PR). |
| ota-cleanup | With the anon key `{dryRun:false, keep:1}` deleted every rollback bundle except the live one. | `keep` override only with the service role key; everyone else (including the cron job) keeps 10. |
| fecg-bridge | Songs (Beamer files) and groups read by id only; `.limit(5000)` silently returned at most 1000 rows (persons list, duplicate check of `create_person`, statuses of a Termin). | Songs/groups filtered by the org's tenants, reads paged (`_shared/paging.ts`) and chunked. |

## Not fixed (needs a decision) – High

| Function | Finding | Suggestion |
|---|---|---|
| ical-tenant (`verify_jwt = false`) | `?tenantId=<n>` returns every non-archived Termin of any tenant (date, time, place, plan, type info), `&personId=<n>` also the status of that person. Both ids are guessable integers, so all calendars can be enumerated without any key. | Feed URLs with a random token per tenant/person (e.g. `ical_tokens` table, `?t=<token>`), old links answered for a transition period with a re-subscribe notice (as for the supabase.co move). Changes both apps and every existing subscription, so not in this PR. |

## Medium

| Function | Finding | Suggestion |
|---|---|---|
| send-telegram-on-feedback, send-telegram-on-question | Callable with the anon key: any text (Markdown) to the developer's Telegram chat (63117481). Called by database webhooks. | Webhook with a secret header (as `x-cron-secret`) and check it; or read the row by id as in new-registration-notifier. |
| evaluate-critical-rules | Callable with the anon key and by any signed-in user (the Ionic settings page calls it with the user JWT) for all tenants at once. New-critical notices are deduplicated by `isCritical`, so the effect is load and earlier evaluation. | User calls: only Admin/Verantwortlicher and only their tenant; cron: `x-cron-secret`. |
| send-checklist-reminders, send-duty-reminders, send-task-reminders, send-auto-messages, live-activity-tick | Cron functions callable with the anon key. They remember what was sent (`remindersSent`, `duty_reminder_sent`, `reminder_sent`, `auto_message_runs`, `live_activity_sent`), so a repeated call sends nothing new; parallel calls can race and send twice. | Add them to `checkCronCaller` and to `v_functions` in `supabase/sql/cron_secret.sql` (same deploy order). |
| ota-cleanup | Still callable with the anon key (`dryRun:false` with the default keep of 10, the same as the weekly cron run). | `x-cron-secret` once the cron job sends it. |
| duty-notify | Any member of the tenant (also Beobachter/Bewerber) can trigger `understaffed` as often as they like: push/Telegram to all stand-ins each time. | Cooldown per Termin (e.g. `duty_alert_sent_at` younger than 1 h → skip) and roles without 3/7. |
| team-notify | `protocol_published` deletes `body.pdfUrl` from the `attendances` bucket when it is under `protocols/`, without checking that it belongs to the caller's tenant/Termin. Admins of one tenant can delete another tenant's protocol PDF (only kept for the delivery). | Path with tenant and attendance id, compare before removing. |
| attendix-user | Any Admin/Verantwortlicher of any tenant (tenants can be created freely) can create accounts for arbitrary e-mail addresses (mail "set your password") and learns the user id of existing accounts (`register` answers `{ user: { id } }`); inform/approve/reject mails to any address. | Limit per tenant/day, no id for existing accounts, only addresses of persons in that tenant for inform/approve/reject. |
| send-ad-hoc-reminder | No rate limit; a leader can send many reminders in a row (push + e-mail to the whole tenant). | `edge_rate_take` per sender and Termin (e.g. 5/h). |
| Flutter (attendix) send-document / send-photo | The Flutter app sends `tenantUsers.telegram_chat_id` as `chat_id`, Ionic and the bot use `notifications.telegram_chat_id`. If the two differ, the new check refuses the send (403). | Flutter: read the chat id from `notifications` (as `TelegramService` does for the settings). |

## Low

| Function | Finding |
|---|---|
| send-ad-hoc-reminder | Stimmführer-Helfer / Helfer without "alle Gruppen" may remind persons of other groups of their tenant (the apps filter the list, the function does not). |
| new-registration-notifier | Within the 15-minute window the notice for a real new registration can be triggered again (texts from the database, so no spoofing). |
| live-activity-token | Unauthenticated by design (iOS wakes the app without a session); needs the device's push-to-start token, which only the device and the database know. |
| teams-sso | `msoid` is the Entra `oid` without the tenant id (`tid`); fine as long as oids stay unique across Entra tenants (GUIDs). |
| gemeinde-app-chat | Passes `chatId/attendanceId/url/name/contentType/text` from the body to the Gemeinde App unvalidated (signed, the Gemeinde App checks them). |
| send-message, team-notify, duty-notify, attendance-response, send-auto-messages (preview), delete-account, resend-webhook (Svix signature), ical-org-plans (random `public_plan_key`), fecg-bridge (org key hash) | Caller, tenant and role checks present; no finding beyond the ones above. |

## Callers without a user session (who uses the anon key)

- pg_cron jobs (vault `anon_key`): send-attendance-reminders (now with `x-cron-secret`), send-checklist-reminders, send-duty-reminders, send-task-reminders, send-auto-messages, live-activity-tick, ota-cleanup, evaluate-critical-rules (daily).
- Database webhooks: new-registration-notifier, send-telegram-on-feedback, send-telegram-on-question.
- Without any key (`verify_jwt = false`): attendix-bot, fecg-bridge, ical-tenant, ical-org-plans.
