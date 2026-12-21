create table public.shopping_listing_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id text not null,
  listing_title text not null check (length(listing_title) between 1 and 240),
  kind text not null check (kind in ('price','reminder')),
  target_cents bigint,
  remind_at timestamptz,
  revision uuid not null,
  enabled boolean not null default true,
  email boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id,listing_id,kind),
  check ((kind='price' and target_cents is not null and target_cents between 1 and 10000000000 and remind_at is null)
    or (kind='reminder' and target_cents is null and remind_at is not null))
);
create index shopping_inventory_first_seen_for_alerts on public.shopping_inventory(first_seen_at);
create index shopping_listing_alerts_active on public.shopping_listing_alerts(updated_at,id) where enabled;
alter table public.shopping_listing_alerts enable row level security;
revoke all on public.shopping_listing_alerts from public,anon,authenticated;
grant all on public.shopping_listing_alerts to service_role;

-- A stale edit or HTTP retry cannot undo a more recent edit, pause, or account change.
create function public.write_shopping_listing_alert(
  _user uuid, _listing text, _title text, _kind text, _target bigint, _remind_at timestamptz,
  _enabled boolean, _email boolean, _previous uuid, _revision uuid
) returns boolean language plpgsql set search_path=public,pg_temp as $$
declare current_alert public.shopping_listing_alerts%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(_user::text, 21));
  if exists (select from public.mobile_account_deletions where user_id=_user) then return false; end if;
  select * into current_alert from public.shopping_listing_alerts
    where user_id=_user and listing_id=_listing and kind=_kind for update;
  if found then
    if current_alert.revision=_revision then return true; end if;
    if current_alert.revision is distinct from _previous then return false; end if;
    if not _enabled then
      update public.shopping_listing_alerts set enabled=false, revision=_revision, updated_at=now()
        where id=current_alert.id;
      return true;
    end if;
    if _email then
      insert into public.shopping_accounts(user_id) values (_user) on conflict do nothing;
    end if;
    update public.shopping_listing_alerts set listing_title=_title,target_cents=_target,
      remind_at=_remind_at,enabled=true,email=_email,revision=_revision,updated_at=now()
      where id=current_alert.id;
    return true;
  end if;
  if not _enabled or _previous is not null then return false; end if;
  if (select count(*) from public.shopping_listing_alerts where user_id=_user and enabled)>=100 then return false; end if;
  if _email then
    insert into public.shopping_accounts(user_id) values (_user) on conflict do nothing;
  end if;
  insert into public.shopping_listing_alerts(user_id,listing_id,listing_title,kind,target_cents,remind_at,email,revision)
    values (_user,_listing,_title,_kind,_target,_remind_at,_email,_revision);
  return true;
end $$;
revoke all on function public.write_shopping_listing_alert(uuid,text,text,text,bigint,timestamptz,boolean,boolean,uuid,uuid) from public,anon,authenticated;
grant execute on function public.write_shopping_listing_alert(uuid,text,text,text,bigint,timestamptz,boolean,boolean,uuid,uuid) to service_role;

-- Treat a live native asking price as authoritative and use fresh cached cards for partners.
create function public.current_shopping_alert_price(_listing text) returns bigint
language sql stable set search_path=public,pg_temp as $$
  select case when _listing ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    then (select a.price_cents from public.asks a join public.products p on p.id=a.product_id
          where a.id=_listing::uuid and a.status='active' and not a.is_demo and a.approved_at is not null
            and a.expires_at>now() and p.status='published' and a.currency='USD')
    else (select i.price_cents from public.shopping_inventory i where i.listing_id=_listing and i.valid_until>now()
          and coalesce(i.card->>'currency','USD')='USD') end;
$$;
revoke all on function public.current_shopping_alert_price(text) from public,anon,authenticated;
grant execute on function public.current_shopping_alert_price(text) to service_role;

