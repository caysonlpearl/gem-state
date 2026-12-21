-- Explicit price targets and scheduled reminders take precedence over discretionary sends.
create or replace function public.shopping_marketing_priority(kind text, payload jsonb) returns integer
language sql immutable set search_path=public,pg_temp as $$
  select case when payload->>'campaign'='watch_price' then 110
    when payload->>'campaign'='requested_reminder' then 105
    when kind='price_drop' then 100 when kind='match' then 90
    when payload->>'campaign'='similar_new' then 70 when payload->>'campaign'='local_finds' then 60
    when payload->>'campaign'='category_finds' then 55 when payload->>'campaign'='saved_reminder' then 50
    when payload->>'campaign'='viewed_reminder' then 40 when payload->>'campaign'='weekly_picks' then 35
    when payload->>'campaign'='welcome' then 30 when payload->>'campaign'='comeback' then 25 else 10 end
$$;

-- Install after the requested inbox endpoint is deployed. Reuse the existing authenticated transport.
do $$
declare job_command text;
begin
  select replace(command, '/api/internal/shopping', '/api/internal/requested-shopping-inbox')
  into job_command from cron.job where jobname='bluebird-shopping' and active
    and command like '%/api/internal/shopping%';
  if job_command is null then raise exception 'Existing authenticated Bluebird shopping job required'; end if;
  perform cron.schedule('bluebird-requested-shopping-inbox','*/2 * * * *',job_command);
end $$;
