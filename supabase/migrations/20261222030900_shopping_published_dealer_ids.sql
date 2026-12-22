begin;

-- Availability checks for a bounded list of recommendation candidates.
create or replace function public.shopping_published_dealer_ids(p_record_ids uuid[])
returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg('dealerfeed-' || r.id::text), array[]::text[])
  from public.dealer_inventory_records r
  join public.dealer_feed_publications p on p.source_id = r.source_id
  join public.dealer_inventory_sources s on s.id = r.source_id
  left join public.dealer_profiles d on d.id = p.dealer_id
  where r.id = any(p_record_ids)
    and cardinality(p_record_ids) <= 200
    and (d.id is null or d.status = 'ready')
    and p.enabled and p.revoked_at is null and s.status in ('active', 'error')
    and not (r.raw_record ? 'native_listing_id')
    and ((r.price_cents > 0 and r.raw_record->>'listing_mode' is distinct from 'rent') or exists (
      select 1 from public.dealer_inventory_media m
      where m.record_id = r.id and m.active and m.media_url ~ '^https://'
        and m.media_url !~* '[?&](api_?key|key|token|access_token)='
    ))
    and (r.inventory_status = 'active' or
      (r.inventory_status = 'stale' and r.missed_run_count < s.deactivation_grace_runs))
    and r.last_seen_at > now() - interval '72 hours'
    and not exists (
      select 1 from public.dealer_inventory_controls control
      where control.dealer_id = p.dealer_id
        and control.vehicle_key = public.dealer_inventory_vehicle_key(r.vin, r.source_id, r.source_record_key)
        and control.visibility in ('hidden', 'sold')
    )
    and not exists (
      select 1 from public.partner_vehicle_reports report
      where report.listing_id = 'dealerfeed-' || r.id::text and report.status = 'reviewed'
    );
$$;

revoke all on function public.shopping_published_dealer_ids(uuid[]) from public, anon, authenticated;
grant execute on function public.shopping_published_dealer_ids(uuid[]) to service_role;
notify pgrst, 'reload schema';

commit;
