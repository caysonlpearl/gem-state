CREATE OR REPLACE FUNCTION public.homepage_merchandise_previews(p_per_scope integer DEFAULT 12)
RETURNS TABLE(id text, first_seen_at timestamptz, source_refreshed_at timestamptz, product jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT item.id, item.first_seen_at, item.source_refreshed_at,
    (SELECT jsonb_object_agg(field, item.payload->'raw'->field)
     FROM unnest(ARRAY[
       'lngDatafeedId','lngMerchantId','lngProductId','strProductSKU',
       'strProductName','strDepartmentName','strCategoryName','strSubCategoryName',
       'strBrandName','dblProductPrice','dblProductSalePrice','strBuyURL',
       'strLargeImage','strMediumImage','strThumbnailImage','txtVariants'
     ]) AS fields(field)) AS product
  FROM public.avantlink_merchandise_scopes AS scope
  CROSS JOIN LATERAL (
    SELECT m.id, m.first_seen_at, m.source_refreshed_at, m.payload
    FROM public.avantlink_merchandise AS m
    WHERE m.scope_key = scope.scope_key AND m.active
      AND m.source_refreshed_at >= now() - interval '21 days'
    ORDER BY m.first_seen_at DESC, m.id
    LIMIT greatest(1, least(coalesce(p_per_scope, 12), 24))
  ) AS item;
$$;
REVOKE ALL ON FUNCTION public.homepage_merchandise_previews(integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.homepage_merchandise_previews(integer) TO service_role;