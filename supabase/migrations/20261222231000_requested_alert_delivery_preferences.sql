begin;

create table public.requested_alert_delivery_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone boolean not null default true,
  email boolean not null default true,
  frequency text not null default 'as_requested' check (frequency in ('as_requested','daily')),
  time_zone text not null default 'America/Boise' check (char_length(time_zone) between 1 and 80),
  quiet_start smallint check (quiet_start between 0 and 1439),
  quiet_end smallint check (quiet_end between 0 and 1439),
  revision uuid not null default gen_random_uuid(),
  check ((quiet_start is null and quiet_end is null) or
    (quiet_start is not null and quiet_end is not null and quiet_start <> quiet_end))
);
alter table public.requested_alert_delivery_preferences enable row level security;
revoke all on public.requested_alert_delivery_preferences from public, anon, authenticated;
grant select, insert, update on public.requested_alert_delivery_preferences to service_role;

commit;
