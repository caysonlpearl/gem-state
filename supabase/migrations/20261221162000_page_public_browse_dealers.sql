begin;

-- Reuse all dealer publication rules and return only the records that can
-- enter an unfiltered newest-first page. Detail and filtered reads retain
-- the existing full feed contracts.
create function public.browse_dealer_inventory_prefix(p_limit integer)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with feed as materialized (
    select public.read_published_dealer_inventory(
      _record_id => null, _dealer_slug => null, _full_photos => false, _rv_specs => true
    ) as data
  ),
  prefix as (
    select v.vehicle
    from feed cross join lateral jsonb_array_elements(feed.data->'vehicles') as v(vehicle)
    order by coalesce((v.vehicle->>'first_seen_at')::timestamptz, timestamptz 'epoch') desc,
      v.vehicle->>'id' collate "C"
    limit greatest(0, least(coalesce(p_limit, 0), 5000))
  )
  select jsonb_build_object(
    'total', jsonb_array_length(feed.data->'vehicles'),
    'dealers', feed.data->'dealers',
    'vehicles', coalesce((select jsonb_agg(vehicle) from prefix), '[]'::jsonb)
  )
  from feed;
$$;

revoke all on function public.browse_dealer_inventory_prefix(integer) from public, anon, authenticated;
grant execute on function public.browse_dealer_inventory_prefix(integer) to service_role;

commit;
