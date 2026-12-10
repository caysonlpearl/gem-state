-- Keep the seller's RV specs with their existing category details.
ALTER TABLE public.classified_listing_details
  ADD COLUMN rv_make_key text GENERATED ALWAYS AS (
    regexp_replace(regexp_replace(lower(btrim(vehicle_make)), '\s+rvs?$', ''), '[^a-z0-9]', '', 'g')
  ) STORED,
  ADD COLUMN rv_length numeric GENERATED ALWAYS AS (
    CASE WHEN item_details->>'rvLength' ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' THEN (item_details->>'rvLength')::numeric END
  ) STORED,
  ADD COLUMN rv_sleeps integer GENERATED ALWAYS AS (
    CASE WHEN item_details->>'rvSleeps' ~ '^[0-9]{1,2}$' THEN (item_details->>'rvSleeps')::integer END
  ) STORED,
  ADD COLUMN rv_slide_outs integer GENERATED ALWAYS AS (
    CASE WHEN item_details->>'rvSlideOuts' ~ '^[0-9]{1,2}$' THEN (item_details->>'rvSlideOuts')::integer END
  ) STORED,
  ADD COLUMN rv_dry_weight integer GENERATED ALWAYS AS (
    CASE WHEN item_details->>'rvDryWeight' ~ '^[0-9]{1,6}$' THEN (item_details->>'rvDryWeight')::integer END
  ) STORED;

-- Start with the existing public projection so publication, hidden/sold
-- controls, redaction, account checks and photo limits still apply.
CREATE FUNCTION public.read_published_dealer_inventory(
  _record_id uuid, _dealer_slug text, _full_photos boolean, _rv_specs boolean
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  feed jsonb := public.read_published_dealer_inventory(_record_id, _dealer_slug, _full_photos);
BEGIN
  IF NOT coalesce(_rv_specs, false) THEN
    RETURN feed;
  END IF;
  RETURN jsonb_set(feed, '{vehicles}', (
    SELECT coalesce(jsonb_agg(
      CASE WHEN r.id IS NOT NULL THEN public_row.vehicle || jsonb_build_object(
        'category_slug', 'rvs-campers',
        'item_details', coalesce(public_row.vehicle->'item_details','{}'::jsonb)
          || jsonb_strip_nulls(jsonb_build_object(
            'itemType',nullif(r.raw_record->>'item_type',''),
            'rvLength',nullif(r.raw_record->>'rvLength',''),
            'rvSleeps',nullif(r.raw_record->>'rvSleeps',''),
            'rvSlideOuts',nullif(r.raw_record->>'rvSlideOuts',''),
            'rvDryWeight',nullif(r.raw_record->>'rvDryWeight','')
          ))
      ) ELSE public_row.vehicle END ORDER BY public_row.position
    ), '[]'::jsonb)
    FROM jsonb_array_elements(feed->'vehicles') WITH ORDINALITY AS public_row(vehicle, position)
    LEFT JOIN public.dealer_inventory_records r ON r.id=(public_row.vehicle->>'id')::uuid
      AND r.raw_record->>'category_slug'='rvs-campers'
  ));
END;
$$;
REVOKE ALL ON FUNCTION public.read_published_dealer_inventory(uuid,text,boolean,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_published_dealer_inventory(uuid,text,boolean,boolean)
  TO anon, authenticated, service_role;
