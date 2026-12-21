begin;
set local lock_timeout = '1500ms';
set local statement_timeout = '20s';

create extension if not exists pg_trgm with schema extensions;

-- The public browse projection performs literal substring matching on titles.
-- Index active offers and keep the broad date scan on the narrow browse fields.
create index if not exists avantlink_active_title_search_idx
  on public.avantlink_merchandise using gin (title extensions.gin_trgm_ops)
  where active;

create index if not exists avantlink_active_browse_window_idx
  on public.avantlink_merchandise (source_refreshed_at)
  include (id, first_seen_at, scope_key, category_slug, price_cents)
  where active;

-- Keep the supplier window, report exclusions, sort and exact totals. Only
-- read a title for a keyword predicate or for an eligible ordinary retail row.
create or replace function public.browse_merchandise_prefix(
  p_limit integer,
  p_category text,
  p_term_pattern text,
  p_min_cents bigint,
  p_max_cents bigint,
  p_ordinary_scopes text[]
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with eligible as materialized (
    select m.id, m.first_seen_at, m.scope_key
    from public.avantlink_merchandise as m
    where m.active and m.source_refreshed_at >= now() - interval '7 days'
      and (p_category is null or m.category_slug = p_category)
      and (p_term_pattern is null or m.title ilike p_term_pattern)
      and (p_min_cents is null or m.price_cents >= p_min_cents)
      and (p_max_cents is null or m.price_cents <= p_max_cents)
  ),
  supplier_window as materialized (
    select id, first_seen_at from eligible order by first_seen_at desc, id collate "C" limit 5000
  ),
  combined as (
    select id, first_seen_at from supplier_window
    union all
    select e.id, e.first_seen_at
    from eligible as e
    join public.avantlink_merchandise as m on m.id = e.id
    where e.scope_key = any(p_ordinary_scopes)
      and m.title !~* '\mgear package\M'
      and m.title !~* '^qa\M.*\mdo not (buy|contact)\M'
      and m.title !~* '^audit[ -]0930[[:space:]—-]+disposable dog placement$'
      and coalesce(m.payload->>'productUrl', '') !~ '^https://(www\.)?guns\.com/gear/p/guns-com-gear-package/?([?#]|$)'
      and not exists (select 1 from supplier_window as w where w.id = e.id)
  ),
  visible as materialized (
    select c.id, c.first_seen_at
    from combined as c
    where not exists (
      select 1 from public.partner_job_reports as r
      where r.status = 'reviewed' and r.listing_id = 'avantlink-' || c.id
    )
  ),
  prefix as (
    select id, first_seen_at from visible order by first_seen_at desc, id collate "C"
    limit greatest(0, least(coalesce(p_limit, 0), 5000))
  )
  select jsonb_build_object(
    'total', (select count(*) from visible),
    'limited', (select count(*) from eligible) > 5000,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'first_seen_at', m.first_seen_at,
        'source_refreshed_at', m.source_refreshed_at,
        'raw', (select jsonb_object_agg(field, m.payload->'raw'->field)
          from unnest(array[
            'lngDatafeedId', 'lngMerchantId', 'lngProductId', 'strProductSKU', 'strProductName',
            'strDepartmentName', 'strCategoryName', 'strSubCategoryName', 'strBrandName',
            'dblProductPrice', 'dblProductSalePrice', 'strBuyURL', 'strProductURL',
            'strLargeImage', 'strMediumImage', 'strThumbnailImage', 'txtVariants'
          ]) as fields(field))
      ) order by p.first_seen_at desc, p.id collate "C")
      from prefix as p join public.avantlink_merchandise as m on m.id = p.id
    ), '[]'::jsonb)
  );
$$;

commit;
