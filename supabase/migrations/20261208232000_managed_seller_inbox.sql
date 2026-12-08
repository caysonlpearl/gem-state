CREATE OR REPLACE FUNCTION public.read_managed_import_inbox(
  _actor uuid,
  _thread uuid DEFAULT NULL,
  _legacy boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.assert_import_operator(_actor);

  RETURN (
    WITH managed_listings AS MATERIALIZED (
      SELECT DISTINCT ON (i.listing_id, s.owner_user_id)
        i.listing_id, s.owner_user_id, s.display_name
      FROM public.managed_import_sellers s
      JOIN public.fb_marketplace_import_items i
        ON i.source_profile_url = s.source_profile_url AND i.seller_id = s.owner_user_id
      WHERE s.claimed_at IS NULL AND i.listing_id IS NOT NULL
      ORDER BY i.listing_id, s.owner_user_id, s.id
    ), recent_conversations AS (
      SELECT c.id, c.listing_id, m.display_name, m.owner_user_id,
        c.last_message_at AS last_activity_at,
        c.closed_at IS NULL AND NOT EXISTS (
          SELECT 1 FROM public.conversation_participants p
          WHERE p.conversation_id = c.id AND p.blocked_at IS NOT NULL
        ) AS can_reply
      FROM public.conversations c
      JOIN managed_listings m ON m.listing_id = c.listing_id AND m.owner_user_id = c.seller_id
      WHERE _thread IS NULL OR (NOT _legacy AND c.id = _thread)
      ORDER BY c.last_message_at DESC, c.id
      LIMIT 100
    ), open_inquiries AS (
      SELECT i.id, i.listing_id, m.display_name, i.created_at, i.message, i.buyer_name
      FROM public.listing_inquiries i
      JOIN managed_listings m ON m.listing_id = i.listing_id AND m.owner_user_id = i.seller_id
      WHERE i.status <> 'closed' AND (_thread IS NULL OR (_legacy AND i.id = _thread))
      ORDER BY i.created_at DESC, i.id
      LIMIT 100
    ), threads AS (
      SELECT c.id, c.listing_id, c.display_name, c.last_activity_at, false AS legacy, c.can_reply,
        CASE WHEN _thread IS NOT NULL THEN (
          SELECT jsonb_agg(jsonb_build_object(
            'id', msg.id,
            'label', coalesce(msg.sender_label, CASE WHEN msg.sender_id = c.owner_user_id THEN c.display_name ELSE 'Buyer' END),
            'body', msg.body,
            'createdAt', msg.created_at,
            'attachmentPath', msg.attachment_path
          ) ORDER BY msg.created_at, msg.id)
          FROM public.conversation_messages msg WHERE msg.conversation_id = c.id
        ) END AS messages
      FROM recent_conversations c
      UNION ALL
      SELECT i.id, i.listing_id, i.display_name, i.created_at, true, true,
        CASE WHEN _thread IS NOT NULL THEN jsonb_build_array(jsonb_build_object(
          'id', i.id, 'label', i.buyer_name, 'body', i.message, 'createdAt', i.created_at, 'attachmentPath', NULL
        )) END
      FROM open_inquiries i
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id,
      'title', coalesce(p.name, CASE WHEN t.legacy THEN 'Listing inquiry' ELSE 'Listing' END),
      'sellerName', t.display_name,
      'lastActivityAt', t.last_activity_at,
      'canReply', t.can_reply,
      'legacy', t.legacy,
      'messages', coalesce(t.messages, '[]'::jsonb)
    ) ORDER BY t.last_activity_at DESC, t.id), '[]'::jsonb)
    FROM threads t
    LEFT JOIN public.asks a ON a.id = t.listing_id
    LEFT JOIN public.products p ON p.id = a.product_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.read_managed_import_inbox(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_managed_import_inbox(uuid, uuid, boolean) TO service_role;
NOTIFY pgrst, 'reload schema';
