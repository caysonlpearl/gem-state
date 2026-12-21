begin;

-- Browse merges one sorted prefix from each inventory source. Keep the legacy
-- 5,000-item supplier window and include ordinary retail beyond that window.
-- Count and choose the prefix in the same statement, before reading full cards.
create function public.browse_merchandise_prefix(
  p_limit integer,
  p_category text,
  p_term_pattern text,
  p_min_cents bigint,
  p_max_cents bigint,
  p_ordinary_scopes text[]
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with eligible as materialized (
    select m.id, m.first_seen_at, m.scope_key, m.title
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
      and e.title !~* '\mgear package\M'
      and e.title !~* '^qa\M.*\mdo not (buy|contact)\M'
      and e.title !~* '^audit[ -]0930[[:space:]—-]+disposable dog placement$'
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

revoke all on function public.browse_merchandise_prefix(integer, text, text, bigint, bigint, text[])
  from public, anon, authenticated;
grant execute on function public.browse_merchandise_prefix(integer, text, text, bigint, bigint, text[])
  to service_role;

commit;
