-- Pace full property lookups across the shared provider accounts.
create or replace function public.reserve_openwebninja_home_call(
  p_cache_key text, p_provider text, p_account text,
  p_accounts text[], p_reserved_searches integer
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  remaining integer;
  scheduled_searches integer;
  detail_limit integer;
begin
  if p_accounts is null or cardinality(p_accounts)=0
    or cardinality(p_accounts)>2
    or not p_accounts <@ array['primary','backup']::text[]
    or array_position(p_accounts,null) is not null
    or (select count(distinct a) from unnest(p_accounts) a)<>cardinality(p_accounts)
    or not coalesce(p_account=any(p_accounts),false)
    or p_reserved_searches is null or p_reserved_searches<0 or p_reserved_searches>15
  then raise exception 'Invalid home budget'; end if;
  perform pg_advisory_xact_lock(428191025);
  if exists(select 1 from public.openwebninja_cache where cache_key=p_cache_key and expires_at>now())
  then return public.reserve_openwebninja_account_call(p_cache_key,p_provider,p_account); end if;
  select sum(greatest(0,100-(select count(*) from public.openwebninja_api_requests r
    where r.provider=p_provider and r.account=a and r.created_at>now()-interval '31 days')))
    into remaining from unnest(p_accounts) a;
  if remaining<=p_reserved_searches
  then return jsonb_build_object('allowed',false,'reason','weekly refresh allowance protected'); end if;
  -- A rolling 31-day window can span up to 16 blocks of 48 hours.
  -- Keep five weekly rounds and five extra search attempts outside that budget.
  scheduled_searches := 5 * case when p_provider='redfin' then 2 else 3 end;
  detail_limit := (100 * cardinality(p_accounts) - scheduled_searches - 5) / 16;
  if (select count(*) from public.openwebninja_api_requests r
      where r.provider=p_provider and r.account=any(p_accounts)
        and r.created_at>now()-interval '48 hours'
        and r.cache_key like '%"kind":"property"%') >= detail_limit
  then return jsonb_build_object('allowed',false,'reason','rolling detail allowance reached'); end if;

  return public.reserve_openwebninja_account_call(p_cache_key,p_provider,p_account);
end $$;
revoke all on function public.reserve_openwebninja_home_call(text,text,text,text[],integer) from public,anon,authenticated;
grant execute on function public.reserve_openwebninja_home_call(text,text,text,text[],integer) to service_role;
