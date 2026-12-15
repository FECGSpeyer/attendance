-- ============================================
-- Database triggers → Edge Functions with the internal secret header.
--
-- private.notify_edge_function (triggers new_user on player, new_feedback,
-- new_question) now also sends x-cron-secret (vault secret `cron_secret`,
-- the same value as the Function secret CRON_SECRET). new-registration-notifier
-- refuses calls without it (_shared/caller.ts → checkCronCaller); the other
-- two functions ignore the extra header.
--
-- ORDER (see the PR): after the vault secret cron_secret exists, BEFORE the
-- merge. The functions running now ignore the header, so nothing changes
-- until the merge. Idempotent. Contains no secret.
--
-- Back: run the previous definition from FECGSpeyer/attendix-db
-- (schema/20_functions_early.sql, private.notify_edge_function) – only after
-- the functions were reverted.
-- ============================================

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets
                 where name = 'cron_secret' and length(decrypted_secret) >= 16) then
    raise exception 'vault secret cron_secret is missing or shorter than 16 characters – create it first';
  end if;
end $$;

CREATE OR REPLACE FUNCTION private.notify_edge_function()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_url text;
  v_key text;
  v_secret text;
  v_headers jsonb;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'anon_key';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_key is null then
    raise warning 'notify_edge_function(%): Adresse oder Schlüssel fehlt im Tresor', tg_argv[0];
    return new;
  end if;
  v_headers := jsonb_build_object('Content-type', 'application/json', 'Authorization', 'Bearer ' || v_key);
  if v_secret is not null then
    v_headers := v_headers || jsonb_build_object('x-cron-secret', v_secret);
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/' || tg_argv[0],
    body := jsonb_build_object(
      'old_record', null,
      'record', to_jsonb(new),
      'type', tg_op,
      'table', tg_table_name,
      'schema', tg_table_schema),
    params := '{}'::jsonb,
    headers := v_headers,
    timeout_milliseconds := 5000);
  return new;
exception when others then
  raise warning 'notify_edge_function(%) fehlgeschlagen: %', tg_argv[0], sqlerrm;
  return new;
end $function$
;

revoke all on function private.notify_edge_function() from public, anon, authenticated, service_role;
grant execute on function private.notify_edge_function() to postgres;

-- Check (expect true): the definition reads the secret.
select pg_get_functiondef('private.notify_edge_function()'::regprocedure) ilike '%x-cron-secret%' as sends_secret;
