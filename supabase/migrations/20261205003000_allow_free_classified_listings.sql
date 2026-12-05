-- Keep the paid price range and allow zero for classifieds and seller imports.
-- Reuse the listing RPCs so approval, ownership and audit events run as usual.
BEGIN;
SET LOCAL search_path = '';
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

DO $migration$
DECLARE
  target record;
  target_oid oid;
  original_predicate constant text := '_price_cents < 100 OR _price_cents > 1000000000';
  free_predicate constant text := '(_price_cents <> 0 AND _price_cents < 100) OR _price_cents > 1000000000';
  updated_predicate text;
  old_message constant text := 'Enter a listing price between $1 and $10,000,000';
  new_message constant text := 'Enter $0 for free or a listing price between $1 and $10,000,000';
  old_body text;
  new_body text;
  old_definition text;
  old_metadata jsonb;
  new_metadata jsonb;
  guard public.account_access_protected_functions;
  coverage jsonb := public.account_access_coverage();
BEGIN
  FOR target IN SELECT * FROM (VALUES
    ('public.create_classified_listing(text,text,uuid,integer,public.item_condition,text,text,text,text,text,numeric,numeric,numeric,numeric,text[],text[],jsonb)', true, false),
    ('public.update_classified_listing(uuid,text,text,uuid,integer,public.item_condition,text,text,text,text,text,text,numeric,numeric,numeric,numeric,jsonb)', true, false),
    ('public.create_import_listing(uuid,uuid,text,text,uuid,integer,public.item_condition,text,text,text,text,text,numeric,numeric,numeric,numeric,text[],text[],jsonb)', false, false),
    ('public.update_ask(uuid,integer,public.item_condition,text,numeric,numeric,numeric,numeric)', true, true)
  ) AS targets(signature, has_guard, shared_ask_rpc)
  LOOP
    target_oid := to_regprocedure(target.signature);
    IF target_oid IS NULL THEN
      RAISE EXCEPTION 'Missing listing price function: %', target.signature;
    END IF;

    SELECT prosrc, pg_get_functiondef(oid), to_jsonb(p) - 'prosrc'
      INTO STRICT old_body, old_definition, old_metadata FROM pg_proc p WHERE oid = target_oid;
    SELECT * INTO guard FROM public.account_access_protected_functions
      WHERE function_oid = target_oid FOR UPDATE;
    IF target.has_guard THEN
      IF guard.protected_body_md5 IS DISTINCT FROM md5(old_body) THEN
        RAISE EXCEPTION 'Listing price function access guard has changed: %', target.signature;
      END IF;
    ELSIF guard.function_oid IS NOT NULL
      OR has_function_privilege('anon', target_oid, 'EXECUTE')
      OR has_function_privilege('authenticated', target_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Import price function privileges have changed';
    END IF;

    updated_predicate := free_predicate;
    -- The shared Ask editor continues to require a paid price for catalog offers.
    IF target.shared_ask_rpc THEN
      updated_predicate := free_predicate || $predicate$ OR (_price_cents = 0 AND NOT EXISTS (
    SELECT 1
    FROM public.classified_listing_details d
    JOIN public.asks a ON a.id = d.listing_id
    WHERE a.id = _ask_id AND a.seller_id = uid
  ))$predicate$;
    END IF;

    IF strpos(old_body, updated_predicate) > 0
      AND (NOT target.has_guard OR strpos(guard.original_definition, updated_predicate) > 0)
      AND strpos(old_body, original_predicate) = 0 THEN
      CONTINUE;
    END IF;
    IF cardinality(string_to_array(old_body, original_predicate)) <> 2
      OR (target.has_guard AND cardinality(string_to_array(guard.original_definition, original_predicate)) <> 2) THEN
      RAISE EXCEPTION 'Listing price validation has changed: %', target.signature;
    END IF;

    EXECUTE replace(replace(old_definition, original_predicate, updated_predicate), old_message, new_message);
    SELECT prosrc, to_jsonb(p) - 'prosrc' INTO STRICT new_body, new_metadata
      FROM pg_proc p WHERE oid = target_oid;
    IF new_body IS DISTINCT FROM replace(replace(old_body, original_predicate, updated_predicate), old_message, new_message)
      OR new_metadata IS DISTINCT FROM old_metadata THEN
      RAISE EXCEPTION 'Unexpected listing price function change: %', target.signature;
    END IF;

    IF target.has_guard THEN
      UPDATE public.account_access_protected_functions
      SET original_definition = replace(replace(guard.original_definition, original_predicate, updated_predicate), old_message, new_message),
          protected_body_md5 = md5(new_body), protected_at = now()
      WHERE function_oid = target_oid;
    END IF;
  END LOOP;

  IF public.account_access_coverage() IS DISTINCT FROM coverage THEN
    RAISE EXCEPTION 'Listing price function access coverage has changed';
  END IF;
END $migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;
