BEGIN;
CREATE FUNCTION public.restore_held_facebook_photos(
  _item uuid, _actor uuid, _source_url text, _title text, _price integer, _paths text[]
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  i public.fb_marketplace_import_items;
  s public.managed_import_sellers;
  a public.asks;
BEGIN
  PERFORM public.assert_import_operator(_actor);
  SELECT * INTO i FROM public.fb_marketplace_import_items WHERE id = _item;
  SELECT * INTO s FROM public.managed_import_sellers
    WHERE source_profile_url = i.source_profile_url FOR UPDATE;
  SELECT * INTO i FROM public.fb_marketplace_import_items WHERE id = _item FOR UPDATE;
  SELECT * INTO a FROM public.asks WHERE id = i.listing_id FOR UPDATE;

  IF a.id IS NULL OR i.status <> 'published' OR i.seller_edited
    OR i.source_url IS DISTINCT FROM _source_url OR i.title IS DISTINCT FROM _title
    OR i.source_url !~ '^https://www\.facebook\.com/marketplace/item/[0-9]+/?$'
    OR s.id IS NULL OR s.sync_enabled IS DISTINCT FROM true
    OR a.seller_id IS DISTINCT FROM s.owner_user_id OR i.seller_id IS DISTINCT FROM s.owner_user_id
    OR a.status <> 'cancelled' OR a.sold_at IS NOT NULL OR a.approved_at IS NULL
    OR a.expires_at <= now()
    OR a.review_note IS DISTINCT FROM 'Held for Facebook photo review. No matching product photos were present.'
    OR EXISTS (SELECT 1 FROM public.import_source_archives
      WHERE source_profile_url = i.source_profile_url AND archived_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM public.seller_profiles WHERE user_id = a.seller_id AND status <> 'active')
    OR EXISTS (SELECT 1 FROM public.seller_claim_transfers j JOIN public.seller_claim_tokens t
      ON t.id = j.claim_token_id WHERE t.managed_seller_id = s.id
      AND j.status = 'preparing' AND j.lease_until > now())
    OR NOT EXISTS (SELECT 1 FROM public.products WHERE id = a.product_id AND status = 'published' AND name = _title)
  THEN RAISE EXCEPTION 'The listing is no longer eligible for photo restoration'; END IF;

  IF _price IS NULL OR _price NOT BETWEEN 0 AND 1000000000
    OR coalesce(cardinality(_paths), 0) NOT BETWEEN 1 AND 8
    OR (SELECT count(DISTINCT path) FROM unnest(_paths) AS path) <> cardinality(_paths)
    OR EXISTS (SELECT 1 FROM unnest(_paths) AS path
      WHERE split_part(path, '/', 1) <> a.seller_id::text
        OR NOT public.private_photo_exists('listing-media', path)
        OR NOT public.private_photo_exists('ask-evidence', path))
  THEN RAISE EXCEPTION 'Verified replacement photos and a valid price are required'; END IF;

  PERFORM set_config('parkvault.trusted_operation','on',true);
  DELETE FROM public.listing_media WHERE ask_id = a.id;
  INSERT INTO public.listing_media (ask_id, storage_path, position, alt_text, rights_attested_at)
    SELECT a.id, path, ordinality - 1, _title, now() FROM unnest(_paths) WITH ORDINALITY AS p(path, ordinality);
  -- Keep the historical private evidence, and attach the new verified evidence for the restored listing.
  INSERT INTO public.ask_media (ask_id, storage_path, position)
    SELECT a.id, path, ordinality - 1 + coalesce(
      (SELECT max(position) + 1 FROM public.ask_media WHERE ask_id = a.id), 0
    ) FROM unnest(_paths) WITH ORDINALITY AS p(path, ordinality);
  UPDATE public.asks SET status = 'active', price_cents = _price, review_note = NULL, updated_at = now()
    WHERE id = a.id;
  UPDATE public.products SET retail_price_cents = _price WHERE id = a.product_id;
  UPDATE public.fb_marketplace_import_items
    SET price_cents = _price,
        last_applied_snapshot = last_applied_snapshot || jsonb_build_object('price', _price, 'status', 'active'),
        sync_conflict = NULL
    WHERE id = i.id;
  INSERT INTO public.ask_events(ask_id, actor_id, event_type, from_status, to_status, price_cents, note)
    VALUES(a.id, _actor, 'released', 'cancelled', 'active', _price, 'Restored with verified original Facebook photos');
  PERFORM set_config('parkvault.trusted_operation','off',true);
END $$;
REVOKE ALL ON FUNCTION public.restore_held_facebook_photos(uuid,uuid,text,text,integer,text[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_held_facebook_photos(uuid,uuid,text,text,integer,text[])
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
