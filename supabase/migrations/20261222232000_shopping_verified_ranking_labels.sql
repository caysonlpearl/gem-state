begin;

-- Match the For You report. A thread shell is not a buyer contact,
-- and repeated exposures must not all claim the same inquiry.
create or replace function public.shopping_training_rows()
returns table(subject text, session text, listing text, context jsonb, contact boolean)
language sql stable security definer set search_path=public,pg_temp as $$
  with verified_connections as materialized (
    select impression_id from public.shopping_attributed_connections()
  )
  select e.subject, e.session_id::text, e.listing_id, e.context,
    c.impression_id is not null or exists (
      select from public.shopping_events p
      where p.subject=e.subject and p.listing_id=e.listing_id
        and p.kind='purchase' and p.context->>'source' in ('verified_orders','verified_verified_sales')
        and p.occurred_at>=e.occurred_at and p.occurred_at<e.occurred_at+interval '7 days'
    )
  from public.shopping_events e
  join public.shopping_privacy privacy on privacy.subject=e.subject and privacy.personalization
  left join verified_connections c on c.impression_id=e.id
  where e.kind='impression' and e.context->>'source'='recommendation'
    and e.context->'visible'='true'::jsonb
    and e.occurred_at>=greatest(privacy.history_after, now()-interval '30 days')
    and e.occurred_at<now()-interval '7 days'
    and not exists(select from public.mobile_account_deletions d where d.user_id=e.user_id)
  order by e.occurred_at desc,e.id desc limit 10000
$$;
revoke all on function public.shopping_training_rows() from public,anon,authenticated;
grant execute on function public.shopping_training_rows() to service_role;

commit;
