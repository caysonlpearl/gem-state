-- Profile settings update the member row, and the public storefront requires it.
-- Create the empty row at identity confirmation so neither flow can silently
-- succeed without a profile. The member still chooses all public profile fields.
CREATE FUNCTION public.initialize_verified_member_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id)
  VALUES (NEW.id)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.initialize_verified_member_profile()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER initialize_verified_member_profile
AFTER INSERT OR UPDATE OF email_confirmed_at, phone_confirmed_at ON auth.users
FOR EACH ROW
WHEN (
  NEW.deleted_at IS NULL
  AND NOT NEW.is_anonymous
  AND (NEW.email_confirmed_at IS NOT NULL OR NEW.phone_confirmed_at IS NOT NULL)
)
EXECUTE FUNCTION public.initialize_verified_member_profile();

INSERT INTO public.profiles (id)
SELECT member.id
FROM auth.users AS member
WHERE member.deleted_at IS NULL
  AND NOT member.is_anonymous
  AND (member.email_confirmed_at IS NOT NULL OR member.phone_confirmed_at IS NOT NULL)
  AND NOT EXISTS (
    SELECT 1 FROM public.mobile_account_deletions AS deletion
    WHERE deletion.user_id = member.id
  )
ON CONFLICT (id) DO NOTHING;
