-- ============================================
-- Push to developer@attendix.de for every new tenant (Instanz).
--
-- After a row is inserted into public.tenants, the trigger calls the Edge
-- Function new-tenant-notifier with the new row and the auth user id of the
-- creator (auth.uid() of the inserting session, null for SQL/service role).
-- The function reads the tenant again, looks up the creator's name and sends
-- one push with instance name and creator name (no e-mail address).
--
-- Same pattern as private.notify_edge_function (notify_edge_function_secret.sql):
-- vault secrets project_url, anon_key and cron_secret, pg_net, errors only
-- raise a warning so creating a tenant never fails because of the push.
--
-- ORDER: after the function new-tenant-notifier is deployed (push on main).
-- Idempotent. Contains no secret.
--
-- Back:
--   drop trigger if exists new_tenant_notify on public.tenants;
--   drop function if exists private.notify_new_tenant();
-- ============================================

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets
                 where name = 'cron_secret' and length(decrypted_secret) >= 16) then
    raise exception 'vault secret cron_secret is missing or shorter than 16 characters – create it first';
  end if;
end $$;

CREATE OR REPLACE FUNCTION private.notify_new_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_url text;
  v_key text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'anon_key';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_key is null or v_secret is null then
    raise warning 'notify_new_tenant: Adresse, Schlüssel oder Secret fehlt im Tresor';
    return new;
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/new-tenant-notifier',
    body := jsonb_build_object(
      'record', jsonb_build_object('id', new.id),
      'creator', auth.uid()),
    params := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-type', 'application/json',
      'Authorization', 'Bearer ' || v_key,
      'x-cron-secret', v_secret),
    timeout_milliseconds := 5000);
  return new;
exception when others then
  raise warning 'notify_new_tenant fehlgeschlagen: %', sqlerrm;
  return new;
end $function$
;

revoke all on function private.notify_new_tenant() from public, anon, authenticated, service_role;
grant execute on function private.notify_new_tenant() to postgres;

drop trigger if exists new_tenant_notify on public.tenants;
create trigger new_tenant_notify
  after insert on public.tenants
  for each row execute function private.notify_new_tenant();

-- Check (expect 1 row): the trigger exists.
select tgname from pg_trigger where tgrelid = 'public.tenants'::regclass and tgname = 'new_tenant_notify';
