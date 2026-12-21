CREATE OR REPLACE FUNCTION public.browse_merchandise_prefix(p_limit integer, p_category text, p_term_pattern text, p_min_cents bigint, p_max_cents bigint, p_ordinary_scopes text[])
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH eligible AS MATERIALIZED (
    SELECT m.id, m.first_seen_at, m.scope_key, m.title
    FROM public.avantlink_merchandise AS m
    WHERE m.active AND m.source_refreshed_at >= now() - interval '21 days'
      AND (p_category IS NULL OR m.category_slug = p_category)
      AND (p_term_pattern IS NULL OR m.title ILIKE p_term_pattern)
      AND (p_min_cents IS NULL OR m.price_cents >= p_min_cents)
      AND (p_max_cents IS NULL OR m.price_cents <= p_max_cents)
  ), supplier_window AS MATERIALIZED (
    SELECT id, first_seen_at FROM eligible ORDER BY first_seen_at DESC, id COLLATE "C" LIMIT 5000
  ), combined AS (
    SELECT id, first_seen_at FROM supplier_window
    UNION ALL
    SELECT e.id, e.first_seen_at FROM eligible AS e
    JOIN public.avantlink_merchandise AS m ON m.id = e.id
    WHERE e.scope_key = ANY(p_ordinary_scopes)
      AND e.title !~* '\mgear package\M'
      AND e.title !~* '^qa\M.*\mdo not (buy|contact)\M'
      AND e.title !~* '^audit[ -]0930[[:space:]—-]+disposable dog placement$'
      AND coalesce(m.payload->>'productUrl', '') !~ '^https://(www\.)?guns\.com/gear/p/guns-com-gear-package/?([?#]|$)'
      AND NOT EXISTS (SELECT 1 FROM supplier_window AS w WHERE w.id = e.id)
  ), visible AS MATERIALIZED (
    SELECT c.id, c.first_seen_at FROM combined AS c
    WHERE NOT EXISTS (
      SELECT 1 FROM public.partner_job_reports AS r
      WHERE r.status = 'reviewed' AND r.listing_id = 'avantlink-' || c.id
    )
  ), prefix AS (
    SELECT id, first_seen_at FROM visible ORDER BY first_seen_at DESC, id COLLATE "C"
    LIMIT greatest(0, least(coalesce(p_limit, 0), 5000))
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM visible),
    'limited', (SELECT count(*) FROM eligible) > 5000,
    'rows', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'first_seen_at', m.first_seen_at, 'source_refreshed_at', m.source_refreshed_at,
        'raw', (SELECT jsonb_object_agg(field, m.payload->'raw'->field)
          FROM unnest(ARRAY[
            'lngDatafeedId', 'lngMerchantId', 'lngProductId', 'strProductSKU', 'strProductName',
            'strDepartmentName', 'strCategoryName', 'strSubCategoryName', 'strBrandName',
            'dblProductPrice', 'dblProductSalePrice', 'strBuyURL', 'strProductURL',
            'strLargeImage', 'strMediumImage', 'strThumbnailImage', 'txtVariants'
          ]) AS fields(field))
      ) ORDER BY p.first_seen_at DESC, p.id COLLATE "C")
      FROM prefix AS p JOIN public.avantlink_merchandise AS m ON m.id = p.id
    ), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.browse_merchandise_prefix(integer,text,text,bigint,bigint,text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.browse_merchandise_prefix(integer,text,text,bigint,bigint,text[]) TO service_role;