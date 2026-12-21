begin;

-- Browse uses only the first public photo. Match the cover and eligibility
-- predicates so both can avoid walking a vehicle's full media history.
create index if not exists dealer_inventory_public_cover_idx
  on public.dealer_inventory_media (record_id, position)
  where active and media_url ~ '^https://'
    and media_url !~* '[?&](api_?key|key|token|access_token)=';

-- Keep the same public eligibility and bounded catalog. Before building cards,
-- look for one literal from each search group. The exact matcher runs in Browse.
create or replace function public.browse_dealer_inventory_prefix(p_limit integer, p_include_description boolean, p_search_groups jsonb)
returns jsonb
-- Only the server may invoke this projection. Its owner supplies the limited
-- auth.users lookups already used by the published dealer feed.
language sql stable security definer set search_path = '' as $$
  WITH dealers AS (
    SELECT p.source_id, p.slug, coalesce(d.display_name,p.display_name) display_name,
      coalesce(d.website,p.website) website,coalesce(d.phone,p.phone) phone,coalesce(d.address_line1,p.address_line1) address_line1,
      coalesce(d.city,p.city) city,coalesce(d.state,p.state) state,coalesce(d.postal_code,p.postal_code) postal_code,
      d.id dealer_id,d.owner_user_id,d.logo_url,d.email,
      (p.inbox_enabled AND d.owner_user_id IS NOT NULL AND coalesce(pref.allow_internal_messages,true)
        AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=d.owner_user_id)) inbox_enabled,
      EXISTS(SELECT 1 FROM auth.users u WHERE u.id=d.owner_user_id AND u.email_confirmed_at IS NOT NULL) owner_activated,
      s.deactivation_grace_runs
    FROM public.dealer_feed_publications p
    JOIN public.dealer_inventory_sources s ON s.id = p.source_id
    LEFT JOIN public.dealer_profiles d ON d.id=p.dealer_id
    LEFT JOIN public.account_contact_preferences pref ON pref.user_id=d.owner_user_id
    WHERE (d.id IS NULL OR d.status='ready') AND p.enabled AND p.revoked_at IS NULL AND s.status IN ('active','error')
  ), eligible as materialized (
    select r.id, r.first_seen_at,
      case when p_search_groups is not null then lower(concat_ws(' ',
        r.title, r.vin, r.vehicle_year, r.vehicle_make, r.vehicle_model, r.vehicle_trim,
        r.vehicle_body_style, r.vehicle_drivetrain, r.vehicle_fuel_type,
        p.display_name, r.city, r.state, p.city, p.state,
        case when r.vehicle_year is null and coalesce(btrim(r.vehicle_make), '') = ''
          and coalesce(btrim(r.vehicle_model), '') = '' and coalesce(btrim(r.vehicle_trim), '') = ''
          then 'Vehicle listing' end
      ) collate "C") end as search_fields
    from public.dealer_inventory_records r join dealers p on p.source_id=r.source_id
    WHERE NOT (r.raw_record ? 'native_listing_id')
      AND ((r.price_cents>0 AND r.raw_record->>'listing_mode' IS DISTINCT FROM 'rent') OR EXISTS (
        SELECT 1 FROM public.dealer_inventory_media eligible_media
        WHERE eligible_media.record_id=r.id AND eligible_media.active
          AND eligible_media.media_url ~ '^https://'
          AND eligible_media.media_url !~* '[?&](api_?key|key|token|access_token)='
      ))
      AND (r.inventory_status='active' OR
        (r.inventory_status='stale' AND r.missed_run_count<p.deactivation_grace_runs))
      AND r.last_seen_at>now()-interval '72 hours'
      AND NOT EXISTS (SELECT 1 FROM public.dealer_inventory_controls control
        WHERE control.dealer_id=p.dealer_id AND control.vehicle_key=public.dealer_inventory_vehicle_key(r.vin,r.source_id,r.source_record_key)
          AND control.visibility IN ('hidden','sold'))
      AND NOT EXISTS (SELECT 1 FROM public.partner_vehicle_reports report
        WHERE report.listing_id='dealerfeed-'||r.id::text AND report.status='reviewed')
    order by r.id limit 5000
  ), searchable as materialized (
    select id, first_seen_at
    from eligible
    where p_search_groups is null
      -- The application handles Unicode normalization and exact relevance.
      or octet_length(search_fields) <> char_length(search_fields)
      or not exists (
        select from jsonb_array_elements(p_search_groups) term_group(alternatives)
        where not exists (
          select from jsonb_array_elements_text(term_group.alternatives) term(fragment)
          where strpos(search_fields, term.fragment) > 0
        )
      )
  ), prefix as (
    select id from searchable
    order by coalesce(first_seen_at, timestamptz 'epoch') desc, id
    limit greatest(0, least(coalesce(p_limit, 0), 5000))
  ), vehicles as (
    SELECT jsonb_build_object(
      'id',r.id,'dealer_slug',p.slug,'title',r.title,
      'description',case when p_include_description then r.description end,
      'msrp',CASE WHEN r.raw_record->>'listing_mode'='rent' THEN NULL
        WHEN btrim(r.raw_record->>'msrp') ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' THEN nullif((r.raw_record->>'msrp')::numeric,0) ELSE NULL END,
      'price_cents',CASE WHEN r.raw_record->>'listing_mode'='rent' THEN NULL ELSE r.price_cents END,'vin',r.vin,'stock_number',r.stock_number,
      'city',r.city,'state',r.state,'postal_code',r.postal_code,
      'vehicle_year',r.vehicle_year,'vehicle_make',r.vehicle_make,'vehicle_model',r.vehicle_model,
      'vehicle_trim',r.vehicle_trim,'vehicle_mileage',r.vehicle_mileage,
      'vehicle_body_style',r.vehicle_body_style,'vehicle_transmission',r.vehicle_transmission,
      'vehicle_drivetrain',r.vehicle_drivetrain,'vehicle_fuel_type',r.vehicle_fuel_type,
      'vehicle_exterior_color',r.vehicle_exterior_color,
      'condition',r.raw_record->>'condition','certified',r.raw_record->>'certified',
      'category_slug',CASE WHEN r.raw_record->>'category_slug'='rvs-campers' THEN 'rvs-campers'
        WHEN r.raw_record->>'category_slug' IN ('motorcycles','powersports','boats','trailers')
        THEN r.raw_record->>'category_slug' ELSE 'cars-trucks' END,
      'item_details',CASE WHEN r.raw_record->>'category_slug'='rvs-campers'
        THEN jsonb_strip_nulls(jsonb_build_object(
          'itemType',nullif(r.raw_record->>'item_type',''),
          'rvLength',nullif(r.raw_record->>'rvLength',''),
          'rvSleeps',nullif(r.raw_record->>'rvSleeps',''),
          'rvSlideOuts',nullif(r.raw_record->>'rvSlideOuts',''),
          'rvDryWeight',nullif(r.raw_record->>'rvDryWeight','')
        ))
        WHEN r.raw_record->>'category_slug' IN ('motorcycles','powersports','boats','trailers')
        THEN jsonb_strip_nulls(jsonb_build_object(
          'itemType',nullif(r.raw_record->>'item_type',''),
          'listingMode',CASE WHEN r.raw_record->>'listing_mode'='rent' THEN 'rent' END,
          'powersportsSubtype',nullif(r.raw_record->>'powersports_subtype',''),
          'engineCc',nullif(r.raw_record->>'engine_cc',''),
          'engineHours',nullif(r.raw_record->>'engine_hours',''),
          'seats',nullif(r.raw_record->>'seats','')
        )) ELSE '{}'::jsonb END,
      'first_seen_at',r.first_seen_at,'last_seen_at',r.last_seen_at,
      'source_url',CASE WHEN split_part(r.raw_record->>'url','?',1) LIKE p.website || '/inventory/%'
        OR (
          left(split_part(r.raw_record->>'url','?',1), length(p.website)) = p.website
          AND substr(split_part(r.raw_record->>'url','?',1), length(p.website) + 1)
            ~ '^/vehicle-details/[A-Za-z0-9-]+/?$'
        )
        THEN split_part(r.raw_record->>'url','?',1) ELSE p.website END,
      'photos',COALESCE((SELECT jsonb_agg(m.media_url ORDER BY m.position) FROM (
        SELECT media_url, position FROM public.dealer_inventory_media
        WHERE record_id=r.id AND active AND media_url ~ '^https://'
          AND media_url !~* '[?&](api_?key|key|token|access_token)='
        ORDER BY position LIMIT 1
      ) m),'[]'::jsonb)
    ) AS vehicle, r.first_seen_at, r.id

    from prefix
    join public.dealer_inventory_records r on r.id=prefix.id
    join dealers p on p.source_id=r.source_id
  )
  select jsonb_build_object(
    'total', (select count(*) from searchable),
    'dealers', coalesce((
      select jsonb_agg(to_jsonb(p)-'source_id'-'deactivation_grace_runs') from dealers p
    ), '[]'::jsonb),
    'vehicles', coalesce((
      select jsonb_agg(vehicle order by coalesce(first_seen_at, timestamptz 'epoch') desc, id)
      from vehicles
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.browse_dealer_inventory_prefix(integer, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.browse_dealer_inventory_prefix(integer, boolean, jsonb) to service_role;

-- Existing callers retain the same projection and permissions.
create or replace function public.browse_dealer_inventory_prefix(p_limit integer, p_include_description boolean)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.browse_dealer_inventory_prefix(p_limit, p_include_description, null);
$$;

commit;
