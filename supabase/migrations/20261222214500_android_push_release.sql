begin;

alter table public.mobile_controls
  add column android_push_enabled boolean not null default false,
  add column android_push_test_user uuid,
  add column android_push_test_until timestamptz,
  add constraint android_push_test_pair check (
    (android_push_test_user is null) = (android_push_test_until is null)
  );
alter table public.mobile_push_outbox add column tapped_at timestamptz;

-- An expiring internal test can register and send with the public switch off.
-- The existing iOS switch remains independent.
create function public.mobile_push_available(_platform text, _user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case _platform
      when 'android' then c.android_push_enabled or coalesce(
        _user = c.android_push_test_user and c.android_push_test_until > now(), false
      )
      when 'ios' then c.push_enabled
      else false
    end
    from public.mobile_controls c where c.id
  ), false);
$$;

create function public.claim_mobile_push_delivery(_platforms text[])
returns setof public.mobile_push_outbox
language plpgsql security definer set search_path = '' as $$
begin
  update public.mobile_push_outbox p set status = 'failed', lease_until = null
  from public.mobile_push_devices d
  where p.device_id = d.id and p.user_id = d.user_id and d.platform = any(_platforms)
    and p.attempts >= 8 and p.status = 'processing' and p.lease_until < now();

  return query with candidate as (
    select p.id
    from public.mobile_push_outbox p
    join public.mobile_push_devices d on d.id = p.device_id and d.user_id = p.user_id
    where d.platform = any(_platforms) and public.mobile_push_available(d.platform, p.user_id)
      and p.attempts < 8 and p.available_at <= now()
      and (p.status = 'pending' or (p.status = 'processing' and p.lease_until < now()))
    order by p.available_at, p.id for update of p skip locked limit 1
  )
  update public.mobile_push_outbox p
  set status = 'processing', attempts = p.attempts + 1,
      lease_id = gen_random_uuid(), lease_until = now() + interval '2 minutes'
  from candidate where p.id = candidate.id returning p.*;
end $$;

revoke all on function public.mobile_push_available(text, uuid),
  public.claim_mobile_push_delivery(text[]) from public, anon, authenticated;
grant execute on function public.mobile_push_available(text, uuid),
  public.claim_mobile_push_delivery(text[]) to service_role;
notify pgrst, 'reload schema';

commit;
