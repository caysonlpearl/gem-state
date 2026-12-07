-- Keep exact-item photo validation for all other imports and self-service listings.
BEGIN;
SET LOCAL search_path = '';
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

DO $migration$
DECLARE
  create_oid oid := to_regprocedure('public.create_import_listing(uuid,uuid,text,text,uuid,integer,public.item_condition,text,text,text,text,text,numeric,numeric,numeric,numeric,text[],text[],jsonb)');
  apply_oid oid := to_regprocedure('public.apply_managed_import_item_core_20261020(uuid,uuid,text[])');
  photo_check constant text := $old$IF coalesce(cardinality(_evidence_paths), 0) NOT BETWEEN 1 AND 8
     OR coalesce(cardinality(_public_media_paths), 0) NOT BETWEEN 1 AND 8 THEN$old$;
  scoped_check constant text := $new$IF (coalesce(cardinality(_evidence_paths), 0) NOT BETWEEN 1 AND 8
     OR coalesce(cardinality(_public_media_paths), 0) NOT BETWEEN 1 AND 8)
     AND NOT (
       coalesce(current_setting('bluebird.import_without_photos', true), '') = 'schows'
       AND coalesce(cardinality(_evidence_paths), -1) = 0
       AND coalesce(cardinality(_public_media_paths), -1) = 0
     ) THEN$new$;
  create_call constant text := 'result:=public.create_import_listing(';
  after_create constant text := 'UPDATE public.classified_listing_details SET state=upper(btrim(i.state)) WHERE listing_id=result;';
  enable_scope constant text := $before$PERFORM set_config('bluebird.import_without_photos', CASE WHEN i.source_profile_url='https://www.schows.com/inventory/' THEN 'schows' ELSE '' END, true);
 result:=public.create_import_listing($before$;
  clear_scope constant text := $after$UPDATE public.classified_listing_details SET state=upper(btrim(i.state)) WHERE listing_id=result;
 PERFORM set_config('bluebird.import_without_photos', '', true);$after$;
  create_definition text;
  apply_definition text;
BEGIN
  IF create_oid IS NULL OR apply_oid IS NULL THEN
    RAISE EXCEPTION 'Managed import functions are missing';
  END IF;
  IF has_function_privilege('anon', create_oid, 'EXECUTE')
    OR has_function_privilege('authenticated', create_oid, 'EXECUTE')
    OR has_function_privilege('anon', apply_oid, 'EXECUTE')
    OR has_function_privilege('authenticated', apply_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'Managed import function grants changed';
  END IF;

  create_definition := pg_get_functiondef(create_oid);
  apply_definition := pg_get_functiondef(apply_oid);
  IF strpos(create_definition, scoped_check) > 0
    AND strpos(apply_definition, enable_scope) > 0
    AND strpos(apply_definition, clear_scope) > 0 THEN
    RETURN;
  END IF;
  IF cardinality(string_to_array(create_definition, photo_check)) <> 2
    OR cardinality(string_to_array(apply_definition, create_call)) <> 2
    OR cardinality(string_to_array(apply_definition, after_create)) <> 2
    OR strpos(create_definition, 'bluebird.import_without_photos') > 0
    OR strpos(apply_definition, 'bluebird.import_without_photos') > 0 THEN
    RAISE EXCEPTION 'Managed import implementation changed; inspect before replacing';
  END IF;

  EXECUTE replace(create_definition, photo_check, scoped_check);
  EXECUTE replace(replace(apply_definition, create_call, enable_scope), after_create, clear_scope);
END
$migration$;

COMMIT;
