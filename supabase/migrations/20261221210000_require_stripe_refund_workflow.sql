-- The manual order status menu does not call Stripe. A captured Stripe order
-- must close through the provider refund flow, which records confirmed refunds.
DO $migration$
DECLARE
  definition text;
  anchor constant text := '  IF _to = ''shipped'' THEN';
  safeguard constant text := $guard$
  IF _to IN ('refunded', 'cancelled') AND (
    o.stripe_captured_at IS NOT NULL
    OR EXISTS (
      SELECT 1 FROM public.order_payments AS payment
      WHERE payment.order_id = o.id
        AND payment.provider = 'stripe'
        AND payment.provider_status = 'succeeded'
        AND payment.kind IN ('capture', 'payment')
    )
  ) THEN
    RAISE EXCEPTION 'Close a captured Stripe order through the Stripe refund workflow.'
      USING ERRCODE = '23514';
  END IF;
$guard$;
BEGIN
  SELECT pg_get_functiondef(
    'public.admin_advance_order(uuid, public.order_status, text)'::regprocedure
  )
  INTO definition;

  IF split_part(definition, anchor, 2) = '' OR split_part(definition, anchor, 3) <> '' THEN
    RAISE EXCEPTION 'Could not identify the manual order transition guard.';
  END IF;

  EXECUTE replace(definition, anchor, safeguard || anchor);
END;
$migration$;
