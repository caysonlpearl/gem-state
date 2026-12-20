begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

create or replace function public.marketplace_validation_counts(
  p_since timestamptz,
  p_until timestamptz,
  p_names text[]
) returns table(bucket text, name text, total bigint)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if (select auth.role()) is distinct from 'service_role'
    and not coalesce((select public.has_role(auth.uid(), 'admin'::public.app_role)), false) then
    raise insufficient_privilege;
  end if;
  if p_since is null or p_until is null or p_since >= p_until
    or p_until - p_since > interval '180 days' or coalesce(cardinality(p_names), 0) > 40 then
    raise invalid_parameter_value;
  end if;

  return query
  with staff as materialized (select distinct user_id from public.user_roles),
  events as (
    select case when e.is_demo then 'demo'
      when staff.user_id is not null then 'internal' else 'real' end as event_bucket,
      e.name as event_name,
      case when e.name = 'classified_listing_submit_succeeded'
        then nullif(e.props->>'event_id', '') end as acknowledgement
    from public.analytics_events e
    left join staff on staff.user_id = e.user_id
    where e.name = any(p_names) and e.occurred_at >= p_since and e.occurred_at < p_until
      and (e.name not in ('classified_listing_submit_started', 'classified_listing_submit_succeeded')
        or coalesce(e.props->>'mode', 'create') = 'create')
  )
  select e.event_bucket, e.event_name,
    count(*) filter (where e.acknowledgement is null) + count(distinct e.acknowledgement)
  from events e group by e.event_bucket, e.event_name;
end;
$$;

revoke all on function public.marketplace_validation_counts(timestamptz,timestamptz,text[])
  from public, anon, authenticated;
grant execute on function public.marketplace_validation_counts(timestamptz,timestamptz,text[])
  to authenticated, service_role;
notify pgrst, 'reload schema';
commit;
