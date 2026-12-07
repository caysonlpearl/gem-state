BEGIN;

ALTER TABLE public.managed_import_sellers
  ADD COLUMN dealer_source_id uuid UNIQUE REFERENCES public.dealer_inventory_sources(id) ON DELETE SET NULL;

-- A separately authorized import may use a branded storefront before the
-- owner signs in. The owner's agreement and payout state stay independent.
CREATE FUNCTION public.has_authorized_dealer_website_inventory(_dealer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.managed_import_sellers m
    JOIN public.dealer_inventory_sources s ON s.id = m.dealer_source_id
    JOIN public.dealer_feed_publications p ON p.source_id = s.id AND p.dealer_id = s.dealer_id
    JOIN public.dealer_profiles d ON d.id = p.dealer_id
    WHERE d.id = _dealer AND d.status = 'ready'
      AND m.required_claimant_id = d.owner_user_id AND m.claimed_at IS NULL
      AND s.status IN ('active', 'error') AND p.enabled AND p.revoked_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION public.has_authorized_dealer_website_inventory(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_authorized_dealer_website_inventory(uuid) TO anon, authenticated, service_role;

CREATE POLICY "Public can read authorized website inventory dealer profiles"
ON public.dealer_profiles FOR SELECT TO anon, authenticated
USING (status = 'ready' AND public.has_authorized_dealer_website_inventory(id));

-- Existing marketplace asks remain the single public listing. Linked records
-- expose that same inventory to the standard dealership inventory controls.
CREATE FUNCTION public.sync_dealer_website_listing(_listing uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE item record; inventory_id uuid;
BEGIN
  SELECT s.id AS source_id, d.id AS dealer_id, a.seller_id, a.dealer_id AS current_dealer,
      a.status, a.sold_at, a.price_cents, i.title, i.description, i.source_url,
      coalesce(nullif(btrim(i.city), ''), d.city) AS city, d.state
    INTO item
    FROM public.asks a
    JOIN public.fb_marketplace_import_items i ON i.listing_id = a.id AND i.seller_id = a.seller_id
    JOIN public.managed_import_sellers m ON m.source_profile_url = i.source_profile_url
      AND m.owner_user_id = a.seller_id AND m.claimed_at IS NULL
    JOIN public.dealer_inventory_sources s ON s.id = m.dealer_source_id
    JOIN public.dealer_profiles d ON d.id = s.dealer_id AND d.owner_user_id = m.required_claimant_id
    WHERE a.id = _listing;
  IF NOT FOUND THEN RETURN; END IF;
  IF item.current_dealer IS NOT NULL AND item.current_dealer <> item.dealer_id THEN
    RAISE EXCEPTION 'The marketplace listing is assigned to another dealer';
  END IF;
  UPDATE public.asks SET dealer_id = item.dealer_id WHERE id = _listing AND dealer_id IS NULL;
  INSERT INTO public.dealer_inventory_records
    (source_id, source_record_key, title, description, price_cents, city, state,
     inventory_status, content_hash, raw_record)
  VALUES
    (item.source_id, _listing::text, item.title, item.description, nullif(item.price_cents, 0),
     item.city, item.state, CASE WHEN item.sold_at IS NOT NULL THEN 'sold'
       WHEN item.status = 'active' THEN 'active' ELSE 'removed' END,
     md5(row(item.title, item.description, item.price_cents, item.status, item.sold_at)::text),
     jsonb_build_object('native_listing_id', _listing, 'url', item.source_url))
  ON CONFLICT (source_id, source_record_key) DO UPDATE SET
    title = excluded.title, description = excluded.description, price_cents = excluded.price_cents,
    city = excluded.city, state = excluded.state, inventory_status = excluded.inventory_status,
    content_hash = excluded.content_hash, raw_record = excluded.raw_record, updated_at = now()
  RETURNING id INTO inventory_id;
  INSERT INTO public.dealer_inventory_listing_links (record_id, listing_id, link_type)
    VALUES (inventory_id, _listing, 'manual')
  ON CONFLICT (record_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_dealer_website_listing(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_dealer_website_listing(uuid) TO service_role;

CREATE FUNCTION public.sync_dealer_website_listing_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_TABLE_NAME = 'asks' THEN
    PERFORM public.sync_dealer_website_listing(NEW.id);
  ELSE
    PERFORM public.sync_dealer_website_listing(NEW.listing_id);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_dealer_website_listing_trigger() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sync_dealer_website_import
AFTER INSERT OR UPDATE OF listing_id, title, description, city ON public.fb_marketplace_import_items
FOR EACH ROW WHEN (NEW.listing_id IS NOT NULL)
EXECUTE FUNCTION public.sync_dealer_website_listing_trigger();

CREATE TRIGGER sync_dealer_website_ask
AFTER UPDATE OF status, sold_at, price_cents ON public.asks
FOR EACH ROW WHEN (NEW.dealer_id IS NOT NULL)
EXECUTE FUNCTION public.sync_dealer_website_listing_trigger();

-- Keep native listings out of the syndicated vehicle projection. The parked
-- inventory record retains the original link for owner controls and audits.
-- Listing conversations use the authorized dealer owner for new messages.
DO $migration$
DECLARE
  published text := pg_get_functiondef('public.read_published_dealer_inventory(uuid,text,boolean)'::regprocedure);
  messaging text := pg_get_functiondef('public.start_conversation(uuid,text)'::regprocedure);
BEGIN
  IF strpos(published, 'WHERE (_record_id IS NULL OR r.id=_record_id)') = 0
    OR strpos(messaging, 'select a.seller_id, coalesce(p.name, ''your listing'')') = 0
    OR strpos(messaging, 'from public.asks a') = 0
    OR strpos(messaging, 'values (_listing_id, uid, seller)') = 0
  THEN RAISE EXCEPTION 'Unexpected website dealership function definitions'; END IF;
  EXECUTE replace(published, 'WHERE (_record_id IS NULL OR r.id=_record_id)',
    'WHERE NOT (r.raw_record ? ''native_listing_id'') AND (_record_id IS NULL OR r.id=_record_id)');
  messaging := replace(messaging, '  seller uuid;', '  seller uuid; dealer uuid;');
  messaging := replace(messaging, 'select a.seller_id, coalesce(p.name, ''your listing'')',
    'select coalesce(d.owner_user_id, a.seller_id), coalesce(a_product.name, p.name, ''your listing''), d.id');
  messaging := replace(messaging, 'into seller, listing_title', 'into seller, listing_title, dealer');
  messaging := replace(messaging, 'from public.asks a',
    'from public.asks a
     left join public.dealer_profiles d on d.id = a.dealer_id and public.has_authorized_dealer_website_inventory(d.id)
     left join public.products a_product on a_product.id = a.product_id');
  messaging := replace(messaging, '  insert into public.conversations (listing_id, buyer_id, seller_id)',
    '  if dealer is not null and exists (
       select 1 from public.conversations c
       join public.conversation_participants cp on cp.conversation_id = c.id
       where c.buyer_id = uid and c.seller_id = seller and cp.blocked_at is not null
     ) then raise exception ''Messaging is unavailable for this conversation''; end if;
     insert into public.conversations (listing_id, buyer_id, seller_id, dealer_id)');
  messaging := replace(messaging, 'values (_listing_id, uid, seller)', 'values (_listing_id, uid, seller, dealer)');
  EXECUTE messaging;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;
