begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

create table if not exists public.marketplace_message_email_outbox (
  message_id uuid primary key references public.conversation_messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  attempts integer not null default 0,
  lease_token uuid,
  status text not null default 'queued'
    check (status in ('queued','sent','skipped','failed'))
);
alter table public.marketplace_message_email_outbox enable row level security;
revoke all on public.marketplace_message_email_outbox from public, anon, authenticated;
grant select, insert, update, delete on public.marketplace_message_email_outbox to service_role;
create index if not exists marketplace_message_email_due
  on public.marketplace_message_email_outbox(next_attempt_at, message_id) where status = 'queued';

create or replace function public.enqueue_marketplace_message_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Imported inquiries already went through their own notification path.
  if new.source_inquiry_id is null then
    insert into public.marketplace_message_email_outbox(message_id)
      values (new.id) on conflict (message_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.enqueue_marketplace_message_email() from public, anon, authenticated;
drop trigger if exists marketplace_message_email_enqueue on public.conversation_messages;
create trigger marketplace_message_email_enqueue after insert on public.conversation_messages
  for each row execute function public.enqueue_marketplace_message_email();

create or replace function public.claim_marketplace_message_email(
  p_message uuid default null, p_limit integer default 8
) returns table(message_id uuid, attempts integer, lease_token uuid)
language sql volatile security invoker set search_path = '' as $$
  with due as (
    select q.message_id
    from public.marketplace_message_email_outbox q
    where q.status = 'queued' and q.next_attempt_at <= now() and q.attempts < 5
      and q.created_at >= now() - interval '8 hours'
      and (p_message is null or q.message_id = p_message)
    order by q.next_attempt_at, q.message_id
    limit greatest(1, least(coalesce(p_limit, 8), 8))
    for update skip locked
  )
  update public.marketplace_message_email_outbox q
  set attempts = q.attempts + 1, lease_token = gen_random_uuid(),
      next_attempt_at = now() + interval '2 minutes'
  from due where q.message_id = due.message_id
  returning q.message_id, q.attempts, q.lease_token;
$$;
revoke all on function public.claim_marketplace_message_email(uuid,integer) from public, anon, authenticated;
grant execute on function public.claim_marketplace_message_email(uuid,integer) to service_role;
notify pgrst, 'reload schema';
commit;
