begin;

-- Supabase's legacy default privileges can grant anon directly in addition
-- to PUBLIC. Keep both creation entry points limited to signed-in roles.
do $$
declare
  signature regprocedure;
begin
  for signature in
    select p.oid::regprocedure
    from pg_catalog.pg_proc as p
    join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('create_classified_listing', 'create_free_pet_listing')
      and p.prokind = 'f'
  loop
    execute format('revoke execute on function %s from public, anon', signature);
  end loop;
end;
$$;

commit;
