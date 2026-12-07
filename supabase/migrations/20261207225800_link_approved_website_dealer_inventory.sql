BEGIN;

-- Vehicle-feed links retain their existing category gate. A website import may
-- link non-vehicle equipment only when the record matches its exact listing.
DO $migration$
DECLARE
  validate_link text := pg_get_functiondef('public.validate_dealer_inventory_listing_link()'::regprocedure);
  sync_listing text := pg_get_functiondef('public.sync_dealer_website_listing(uuid)'::regprocedure);
  category_check constant text := $check$IF category_slug IS NOT NULL AND category_slug NOT IN ('cars-trucks','motorcycles','boats','rvs','atvs') THEN$check$;
  link_insert constant text := $statement$INSERT INTO public.dealer_inventory_listing_links (record_id, listing_id, link_type)
    VALUES (inventory_id, _listing, 'manual')
  ON CONFLICT (record_id) DO NOTHING;$statement$;
BEGIN
  IF strpos(validate_link, category_check) = 0
    OR strpos(sync_listing, link_insert) = 0
    OR strpos(sync_listing, 'a.status, a.sold_at, a.price_cents') = 0
  THEN RAISE EXCEPTION 'Unexpected website dealership link definitions'; END IF;

  EXECUTE replace(validate_link, category_check, $check$IF category_slug IS NOT NULL AND category_slug NOT IN ('cars-trucks','motorcycles','boats','rvs','atvs')
    AND NOT EXISTS (
      SELECT 1
      FROM public.dealer_inventory_records r
      JOIN public.dealer_inventory_sources s ON s.id = r.source_id
      JOIN public.managed_import_sellers m ON m.dealer_source_id = s.id AND m.claimed_at IS NULL
      JOIN public.dealer_profiles d ON d.id = s.dealer_id AND d.owner_user_id = m.required_claimant_id
      JOIN public.fb_marketplace_import_items i ON i.source_profile_url = m.source_profile_url
        AND i.seller_id = m.owner_user_id AND i.listing_id = NEW.listing_id
      WHERE r.id = NEW.record_id AND r.raw_record->>'native_listing_id' = NEW.listing_id::text
        AND NEW.link_type = 'manual' AND listing_dealer_id = d.id
    ) THEN$check$);
  sync_listing := replace(sync_listing, 'a.status, a.sold_at, a.price_cents',
    'a.status, a.sold_at, a.price_cents, a.approved_at');
  EXECUTE replace(sync_listing, link_insert, $statement$IF item.status = 'active' AND item.sold_at IS NULL AND item.approved_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.dealer_inventory_listing_links WHERE record_id = inventory_id)
  THEN
    INSERT INTO public.dealer_inventory_listing_links (record_id, listing_id, link_type)
      VALUES (inventory_id, _listing, 'manual')
    ON CONFLICT (record_id) DO NOTHING;
  END IF;$statement$);
END;
$migration$;

DROP TRIGGER sync_dealer_website_ask ON public.asks;
CREATE TRIGGER sync_dealer_website_ask
AFTER UPDATE OF status, sold_at, price_cents, approved_at ON public.asks
FOR EACH ROW WHEN (NEW.dealer_id IS NOT NULL)
EXECUTE FUNCTION public.sync_dealer_website_listing_trigger();

COMMIT;
