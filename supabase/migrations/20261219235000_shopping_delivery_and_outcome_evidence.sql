-- Delivery evidence is separate from inbox and queue completion. A signed
-- provider receipt can arrive before the sender stores its acknowledgement.
alter table public.shopping_deliveries add column provider_delivered_at timestamptz;

create function public.record_shopping_email_feedback(
  _receipt_id text, _kind text, _provider_id text, _tagged_delivery uuid
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  delivery public.shopping_deliveries%rowtype;
  inserted text;
  precedence constant text[] := array[
    'email.sent', 'email.delivery_delayed', 'email.failed', 'email.delivered',
    'email.suppressed', 'email.bounced', 'email.complained'
  ];
begin
  if nullif(_receipt_id, '') is null or length(_receipt_id) > 200
    or nullif(_provider_id, '') is null or length(_provider_id) > 200
    or array_position(precedence, _kind) is null then
    return;
  end if;

  select * into delivery from public.shopping_deliveries
  where provider_id = _provider_id for update;
  if not found and _tagged_delivery is not null then
    select * into delivery from public.shopping_deliveries
    where id = _tagged_delivery and (provider_id is null or provider_id = _provider_id)
    for update;
  end if;
  if delivery.id is null then return; end if;

  insert into public.shopping_email_receipts(id, kind) values (_receipt_id, _kind)
  on conflict (id) do nothing returning id into inserted;
  if inserted is null then return; end if;

  update public.shopping_deliveries
  set provider_id = _provider_id,
      provider_status = case
        when coalesce(array_position(precedence, delivery.provider_status), 0)
           > array_position(precedence, _kind) then delivery.provider_status
        else _kind
      end,
      provider_delivered_at = case when _kind = 'email.delivered'
        then coalesce(provider_delivered_at, statement_timestamp()) else provider_delivered_at end
  where id = delivery.id;

  if _kind in ('email.complained', 'email.bounced', 'email.suppressed') then
    update public.shopping_accounts set delivery_blocked = true where user_id = delivery.user_id;
    update public.shopping_queue set status = 'suppressed'
    where user_id = delivery.user_id and status in ('pending', 'processing');
  end if;
end;
$$;
revoke all on function public.record_shopping_email_feedback(text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.record_shopping_email_feedback(text,text,text,uuid)
  to service_role;

create index shopping_events_recent_inquiries
  on public.shopping_events(occurred_at desc) where kind = 'inquiry' and user_id is not null;

-- Use only server-recorded inquiry events. Credit one qualified connection per
-- buyer/listing to the latest preceding viewable ranked result within seven days.
-- Replies are verified by the participant identity and timing, never by message text.
create function public.shopping_attributed_connections()
returns table(impression_id uuid, inquiry_id uuid, seller_replied boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with contacts as (
    select e.id, e.subject, e.user_id, e.listing_id, coalesce(first_message.created_at, e.occurred_at) as occurred_at,
           c.id as conversation_id, c.seller_id, p.history_after
    from public.shopping_events e
    join public.shopping_privacy p on p.subject = e.subject and p.personalization
    left join public.conversations c on c.id = e.id and c.buyer_id = e.user_id
      and coalesce(c.listing_id::text, 'dealerfeed-' || c.dealer_inventory_record_id::text)
        = e.listing_id and e.context->>'source' = 'verified_conversations'
    left join public.listing_inquiries i on i.id = e.id and i.buyer_id = e.user_id
      and i.listing_id::text = e.listing_id and e.context->>'source' = 'verified_listing_inquiries'
    left join public.asks a on a.id = coalesce(c.listing_id, i.listing_id)
    left join lateral (
      select m.created_at from public.conversation_messages m
      where m.conversation_id = c.id and m.sender_id = c.buyer_id
      order by m.created_at
      limit 1
    ) first_message on true
    where e.kind = 'inquiry' and e.user_id is not null and e.subject = 'u:' || e.user_id::text
      and e.occurred_at >= greatest(p.history_after, now() - interval '30 days')
      and not exists (select 1 from public.mobile_account_deletions x where x.user_id = e.user_id)
      and (a.is_demo = false or (c.listing_id is null and c.dealer_inventory_record_id is not null))
      and (i.id is not null or first_message.created_at is not null)
  ), attributed as (
    select distinct on (c.user_id, c.listing_id)
      result.id as impression_id, c.id as inquiry_id, c.conversation_id, c.seller_id, c.occurred_at
    from contacts c
    cross join lateral (
      select o.id
      from public.shopping_events o
      where o.subject = c.subject and o.user_id = c.user_id and o.listing_id = c.listing_id
        and o.kind = 'impression' and o.context->>'source' = 'recommendation'
        and o.context->'visible' = 'true'::jsonb
        and jsonb_typeof(o.context->'position') = 'number'
        and nullif(o.context->>'model', '') is not null
        and o.context->>'rank_batch' ~ '^[0-9a-fA-F-]{36}$'
        and o.occurred_at between greatest(c.history_after, c.occurred_at - interval '7 days')
                              and c.occurred_at
      order by o.occurred_at desc, o.id desc
      limit 1
    ) result
    order by c.user_id, c.listing_id, c.occurred_at, c.id
  )
  select r.impression_id, r.inquiry_id, exists (
    select 1 from public.conversation_messages m
    where m.conversation_id = r.conversation_id and m.sender_id = r.seller_id
      and m.created_at >= r.occurred_at
      and m.created_at < r.occurred_at + interval '48 hours'
  ) from attributed r
$$;
revoke all on function public.shopping_attributed_connections()
  from public, anon, authenticated;
grant execute on function public.shopping_attributed_connections() to service_role;

create function public.shopping_foundation_report() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with queue as (
    select q.kind, q.status, q.available_at, n.created_at as published_at,
           case when jsonb_typeof(q.payload->'observed_ms') = 'number'
             then (q.payload->>'observed_ms')::double precision end as observed_ms
    from public.shopping_queue q
    left join public.notifications n on n.id = q.notification_id and n.user_id = q.user_id
      and n.kind = 'shopping_alert' and n.entity_id = q.id
    where q.created_at >= now() - interval '30 days'
  ), by_kind as (
    select kind, count(*) as queued, count(*) filter (where status = 'suppressed') as suppressed,
      count(*) filter (where published_at is not null) as inbox,
      count(*) filter (where status = 'failed') as failed,
      count(*) filter (where status in ('pending', 'processing') and available_at <= now()) as due,
      min(available_at) filter (where status in ('pending', 'processing') and available_at <= now()) as oldest_due,
      count(*) filter (where published_at is not null and observed_ms is not null) as timed,
      round((percentile_cont(0.95) within group (
        order by greatest(0, extract(epoch from published_at) * 1000 - observed_ms)
      ) filter (where published_at is not null and observed_ms is not null))::numeric) as p95_inbox_ms
    from queue group by kind
  )
  select jsonb_build_object(
    'alerts', (select coalesce(jsonb_agg(to_jsonb(k) order by k.kind), '[]'::jsonb) from by_kind k),
    'email', (select jsonb_build_object(
      'accepted', count(*) filter (where email_sent),
      'delivered', count(*) filter (where provider_delivered_at is not null or provider_status = 'email.delivered'),
      'bounced', count(*) filter (where provider_status = 'email.bounced'),
      'complained', count(*) filter (where provider_status = 'email.complained'),
      'failed', count(*) filter (where status = 'failed' or provider_status = 'email.failed')
    ) from public.shopping_deliveries where created_at >= now() - interval '30 days'),
    'impressions', (select jsonb_build_object(
      'viewable', count(*),
      'with_retrieval', count(*) filter (where context ? 'rank_retrieval')
    ) from public.shopping_events where kind = 'impression'
      and context->>'source' = 'recommendation' and context->'visible' = 'true'::jsonb
      and occurred_at >= now() - interval '30 days'),
    'connections', (select jsonb_build_object(
      'inquiries', count(*), 'seller_replies_within_48h', count(*) filter (where seller_replied)
    ) from public.shopping_attributed_connections())
  )
$$;
revoke all on function public.shopping_foundation_report() from public, anon, authenticated;
grant execute on function public.shopping_foundation_report() to service_role;

notify pgrst, 'reload schema';
