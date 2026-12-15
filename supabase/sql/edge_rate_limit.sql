-- ============================================
-- edge_rate_take: a simple limit per bucket and time window for Edge Functions
-- (first user: synonyms-gpt, a limit per account and per tenant before each
-- OpenAI call). Run ONCE in the SQL editor before deploying a function that
-- calls it; without it those functions refuse every call (fail closed).
-- Idempotent: running it again changes nothing.
-- ============================================

create table if not exists public.edge_rate_events (
  id bigint generated always as identity primary key,
  bucket text not null,
  at timestamptz not null default now()
);

-- Only the Edge Functions (service role) use it.
alter table public.edge_rate_events enable row level security;
revoke all on table public.edge_rate_events from anon, authenticated;

create index if not exists edge_rate_events_bucket_idx
  on public.edge_rate_events (bucket, at desc);
create index if not exists edge_rate_events_at_idx
  on public.edge_rate_events (at);

-- True and one event recorded when the bucket has fewer than p_limit events
-- in the last p_window_seconds; false (nothing recorded) otherwise.
create or replace function public.edge_rate_take(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  used integer;
begin
  if p_bucket is null or length(p_bucket) = 0 or length(p_bucket) > 200
     or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 7 * 86400 then
    raise exception 'edge_rate_take: invalid arguments';
  end if;

  -- One caller per bucket at a time, so two parallel calls cannot both pass.
  perform pg_advisory_xact_lock(hashtext('edge_rate_take'), hashtext(p_bucket));

  select count(*) into used
    from public.edge_rate_events
    where bucket = p_bucket and at > now() - make_interval(secs => p_window_seconds);
  if used >= p_limit then
    return false;
  end if;

  insert into public.edge_rate_events (bucket) values (p_bucket);

  -- Nothing older than the longest window (7 days) is needed.
  delete from public.edge_rate_events where at < now() - interval '7 days';
  return true;
end;
$$;

revoke all on function public.edge_rate_take(text, integer, integer) from public, anon, authenticated;
grant execute on function public.edge_rate_take(text, integer, integer) to service_role;
