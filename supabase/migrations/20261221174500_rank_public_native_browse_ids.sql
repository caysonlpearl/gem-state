begin;

-- Rank and count under the caller's existing RLS. The website loads the full
-- public card projection only for the selected IDs.
create function public.rank_native_browse_ids(p_limit integer)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with eligible as materialized (
    select a.id, a.created_at, coalesce(a.featured_until > now(), false) as featured
    from public.asks as a
    join public.products as p on p.id = a.product_id and p.status = 'published'
    join public.classified_listing_details as d on d.listing_id = a.id
    where a.status = 'active' and not a.is_demo and a.approved_at is not null
      and a.expires_at > now()
      and p.name !~* '^[[:space:]]*(mvp test cordless drill|qa messaging test|resend delivery qa|qa pet listing - do not contact)[[:space:]]*$'
  ),
  prefix as (
    select id, created_at, featured
    from eligible
    order by featured desc, created_at desc, id
    limit greatest(0, least(coalesce(p_limit, 0), 96))
  )
  select jsonb_build_object(
    'count', (select count(*) from eligible),
    'ids', coalesce((
      select jsonb_agg(id order by featured desc, created_at desc, id) from prefix
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.rank_native_browse_ids(integer) from public, anon, authenticated;
grant execute on function public.rank_native_browse_ids(integer) to anon;

commit;
