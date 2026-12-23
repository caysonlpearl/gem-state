begin;

alter table public.shopping_inventory
  add column saved_search_withdrawn boolean not null default false,
  add column saved_search_tracked boolean not null default false;
alter table public.shopping_inventory alter column saved_search_tracked set default true;

create table public.shopping_saved_search_changes (
  id uuid primary key default gen_random_uuid(),
  listing_id text not null,
  observed_at timestamptz not null default statement_timestamp(),
  previous_card jsonb,
  current_card jsonb not null,
  new_listing boolean not null default false,
  processed_at timestamptz
);
create index shopping_saved_search_changes_pending
  on public.shopping_saved_search_changes(observed_at,id) where processed_at is null;
create index shopping_saved_search_changes_retention
  on public.shopping_saved_search_changes(observed_at);
alter table public.shopping_saved_search_changes enable row level security;
revoke all on public.shopping_saved_search_changes from public, anon, authenticated;
grant select, update, delete on public.shopping_saved_search_changes to service_role;

create function public.record_shopping_saved_search_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  before_match jsonb;
  after_match jsonb;
  ignored_fields text[] := array['priceLabel','gallery','businessAttribution','discoverySellerKey',
    'isFeatured','externalHome','externalVehicle','externalJob'];
begin
  if tg_op = 'INSERT' then
    if new.valid_until > statement_timestamp() then
      insert into public.shopping_saved_search_changes(listing_id, observed_at, current_card, new_listing)
        values(new.listing_id,new.first_seen_at,new.card || jsonb_build_object('priceCents',new.price_cents),true);
    else
      update public.shopping_inventory set saved_search_withdrawn=true where listing_id=new.listing_id;
    end if;
    return null;
  end if;
  -- The inventory sweep explicitly shortens availability when a listing disappears.
  -- Expiration during a stale feed outage alone does not make a returning card new.
  if new.valid_until <= statement_timestamp() then
    if not old.saved_search_withdrawn and new.valid_until < old.valid_until then
      update public.shopping_inventory set saved_search_withdrawn=true where listing_id=new.listing_id;
    end if;
    return null;
  end if;

  before_match := (old.card - ignored_fields) ||
    jsonb_build_object('priceCents',old.price_cents,'imageUrl',nullif(old.card->>'imageUrl','') is not null);
  after_match := (new.card - ignored_fields) ||
    jsonb_build_object('priceCents',new.price_cents,'imageUrl',nullif(new.card->>'imageUrl','') is not null);

  if old.saved_search_withdrawn or before_match is distinct from after_match then
    -- Preserve any still-unprocessed initial observation from before deployment.
    -- It shares the original event key with the inventory recovery sweep.
    if not old.saved_search_tracked and not old.saved_search_withdrawn
       and old.first_seen_at > statement_timestamp() - interval '7 days' then
      insert into public.shopping_saved_search_changes(listing_id, observed_at, current_card, new_listing)
        values(old.listing_id,old.first_seen_at,old.card || jsonb_build_object('priceCents',old.price_cents),true);
    end if;
    if not old.saved_search_tracked or old.saved_search_withdrawn then
      update public.shopping_inventory
        set saved_search_tracked=true, saved_search_withdrawn=false where listing_id=new.listing_id;
    end if;
    insert into public.shopping_saved_search_changes(listing_id, previous_card, current_card)
      values(new.listing_id,
        case when not old.saved_search_withdrawn then old.card || jsonb_build_object('priceCents',old.price_cents) end,
        new.card || jsonb_build_object('priceCents',new.price_cents));
  end if;
  return null;
end $$;
revoke all on function public.record_shopping_saved_search_change() from public, anon, authenticated;
create trigger shopping_inventory_saved_search_changes
after insert or update of card, price_cents, valid_until, last_seen_at on public.shopping_inventory
for each row execute function public.record_shopping_saved_search_change();

create function public.guard_shopping_inventory_observation()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.last_seen_at < old.last_seen_at then return null; end if;
  return new;
end $$;
revoke all on function public.guard_shopping_inventory_observation() from public, anon, authenticated;
create trigger shopping_inventory_observation_order
before update of last_seen_at on public.shopping_inventory
for each row execute function public.guard_shopping_inventory_observation();

commit;
