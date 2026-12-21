begin;

-- Homepage SSR can read this bounded list alongside the inventory snapshot.
-- Null signals that the caller must use the existing card-scoped check.
create or replace function public.homepage_dealer_hold_ids()
returns text[]
language sql stable security definer set search_path = '' as $$
  with held_records as materialized (
    select r.id
    from public.dealer_inventory_records r
    join public.dealer_inventory_sources s on s.id = r.source_id
    join public.dealer_inventory_controls c
      on c.dealer_id = s.dealer_id
      and c.vehicle_key = public.dealer_inventory_vehicle_key(r.vin,r.source_id,r.source_record_key)
    where c.visibility in ('hidden','sold')
  ), held_cards as (
    select 'dealerfeed-' || id::text as id from held_records
    union
    select l.listing_id::text
    from public.dealer_inventory_listing_links l
    join held_records r on r.id = l.record_id
    limit 1001
  )
  select case when count(*) > 1000 then null else coalesce(array_agg(id), array[]::text[]) end
  from held_cards;
$$;

revoke all on function public.homepage_dealer_hold_ids() from public, anon, authenticated;
grant execute on function public.homepage_dealer_hold_ids() to service_role;
notify pgrst, 'reload schema';

commit;
