-- AutoManager's approved HTTPS vehicle links use /vehicle-details/.
-- Preserve the existing RPC's publication, account, and moderation rules.
DO $$
DECLARE
  existing_definition text := pg_get_functiondef(
    'public.read_published_dealer_inventory(uuid,text,boolean)'::regprocedure
  );
  original constant text := $rule$WHEN split_part(r.raw_record->>'url','?',1) LIKE p.website || '/inventory/%'$rule$;
  updated constant text := $rule$WHEN split_part(r.raw_record->>'url','?',1) LIKE p.website || '/inventory/%'
        OR (
          left(split_part(r.raw_record->>'url','?',1), length(p.website)) = p.website
          AND substr(split_part(r.raw_record->>'url','?',1), length(p.website) + 1)
            ~ '^/vehicle-details/[A-Za-z0-9-]+/?$'
        )$rule$;
BEGIN
  IF strpos(existing_definition, updated) = 0 THEN
    IF strpos(existing_definition, original) = 0 THEN
      RAISE EXCEPTION 'Unexpected dealer inventory source URL projection';
    END IF;
    EXECUTE replace(existing_definition, original, updated);
  END IF;
END
$$;
