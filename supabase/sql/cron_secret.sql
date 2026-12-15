-- ============================================
-- Cron secret for Edge Functions that only cron jobs may call
-- (supabase/functions/_shared/caller.ts → checkCronCaller).
--
-- First user: send-attendance-reminders. It sends a reminder for every call
-- inside its 5-minute window, so a call with the anon key (which every app
-- bundle contains) sent the reminders again. The new version refuses every
-- call without the header x-cron-secret (or the service role key).
--
-- ORDER (see the PR):
--   1. Function secret CRON_SECRET in the functions env (.env + compose) and
--      `docker compose up -d --force-recreate functions`.
--   2. Vault secret `cron_secret` with the SAME value:
--        select vault.create_secret('<value>', 'cron_secret', 'x-cron-secret der Edge-Function-Cronjobs');
--   3. This file. It only adds the header to the existing job; the function
--      running now ignores the header, so nothing changes until the merge.
--   4. Merge (deploys the function that checks the header).
--
-- Idempotent: jobs that already send x-cron-secret are left alone.
-- Look first: select jobid, jobname, schedule, command from cron.job
--             where command ilike '%/functions/v1/send-attendance-reminders%';
-- This file contains no secret.
-- ============================================

do $$
declare
  v_job record;
  v_new text;
  v_count integer := 0;   -- jobs that send the header after this run
  v_fn text;
  -- Functions whose cron jobs send the header (add more here when another
  -- function starts to check it).
  v_functions text[] := array['send-attendance-reminders'];
begin
  if not exists (select 1 from vault.decrypted_secrets
                 where name = 'cron_secret' and length(decrypted_secret) >= 16) then
    raise exception 'vault secret cron_secret is missing or shorter than 16 characters – create it first (step 2)';
  end if;

  foreach v_fn in array v_functions loop
    for v_job in
      select jobid, jobname, command from cron.job
      where command ilike '%/functions/v1/' || v_fn || '%'
      order by jobid
    loop
      if v_job.command ilike '%x-cron-secret%' then
        raise notice 'job % (%) already sends x-cron-secret, unchanged', v_job.jobid, v_job.jobname;
        v_count := v_count + 1;
        continue;
      end if;

      -- headers := jsonb_build_object(...)  →  the secret as first header.
      v_new := regexp_replace(
        v_job.command,
        'headers\s*:=\s*jsonb_build_object\s*\(',
        'headers := jsonb_build_object(''x-cron-secret'', (select decrypted_secret from vault.decrypted_secrets where name = ''cron_secret''), ',
        'i'
      );
      if v_new = v_job.command then
        raise exception 'job % (%) builds its headers differently – add the header by hand (see the end of this file), nothing was changed', v_job.jobid, v_job.jobname;
      end if;

      perform cron.alter_job(job_id := v_job.jobid, command := v_new);
      v_count := v_count + 1;
      raise notice 'job % (%) now sends x-cron-secret', v_job.jobid, v_job.jobname;
    end loop;
  end loop;

  -- No job found: the merge would stop the reminders, so stop here.
  if v_count = 0 then
    raise exception 'no cron job of % found – check cron.job (query at the top), nothing was changed', v_functions;
  end if;
end $$;

-- Check: every job of these functions sends the header (expect true).
select jobid, jobname, schedule, command ilike '%x-cron-secret%' as sends_cron_secret
from cron.job
where command ilike '%/functions/v1/send-attendance-reminders%';

-- By hand, if the job builds its headers differently (keep its schedule):
-- select cron.unschedule(<jobid>);
-- select cron.schedule('send-attendance-reminders-job', '*/5 * * * *', $cron$
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-attendance-reminders',
--     headers := jsonb_build_object(
--       'Content-type', 'application/json',
--       'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'anon_key'),
--       'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
--     ),
--     body := '{}'::jsonb,
--     timeout_milliseconds := 60000
--   );
-- $cron$);
--
-- Back (only together with the old function): remove the header again with
-- cron.alter_job and the command from before (cron.job_run_details keeps no
-- copy, so note it down from the "look first" query).
