-- Prepare a fast, service-only inbox scan while keeping scheduling independent of deployment.
create index shopping_queue_requested_inbox_scan on public.shopping_queue(id)
  where requested and kind = 'match' and status in ('pending', 'processing');

create function public.pending_requested_shopping_inbox(_after uuid)
returns table(id uuid, user_id uuid)
language sql stable set search_path = public, pg_temp as $$
  select q.id, q.user_id
  from public.shopping_queue q
  where q.requested and q.kind = 'match' and q.status in ('pending', 'processing')
    and (_after is null or q.id > _after)
    and not exists (select 1 from public.notifications n where n.id = q.notification_id)
  order by q.id
  limit 500
$$;

revoke all on function public.pending_requested_shopping_inbox(uuid)
  from public, anon, authenticated;
grant execute on function public.pending_requested_shopping_inbox(uuid) to service_role;

notify pgrst, 'reload schema';
