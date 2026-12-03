-- Record a seller's request even if Bluebird has never imported their listings.
CREATE OR REPLACE FUNCTION public.set_import_source_archived(_profile text, _actor uuid, _archived boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.assert_import_operator(_actor);
  PERFORM pg_advisory_xact_lock(hashtextextended(_profile, 0));
  IF _profile !~ '^https://www[.]facebook[.]com/marketplace/profile/[0-9]+/$'
    AND NOT EXISTS (SELECT 1 FROM public.fb_marketplace_import_batches WHERE source_profile_url = _profile)
    AND NOT EXISTS (SELECT 1 FROM public.managed_import_sellers WHERE source_profile_url = _profile)
  THEN RAISE EXCEPTION 'Imported seller not found'; END IF;
  INSERT INTO public.import_source_archives(source_profile_url, archived_at, changed_by)
  VALUES (_profile, CASE WHEN _archived THEN now() END, _actor)
  ON CONFLICT (source_profile_url) DO UPDATE
    SET archived_at = excluded.archived_at, changed_at = now(), changed_by = _actor;
  INSERT INTO public.import_seller_audit(managed_seller_id, actor_id, action, details)
  SELECT id, _actor, CASE WHEN _archived THEN 'import_removed' ELSE 'import_restored' END,
    jsonb_build_object('profile', _profile)
  FROM public.managed_import_sellers WHERE source_profile_url = _profile;
END $$;
