BEGIN;

CREATE SEQUENCE public.managed_seller_username_number START WITH 1000;

CREATE FUNCTION public.next_managed_seller_username() RETURNS text
LANGUAGE sql VOLATILE SET search_path = public, pg_temp AS $$
  SELECT (ARRAY['Quiet','Amber','Clever','Sunny','Gentle','Bright','Merry','Rustic',
                'Silver','Lucky','Calm','Copper','Golden','Breezy','Kind','Steady'])
           [1 + (number % 16)::int]
      || (ARRAY['Otter','Wren','Finch','Cedar','Aspen','Badger','Sparrow','Raven',
                'Fox','Marmot','Lark','Willow','Pine','Heron','Meadow','Robin'])
           [1 + ((number / 16 + number) % 16)::int]
      || number::text
  FROM nextval('public.managed_seller_username_number') AS number;
$$;

REVOKE ALL ON FUNCTION public.next_managed_seller_username() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_managed_seller_username() TO service_role;
GRANT USAGE ON SEQUENCE public.managed_seller_username_number TO service_role;

ALTER TABLE public.managed_import_sellers
  ADD COLUMN public_username text NOT NULL DEFAULT public.next_managed_seller_username(),
  ADD UNIQUE (public_username);

-- Only dedicated import accounts can take the alias as their profile name.
-- Legacy imports linked to a member use the alias on their imported listing.
CREATE FUNCTION public.apply_managed_seller_username() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.claimed_at IS NULL THEN
    UPDATE public.profiles p SET display_name = NEW.public_username
    FROM auth.users u
    WHERE p.id = NEW.owner_user_id AND u.id = p.id
      AND u.raw_app_meta_data->>'managed_import' = 'true';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_managed_seller_username() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER apply_managed_seller_username
AFTER INSERT ON public.managed_import_sellers
FOR EACH ROW EXECUTE FUNCTION public.apply_managed_seller_username();

UPDATE public.profiles p SET display_name = m.public_username
FROM public.managed_import_sellers m JOIN auth.users u ON u.id = m.owner_user_id
WHERE p.id = m.owner_user_id AND m.claimed_at IS NULL
  AND u.raw_app_meta_data->>'managed_import' = 'true';

CREATE OR REPLACE FUNCTION public.managed_seller_public_status(_user uuid, _listing uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce((
    SELECT jsonb_build_object('managed', true, 'username', m.public_username)
    FROM public.managed_import_sellers m
    JOIN public.fb_marketplace_import_items i ON i.source_profile_url = m.source_profile_url
    WHERE m.owner_user_id = _user AND m.claimed_at IS NULL
      AND i.listing_id = _listing AND i.seller_id = _user
    ORDER BY m.created_at, m.id
    LIMIT 1
  ), jsonb_build_object('managed', false));
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