create function public.queue_requested_listing_alerts() returns integer
language sql set search_path=public,pg_temp as $$
  with due as materialized (
    select a.*, public.current_shopping_alert_price(a.listing_id) as current_price
    from public.shopping_listing_alerts a
    where a.enabled and (a.kind='price' or a.remind_at between now()-interval '7 days' and now())
      and not exists (select from public.mobile_account_deletions d where d.user_id=a.user_id)
      and not exists (select from public.shopping_queue q where q.user_id=a.user_id and q.listing_id=a.listing_id
                      and q.event_key='request:'||a.revision::text)
  ), enqueued as (
    insert into public.shopping_queue(user_id,listing_id,kind,event_key,requested,payload)
    select user_id,listing_id,case when kind='price' then 'price_drop' else 'reminder' end,
      'request:'||revision::text,true,jsonb_build_object(
        'listing_alert_id',id,'revision',revision,'observed_ms',
        (extract(epoch from case when kind='reminder' then remind_at else statement_timestamp() end)*1000)::bigint,
        'campaign',case when kind='price' then 'watch_price' else 'requested_reminder' end,
        'expires_at',now()+interval '7 days')
    from due where current_price is not null and (kind='reminder' or current_price between 1 and target_cents)
    order by updated_at,id limit 1000
    on conflict (user_id,listing_id,event_key) do nothing returning id
  ) select count(*)::integer from enqueued;
$$;
revoke all on function public.queue_requested_listing_alerts() from public,anon,authenticated;
grant execute on function public.queue_requested_listing_alerts() to service_role;

-- Reopen a price request only when its earlier queue row was suppressed before any inbox delivery.
-- This lets a transient price reversal, expiry or partner outage recover without duplicate notices.
create function public.recover_requested_price_alerts() returns void
language sql set search_path=public,pg_temp as $$
  update public.shopping_queue q set status='pending',available_at=now(),delivery_id=null,
    payload=q.payload||jsonb_build_object('expires_at',now()+interval '7 days')
  from public.shopping_listing_alerts a
  where q.user_id=a.user_id and q.listing_id=a.listing_id and q.event_key='request:'||a.revision::text
    and q.status='suppressed' and a.enabled and a.kind='price'
    and not exists (select from public.notifications n where n.id=q.notification_id)
    and public.current_shopping_alert_price(a.listing_id) between 1 and a.target_cents;
$$;
revoke all on function public.recover_requested_price_alerts() from public,anon,authenticated;
grant execute on function public.recover_requested_price_alerts() to service_role;

create or replace function public.pending_requested_shopping_inbox(_after uuid)
returns table(id uuid,user_id uuid)
language sql stable set search_path=public,pg_temp as $$
  select q.id,q.user_id from public.shopping_queue q
  where q.requested and q.status in ('pending','processing')
    and (q.kind='match' or q.payload ? 'listing_alert_id')
    and (_after is null or q.id>_after)
    and not exists (select from public.notifications n where n.id=q.notification_id)
  order by q.id limit 500;
$$;
create index shopping_queue_requested_listing_inbox on public.shopping_queue(id)
  where requested and (payload ? 'listing_alert_id') and status in ('pending','processing');

create or replace function public.guard_shopping_notification() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare allowed boolean; suppressed timestamptz; explicitly_requested boolean;
  queued public.shopping_queue%rowtype; alert public.shopping_listing_alerts%rowtype; price bigint;
begin
  if new.kind<>'shopping_alert' then return new; end if;
  if not exists(select from public.shopping_controls where notifications) or
     exists(select from public.mobile_account_deletions where user_id=new.user_id) then return null; end if;
  select shopping_alerts,suppressed_at into allowed,suppressed from public.shopping_accounts
    where user_id=new.user_id for share;
  select * into queued from public.shopping_queue where id=new.entity_id and user_id=new.user_id;
  if queued.requested and queued.payload ? 'listing_alert_id' then
    select * into alert from public.shopping_listing_alerts where id::text=queued.payload->>'listing_alert_id'
      and user_id=new.user_id and listing_id=queued.listing_id for share;
    if not found or not alert.enabled or alert.revision::text is distinct from queued.payload->>'revision'
       or queued.status not in ('pending','processing') then return null; end if;
    price:=public.current_shopping_alert_price(alert.listing_id);
    if price is null or (alert.kind='price' and (price<=0 or price>alert.target_cents))
       or (alert.kind='reminder' and not (alert.remind_at between now()-interval '7 days' and now())) then return null; end if;
    return new;
  end if;
  select queued.requested and exists(select from public.saved_searches s where s.user_id=new.user_id
    and not s.paused and (suppressed is null or s.created_at>suppressed)
    and s.id::text in(select jsonb_array_elements_text(queued.payload->'search_ids'))) into explicitly_requested;
  if allowed is false and not coalesce(explicitly_requested,false) then return null; end if;
  return new;
end $$;

notify pgrst, 'reload schema';
