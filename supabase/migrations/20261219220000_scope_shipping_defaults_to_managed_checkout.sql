-- The direct-contact RPC inserts a pending product and its classified variant
-- before inserting the ask. Classified detail and fulfillment rows follow the
-- ask insert, so they are unavailable inside this BEFORE INSERT trigger.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.apply_seller_shipping_defaults()'::regprocedure);
  original_gate constant text := 'IF NEW.in_hand AND NOT NEW.is_demo THEN';
  direct_contact_guard constant text := $guard$
  IF current_setting('parkvault.trusted_operation', true) = 'on'
     AND EXISTS (
       SELECT 1
       FROM public.products p
       JOIN public.product_variants v ON v.product_id = p.id
       WHERE p.id = NEW.product_id
         AND p.created_by = NEW.seller_id
         AND p.status = 'pending_review'
         AND v.id = NEW.variant_id
         AND v.sku_label = 'Classified item'
     )
  THEN
    NEW.ship_by_days := coalesce(NEW.ship_by_days, 7);
    RETURN NEW;
  END IF;

  $guard$;
BEGIN
  IF strpos(definition, direct_contact_guard) > 0 THEN
    RETURN;
  END IF;

  IF cardinality(string_to_array(definition, original_gate)) <> 2 THEN
    RAISE EXCEPTION 'Unexpected seller shipping trigger definition';
  END IF;

  EXECUTE replace(definition, original_gate, direct_contact_guard || original_gate);
END
$migration$;

COMMIT;
