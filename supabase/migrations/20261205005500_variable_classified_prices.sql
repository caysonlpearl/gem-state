BEGIN;
SET LOCAL search_path = '';
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '12s';

ALTER TABLE public.classified_listing_details
  ADD COLUMN IF NOT EXISTS price_varies boolean NOT NULL DEFAULT false;
ALTER TABLE public.fb_marketplace_import_items
  ADD COLUMN IF NOT EXISTS price_varies boolean NOT NULL DEFAULT false
  CHECK (NOT price_varies OR price_cents = 0);

-- Apply the saved choice in the import transaction and keep the native write
-- atomic with its retry receipt. Callers that omit the new field can still
-- edit a zero-price listing without clearing a seller’s existing choice.
DO $migration$
DECLARE
  target record;
  target_oid oid;
  replacement text;
  old_definition text;
  old_metadata jsonb;
  old_body text;
  new_body text;
  new_metadata jsonb;
  guard public.account_access_protected_functions;
  coverage jsonb := public.account_access_coverage();
BEGIN
  FOR target IN SELECT * FROM (VALUES
    ('public.mobile_commit_listing(uuid,jsonb)', $create$set item_details=coalesce(_input->'itemDetails','{}'::jsonb)$create$, 'native'),
    ('public.mobile_manage_listing(uuid,uuid,text,text,jsonb)', $edit$SET item_details=coalesce(nullif(_input->'itemDetails','null'::jsonb),'{}'::jsonb)$edit$, 'native'),
    ('public.apply_managed_import_item_core_20261020(uuid,uuid,text[])', 'SELECT * INTO a FROM public.asks WHERE id=result;', 'import'),
    ('public.keep_bluebird_import_version(uuid,uuid)', $keep$UPDATE public.fb_marketplace_import_items SET status='published'$keep$, 'keep')
  ) AS targets(signature, needle, flow)
  LOOP
    target_oid := to_regprocedure(target.signature);
    IF target_oid IS NULL THEN
      RAISE EXCEPTION 'Missing listing mutation: %', target.signature;
    END IF;
    SELECT prosrc, pg_get_functiondef(oid), to_jsonb(p) - 'prosrc'
      INTO STRICT old_body, old_definition, old_metadata FROM pg_proc p WHERE oid = target_oid;
    SELECT * INTO guard FROM public.account_access_protected_functions
      WHERE function_oid = target_oid FOR UPDATE;
    IF guard.function_oid IS NOT NULL AND guard.protected_body_md5 IS DISTINCT FROM md5(old_body) THEN
      RAISE EXCEPTION 'Listing mutation access guard has changed: %', target.signature;
    END IF;

    CASE target.flow
      WHEN 'native' THEN
        replacement := target.needle || $assignment$,
    price_varies = CASE
      WHEN (_input->>'priceCents')::integer <> 0
        OR _input->>'category' IN ('jobs', 'services', 'pets', 'other-real-estate') THEN false
      WHEN _input ? 'priceVaries' THEN coalesce(_input->'priceVaries' = 'true'::jsonb, false)
      ELSE price_varies
    END$assignment$;
      WHEN 'import' THEN
        replacement := $apply$IF i.status IN ('draft', 'needs_update') THEN
   UPDATE public.classified_listing_details
   SET price_varies=i.price_varies
   WHERE listing_id=result AND price_varies IS DISTINCT FROM i.price_varies;
 END IF;
 $apply$ || target.needle;
      WHEN 'keep' THEN
        replacement := $retain$UPDATE public.fb_marketplace_import_items SET
 price_varies=coalesce((SELECT price_varies FROM public.classified_listing_details WHERE listing_id=a.id),false),
 price_cents=CASE WHEN a.price_cents=0 AND EXISTS (
   SELECT 1 FROM public.classified_listing_details WHERE listing_id=a.id AND price_varies
 ) THEN 0 ELSE i.price_cents END,
 status='published'$retain$;
    END CASE;
    IF strpos(old_body, replacement) > 0 THEN CONTINUE; END IF;
    IF cardinality(string_to_array(old_body, target.needle)) <> 2
      OR (guard.function_oid IS NOT NULL
        AND cardinality(string_to_array(guard.original_definition, target.needle)) <> 2) THEN
      RAISE EXCEPTION 'Unexpected listing details write: %', target.signature;
    END IF;

    EXECUTE replace(old_definition, target.needle, replacement);
    SELECT prosrc, to_jsonb(p) - 'prosrc' INTO STRICT new_body, new_metadata
      FROM pg_proc p WHERE oid = target_oid;
    IF new_body IS DISTINCT FROM replace(old_body, target.needle, replacement)
      OR new_metadata IS DISTINCT FROM old_metadata THEN
      RAISE EXCEPTION 'Unexpected listing mutation change: %', target.signature;
    END IF;
    IF guard.function_oid IS NOT NULL THEN
      UPDATE public.account_access_protected_functions
      SET original_definition = replace(guard.original_definition, target.needle, replacement),
          protected_body_md5 = md5(new_body), protected_at = now()
      WHERE function_oid = target_oid;
    END IF;
  END LOOP;
  IF public.account_access_coverage() IS DISTINCT FROM coverage THEN
    RAISE EXCEPTION 'Listing mutation access coverage has changed';
  END IF;
END $migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;
