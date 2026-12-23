/* eslint-disable @typescript-eslint/no-explicit-any -- private migration-backed queue */
import {
  interests,
  matchesShoppingSearch,
  reminderStep,
  shoppingPriceInterest,
  type ShoppingCard,
  type ShoppingEvent,
} from "./shopping-contract";
import {
  shoppingActivity,
  shoppingControls,
  shoppingDb,
  queueShopping,
  syncShoppingInventory,
  shoppingHoldout,
  shoppingPermission,
} from "./shopping.server";
import {
  matchSavedSearchChanges,
  type ChangeSavedSearch,
  type SavedSearchListingChange,
} from "./saved-search-listing-changes.ts";
import { readRequestedAlertDelivery } from "./requested-alert-delivery.server.ts";
import { nextRequestedDelivery } from "./requested-alert-delivery.ts";
import { sendTemplateEmail } from "./email-templates/send-email";
import { brand } from "@/config/brand";
import {
  shoppingDeliveryCandidates as deliveryCandidates,
  shoppingReminderProgress,
  completedReminder,
} from "./shopping-delivery-eligibility.ts";
import {
  campaignForItem,
  marketingDiscovery,
  marketingPrice,
  nextMarketingWindow,
  safeMarketingImage,
  variedMarketingCards,
  type MarketingCampaign,
} from "./shopping-marketing.ts";

function marketingReason(campaign: MarketingCampaign) {
  switch (campaign) {
    case "watch_price":
      return "At or below your target price";
    case "requested_reminder":
      return "A reminder you scheduled";
    case "saved_reminder":
      return "On your saved list";
    case "viewed_reminder":
      return "You viewed this listing more than once";
    case "local_finds":
      return "In a city you’ve been shopping in";
    case "category_finds":
      return "In a category you’ve explored";
    case "welcome":
      return "Explore Bluebird";
    case "comeback":
      return "New since your last visit";
    case "weekly_picks":
      return "Picked around your shopping interests";
    default:
      return "Similar to your shopping interests";
  }
}

async function all(db: any, table: string, selection = "*", filter = (query: any) => query) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const r = await filter(db.from(table).select(selection))
      .order(
        table === "shopping_accounts"
          ? "user_id"
          : table === "shopping_inventory"
            ? "listing_id"
            : "id",
      )
      .range(offset, offset + 499);
    if (r.error) throw Error(`Shopping ${table} read failed.`);
    rows.push(...r.data);
    if (r.data.length < 500) break;
  }
  return rows;
}
export async function shoppingAvailable(db: any, row: any) {
  if (!row || Date.parse(row.valid_until) <= Date.now()) return false;
  if (/^[0-9a-f-]{36}$/i.test(row.listing_id)) {
    const r = await db
      .from("asks")
      .select("id,products!inner(status)")
      .eq("id", row.listing_id)
      .eq("status", "active")
      .eq("is_demo", false)
      .not("approved_at", "is", null)
      .gt("expires_at", new Date().toISOString())
      .eq("products.status", "published")
      .maybeSingle();
    return !r.error && Boolean(r.data);
  }
  return true;
}
function savedSearchMatches(
  userId: string,
  searches: any[],
  cards: any[],
  account: any,
  readyAt: string | null,
  now: number,
) {
  const floor = Date.parse(readyAt ?? new Date(now).toISOString());
  const active = searches.filter(
    (s) =>
      s.user_id === userId &&
      !s.paused &&
      (!account?.suppressed_at || Date.parse(s.created_at) > Date.parse(account.suppressed_at)),
  );
  return cards.flatMap((row) => {
    const observed = Date.parse(row.first_seen_at);
    if (!(observed > floor)) return [];
    const matching = active.filter(
      (s) => observed > Date.parse(s.created_at) && matchesShoppingSearch(row.card, s.search ?? {}),
    );
    if (!matching.length) return [];
    return [
      {
        user_id: userId,
        listing_id: row.listing_id,
        kind: "match",
        event_key: "match",
        requested: true,
        payload: {
          search_ids: matching.map((s) => s.id),
          observed_ms: observed,
          campaign: "search_match",
          expires_at: new Date(now + 7 * 86400000).toISOString(),
        },
      },
    ];
  });
}

async function queueRecentRequestedSearches(db: any, readyAt: string | null) {
  if (!readyAt) return 0;
  const now = Date.now();
  // The existing full sweep catches older inventory after a longer outage.
  const since = new Date(Math.max(Date.parse(readyAt), now - 3600000)).toISOString();
  const cards = await all(db, "shopping_inventory", "listing_id,card,first_seen_at", (q) =>
    q
      .eq("saved_search_tracked", false)
      .gt("first_seen_at", since)
      .gt("valid_until", new Date(now).toISOString()),
  );
  if (!cards.length) return 0;
  const searches = await all(db, "saved_searches", "id,user_id,search,paused,created_at", (q) =>
    q.eq("paused", false),
  );
  let queued = 0;
  for (const user of new Set<string>(searches.map((s) => s.user_id))) {
    const account = await db
      .from("shopping_accounts")
      .select("suppressed_at,shopping_alerts")
      .eq("user_id", user)
      .maybeSingle();
    if (account.error) throw Error("Shopping preferences unavailable.");
    const matches = savedSearchMatches(user, searches, cards, account.data, readyAt, now);
    if (!matches.length) continue;
    const permission =
      account.data?.shopping_alerts === true ? await shoppingPermission(db, `u:${user}`) : null;
    const activity = permission?.personalization ? await shoppingActivity(db, `u:${user}`) : [];
    const timezone = [...activity].reverse().find((e) => typeof e.context?.timezone === "string")
      ?.context?.timezone;
    const available_at = new Date(
      nextMarketingWindow(now, typeof timezone === "string" ? timezone : undefined),
    ).toISOString();
    for (let offset = 0; offset < matches.length; offset += 200) {
      const result = await db.from("shopping_queue").upsert(
        matches.slice(offset, offset + 200).map((item) => ({ ...item, available_at })),
        {
          onConflict: "user_id,listing_id,event_key",
          ignoreDuplicates: true,
        },
      );
      if (result.error) throw Error("Saved-search matches could not be queued.");
    }
    queued += matches.length;
  }
  return queued;
}

async function queueSavedSearchChanges(db: any, readyAt: string | null) {
  if (!readyAt) return 0;
  const result = await db
    .from("shopping_saved_search_changes")
    .select("id,listing_id,observed_at,previous_card,current_card,new_listing")
    .is("processed_at", null)
    .order("observed_at")
    .order("id")
    .limit(250);
  if (result.error) throw Error("Listing changes could not be loaded.");
  const changes: SavedSearchListingChange[] = result.data;
  if (!changes.length) return 0;

  const searches = (await all(
    db,
    "saved_searches",
    "id,user_id,name,search,paused,created_at,updated_at",
    (query) => query.eq("paused", false),
  )) as ChangeSavedSearch[];
  const byUser = new Map<string, ChangeSavedSearch[]>();
  for (const search of searches) {
    const owned = byUser.get(search.user_id) ?? [];
    owned.push(search);
    byUser.set(search.user_id, owned);
  }

  const now = Date.now();
  let queued = 0;
  for (const [userId, owned] of byUser) {
    const account = await db
      .from("shopping_accounts")
      .select("suppressed_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (account.error) throw Error("Shopping preferences unavailable.");
    const matches = matchSavedSearchChanges(userId, owned, changes, {
      suppressedAt: account.data?.suppressed_at,
      readyAt,
      now,
    });
    if (!matches.length) continue;
    const preferences = await readRequestedAlertDelivery(db, userId);
    const available_at = new Date(
      preferences.revision ? now : nextMarketingWindow(now),
    ).toISOString();
    for (let offset = 0; offset < matches.length; offset += 200) {
      const written = await db
        .from("shopping_queue")
        .upsert(
          matches.slice(offset, offset + 200).map((item) => ({ ...item, available_at })),
          {
            onConflict: "user_id,listing_id,event_key",
            ignoreDuplicates: true,
          },
        )
        .select("id");
      if (written.error) throw Error("Changed listing matches could not be queued.");
      queued += written.data.length;
    }
  }

  // A retry after any failure reuses the same queue key. Mark the source
  // events only after all shopper writes have succeeded.
  const processed = await db
    .from("shopping_saved_search_changes")
    .update({ processed_at: new Date(now).toISOString() })
    .in(
      "id",
      changes.map((change) => change.id),
    );
  if (processed.error) throw Error("Listing change checkpoint could not be saved.");
  return queued;
}

export async function generateShoppingAlerts(db: any) {
  const controls = await shoppingControls(db),
    now = Date.now();
  const [accounts, searches, inventory] = await Promise.all([
    all(db, "shopping_accounts"),
    all(db, "saved_searches"),
    all(db, "shopping_inventory"),
  ]);
  const expired = await db
    .from("shopping_queue")
    .update({ status: "suppressed" })
    .eq("status", "pending")
    .lt("payload->>expires_at", new Date(now).toISOString());
  if (expired.error) throw Error("Expired marketing updates could not be retired.");
  const cards = inventory.filter((r) => Date.parse(r.valid_until) > now),
    byId = new Map(cards.map((r) => [r.listing_id, r]));
  const users = new Set<string>([
    ...accounts.filter((a) => a.shopping_alerts === true).map((a) => a.user_id),
    ...searches.filter((s) => !s.paused).map((s) => s.user_id),
  ]);
  const legacyCards = cards.filter((card) => !card.saved_search_tracked);
  let queued = 0;
  for (const userId of users) {
    const account = accounts.find((a) => a.user_id === userId);
    const subject = `u:${userId}`;
    const holdout = await shoppingHoldout(db, subject);
    const permission = await shoppingPermission(db, subject);
    const activity =
      account?.shopping_alerts === true && permission?.personalization
        ? await shoppingActivity(db, subject)
        : [];
    const candidates: any[] = [];
    const timezone = [...activity].reverse().find((e) => typeof e.context?.timezone === "string")
      ?.context?.timezone;
    const add = async (_db: any, row: any) => {
      candidates.push({
        ...row,
        available_at: new Date(
          nextMarketingWindow(now, typeof timezone === "string" ? timezone : undefined),
        ).toISOString(),
      });
    };
    const profile = interests(activity, now);
    const progress = await shoppingReminderProgress(db, subject);
    const matches = savedSearchMatches(
      userId,
      searches,
      legacyCards,
      account,
      controls.catalog_ready_at,
      now,
    );
    for (const match of matches) await add(db, match);
    queued += matches.length;
    if (account?.shopping_alerts === true) {
      if (!holdout && activity.length) {
        const { rankShopping } = await import("./shopping-contract");
        const ranked = rankShopping(
          cards.map((r) => r.card),
          activity,
        ).filter(
          (r) =>
            r.score >= 15 &&
            !profile.has(r.card.id) &&
            Date.parse(byId.get(r.card.id)?.first_seen_at ?? "") >
              Math.max(
                Date.parse(controls.catalog_ready_at ?? new Date(now).toISOString()),
                now - 86400000,
              ),
        );
        for (const item of ranked.slice(0, 2))
          await add(db, {
            user_id: userId,
            listing_id: item.card.id,
            kind: "alternative",
            event_key: "alternative:new",
            payload: {
              campaign: "similar_new",
              expires_at: new Date(now + 2 * 86400000).toISOString(),
            },
          });
      }
      for (const interest of profile.values()) {
        const row = byId.get(interest.listingId);
        if (!row || interest.dismissed || interest.purchased) continue;
        if (
          shoppingPriceInterest(interest) &&
          row.price_cents > 0 &&
          row.previous_price_cents > row.price_cents &&
          interest.lastAt < Date.parse(row.price_changed_at ?? "")
        ) {
          await add(db, {
            user_id: userId,
            listing_id: row.listing_id,
            kind: "price_drop",
            event_key: `price:${row.price_version}`,
            payload: {
              price_version: row.price_version,
              observed_ms: Date.parse(row.price_changed_at),
              previous_price_cents: row.previous_price_cents,
              campaign: "price_drop",
              expires_at: new Date(now + 7 * 86400000).toISOString(),
            },
          });
          queued++;
        }
        if (holdout) continue;
        const step = reminderStep(interest, now);
        // A single follow-up per interest cycle, after 72 hours. No 24h/7d ladder.
        if (
          step &&
          step >= 3 &&
          !completedReminder(progress.get(interest.listingId), interest.lastAt, 3)
        ) {
          const recent = await db
            .from("shopping_queue")
            .select("id,sent_at")
            .eq("user_id", userId)
            .eq("kind", "reminder")
            .gte("sent_at", new Date(now - 14 * 86400000).toISOString())
            .limit(3);
          const lastClick = activity
            .filter((e) => e.kind === "notification_click")
            .reduce((max, e) => Math.max(max, Date.parse(e.at ?? "") || 0), 0);
          // Reduce unchanged-item reminders after repeated non-response. Changed
          // prices and explicit matches use independent keys and remain eligible.
          if ((recent.data?.length ?? 0) >= 3 && lastClick < now - 14 * 86400000) continue;
          await add(db, {
            user_id: userId,
            listing_id: row.listing_id,
            kind: "reminder",
            event_key: `reminder:${interest.lastAt}:3`,
            payload: {
              interest_at: interest.lastAt,
              step: 3,
              campaign: interest.favorite ? "saved_reminder" : "viewed_reminder",
              expires_at: new Date(interest.lastAt + 7 * 86400000).toISOString(),
            },
          });
          queued++;
        }
      }
    }
    if (account?.shopping_alerts === true && !holdout && controls.marketing_started_at) {
      const history = await db
        .from("shopping_queue")
        .select("event_key,listing_id,status,sent_at", { count: "exact" })
        .eq("user_id", userId)
        .gte("created_at", new Date(now - 30 * 86400000).toISOString())
        .limit(5000);
      if (history.error || history.count !== history.data?.length)
        throw Error("Marketing history unavailable.");
      const sentRecently = new Set(
        history.data
          .filter(
            (r: any) => r.status === "sent" && Date.parse(r.sent_at ?? "") > now - 7 * 86400000,
          )
          .map((r: any) => r.listing_id),
      );
      const batches = marketingDiscovery({
        account,
        activity,
        inventory: cards,
        launchedAt: Date.parse(controls.marketing_started_at),
        excludeListingIds: sentRecently as Set<string>,
        now,
      });
      for (const batch of batches) {
        if (history.data.some((r: any) => r.event_key === batch.eventKey)) continue;
        const selected = batch.cards.filter((c) => !sentRecently.has(c.id));
        if (selected.length < 3) continue;
        for (const card of selected) {
          await add(db, {
            user_id: userId,
            listing_id: card.id,
            kind: "alternative",
            event_key: batch.eventKey,
            payload: {
              campaign: batch.campaign,
              anchor: batch.anchor,
              expires_at: new Date(batch.expiresAt).toISOString(),
            },
          });
          queued++;
        }
      }
    }
    for (let offset = 0; offset < candidates.length; offset += 200) {
      const r = await db.from("shopping_queue").upsert(candidates.slice(offset, offset + 200), {
        onConflict: "user_id,listing_id,event_key",
        ignoreDuplicates: true,
      });
      if (r.error) throw Error("Alert batch could not be queued.");
    }
  }
  return queued;
}
async function recoverExhaustedDeliveries(db: any) {
  const stale = await db
    .from("shopping_queue")
    .select("delivery_id")
    .eq("status", "processing")
    .lt("created_at", new Date(Date.now() - 5 * 60000).toISOString())
    .limit(100);
  if (stale.error) throw Error("Delivery recovery unavailable.");
  const ids = [...new Set((stale.data ?? []).map((r: any) => r.delivery_id).filter(Boolean))];
  if (!ids.length) return;
  const deliveries = await db
    .from("shopping_deliveries")
    .select("id,status,lease_until")
    .in("id", ids)
    .eq("attempts", 6);
  if (deliveries.error) throw Error("Delivery recovery unavailable.");
  const expired = (deliveries.data ?? [])
    .filter(
      (d: any) => d.status === "failed" || Date.parse(d.lease_until ?? "1970-01-01") < Date.now(),
    )
    .map((d: any) => d.id);
  if (!expired.length) return;
  const d = await db
    .from("shopping_deliveries")
    .update({ status: "failed", lease_until: null })
    .in("id", expired);
  if (d.error) throw Error("Delivery recovery unavailable.");
  const q = await db
    .from("shopping_queue")
    .update({ status: "failed" })
    .in("delivery_id", expired)
    .eq("status", "processing");
  if (q.error) throw Error("Queue recovery unavailable.");
}
function shoppingNotificationRows(eligible: any[], userId: string) {
  return eligible.map((item) => ({
    id: item.notification_id,
    user_id: userId,
    kind: "shopping_alert",
    title:
      item.payload.campaign === "watch_price"
        ? "A listing reached your target price"
        : item.payload.campaign === "requested_reminder"
          ? "Your listing reminder"
          : item.kind === "price_drop"
            ? "A listing dropped in price"
            : item.kind === "match"
              ? item.payload.listing_changed
                ? "A listing now matches your search"
                : "A new listing matches your search"
              : "New shopping updates for you",
    body: item.searchNames?.length
      ? `${item.card.title} · ${item.searchNames.join(", ")}`
      : item.card.title,
    entity_type: "shopping_alert",
    entity_id: item.id,
    destination_url: `/listings/${item.listing_id}`,
  }));
}
/** Website notifications stay prompt even when the email frequency limit is reached. */
export async function publishPendingShoppingNotifications(db: any, requestedSearchesOnly = false) {
  const byUser = new Map<string, string[]>();
  const statuses = requestedSearchesOnly ? ["pending", "processing"] : ["pending"];
  let afterId: string | undefined;
  for (;;) {
    let page;
    if (requestedSearchesOnly) {
      page = await db.rpc("pending_requested_shopping_inbox", { _after: afterId ?? null });
    } else {
      let query = db
        .from("shopping_queue")
        .select("id,user_id")
        .eq("status", "pending")
        .order("id")
        .limit(500);
      if (afterId) query = query.gt("id", afterId);
      page = await query;
    }
    if (page.error) throw Error("Pending notifications unavailable.");
    for (const item of page.data)
      byUser.set(item.user_id, [...(byUser.get(item.user_id) ?? []), item.id]);
    if (page.data.length < 500) break;
    afterId = page.data[page.data.length - 1].id;
  }
  let published = 0;
  for (const [user_id, queue_ids] of byUser) {
    for (let start = 0; start < queue_ids.length; start += 200) {
      const { eligible } = await deliveryCandidates(
        db,
        { user_id, queue_ids: queue_ids.slice(start, start + 200) },
        statuses,
      );
      if (eligible.length) {
        const result = await db
          .from("notifications")
          .upsert(shoppingNotificationRows(eligible, user_id), {
            onConflict: "id",
            ignoreDuplicates: true,
          })
          .select("id");
        if (result.error) throw Error("Website notifications unavailable.");
        published += result.data.length;
      }
    }
  }
  return published;
}

/** Deliver explicit saved-search inbox entries independently of the catalog and email workers. */
export async function processRequestedShoppingInbox(processRequests = false) {
  const db = await shoppingDb();
  const controls = await shoppingControls(db);
  if (!controls.notifications) return { paused: true, published: 0 };
  if (processRequests) {
    const [matches, changes, requests] = await Promise.allSettled([
      queueRecentRequestedSearches(db, controls.catalog_ready_at),
      queueSavedSearchChanges(db, controls.catalog_ready_at),
      (async () => {
        const recovered = await db.rpc("recover_requested_price_alerts");
        if (recovered.error) return recovered;
        return db.rpc("queue_requested_listing_alerts");
      })(),
    ]);
    const published = await publishPendingShoppingNotifications(db, true);
    if (
      matches.status === "rejected" ||
      changes.status === "rejected" ||
      requests.status === "rejected" ||
      requests.value.error
    )
      throw Error("Some requested shopping alerts could not be queued.");
    return {
      searched: matches.value,
      changed: changes.value,
      queued: requests.value.data,
      published,
    };
  }
  return { published: await publishPendingShoppingNotifications(db, true) };
}
async function readyShoppingEmail(
  db: any,
  delivery: { user_id: string; id: string },
  items: any[],
  defer: Map<string, number>,
) {
  const emails = items.filter((item) => item.email);
  if (!emails.some((item) => item.requested)) return emails;
  const settings = await readRequestedAlertDelivery(db, delivery.user_id);
  const now = Date.now();
  return emails.filter((item) => {
    if (!item.requested) return true;
    const at = nextRequestedDelivery(
      settings,
      "email",
      Date.parse(item.created_at),
      now,
      item.kind === "match",
    );
    if (at === null) return false;
    if (at <= now) return true;
    defer.set(item.id, at);
    return false;
  });
}

async function deferShoppingEmail(db: any, deliveryId: string, schedule: Map<string, number>) {
  for (const at of new Set(schedule.values())) {
    const ids = [...schedule].filter(([, time]) => time === at).map(([id]) => id);
    const result = await db
      .from("shopping_queue")
      .update({ status: "pending", delivery_id: null, available_at: new Date(at).toISOString() })
      .eq("delivery_id", deliveryId)
      .eq("status", "processing")
      .in("id", ids);
    if (result.error) throw Error("Remaining updates could not be deferred.");
  }
}

export async function deliverShoppingAlerts(db: any, limit = 20) {
  await recoverExhaustedDeliveries(db);
  let sent = 0,
    suppressed = 0;
  for (let i = 0; i < limit; i++) {
    if (!(await shoppingControls(db)).notifications) break;
    const claimed = await db.rpc("claim_shopping_delivery");
    if (claimed.error) throw Error("Shopping delivery lease unavailable.");
    const delivery = claimed.data?.[0];
    if (!delivery) break;
    try {
      const created = await db
        .from("shopping_accounts")
        .upsert({ user_id: delivery.user_id }, { onConflict: "user_id", ignoreDuplicates: true });
      if (created.error) throw Error("Recipient preferences unavailable.");
      const [candidate, userResult] = await Promise.all([
        deliveryCandidates(db, delivery),
        db.auth.admin.getUserById(delivery.user_id),
      ]);
      if (userResult.error) throw Error("Recipient verification unavailable.");
      const { account, permission, eligible } = candidate,
        ids = eligible.map((e) => e.id),
        user = userResult.data.user;
      const suppressedIds = delivery.queue_ids.filter((id: string) => !ids.includes(id));
      if (suppressedIds.length) {
        const r = await db
          .from("shopping_queue")
          .update({ status: "suppressed" })
          .in("id", suppressedIds);
        if (r.error) throw Error("Suppression could not be recorded.");
        suppressed += suppressedIds.length;
      }
      if (eligible.length) {
        const r = await db
          .from("notifications")
          .upsert(shoppingNotificationRows(eligible, delivery.user_id), {
            onConflict: "id",
            ignoreDuplicates: true,
          });
        if (r.error) throw Error("Website notifications unavailable.");
      }
      const deferredUntil = new Map<string, number>();
      const eligibleEmail = await readyShoppingEmail(db, delivery, eligible, deferredUntil);
      const origin = brand.urls.siteUrl.replace(/\/$/, "");
      const campaign = eligibleEmail.length ? campaignForItem(eligibleEmail[0]) : "similar_new";
      const emailById = new Map(eligibleEmail.map((e) => [e.card.id, e]));
      const emailItems = variedMarketingCards(
        eligibleEmail.filter((e) => campaignForItem(e) === campaign).map((e) => e.card),
      ).map((card) => emailById.get(card.id)!);
      if (
        emailItems.length &&
        !account.delivery_blocked &&
        user?.email_confirmed_at &&
        user.email &&
        !user.app_metadata?.managed_import &&
        !user.email.endsWith(".invalid")
      ) {
        const unsub = `${origin}/api/shopping-link/${account.unsubscribe_token}?action=unsubscribe`;
        const result = await sendTemplateEmail(
          `marketing-${campaign.replaceAll("_", "-")}`,
          user.email,
          {
            idempotencyKey: `shopping-delivery-${delivery.id}`,
            tags: [{ name: "bluebird_shopping_id", value: delivery.id }],
            beforeSend: async () => {
              if (!(await shoppingControls(db)).notifications) return false;
              const latest = await deliveryCandidates(db, delivery);
              if (latest.account.delivery_blocked) return false;
              if (
                campaign === "search_match" &&
                account.marketing_preferences?.dailySearches === true &&
                latest.account.marketing_preferences?.dailySearches !== true
              )
                return false;
              const ready = await readyShoppingEmail(db, delivery, latest.eligible, deferredUntil);
              return emailItems.every((item) =>
                ready.some(
                  (e) =>
                    e.id === item.id &&
                    e.email &&
                    e.card.priceCents === item.card.priceCents &&
                    e.card.title === item.card.title,
                ),
              );
            },
            headers: {
              "List-Unsubscribe": `<${unsub}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
            templateData: {
              campaign,
              items: emailItems.map((item) => ({
                title: item.card.title,
                price: `${marketingPrice(item.card.priceCents)}${item.card.priceCents > 0 && (item.card.home as { mode?: string } | undefined)?.mode === "rent" ? "/mo" : ""}`,
                imageUrl: safeMarketingImage(item.card.imageUrl)
                  ? `${origin}/api/shopping-email-image/${delivery.tracking_token}/${item.id}`
                  : undefined,
                location: [item.card.city, item.card.state].filter(Boolean).join(", "),
                seller: (item.card.businessAttribution as { name?: string } | undefined)?.name,
                ...(item.kind === "price_drop" &&
                item.card.priceCents > 0 &&
                item.payload.previous_price_cents > item.card.priceCents
                  ? {
                      previousPrice: marketingPrice(item.payload.previous_price_cents),
                      saving: marketingPrice(
                        item.payload.previous_price_cents - item.card.priceCents,
                      ),
                    }
                  : {}),
                reason:
                  campaign === "price_drop"
                    ? "The asking price changed"
                    : item.kind === "match"
                      ? "Matches your saved search"
                      : marketingReason(campaign),
                url: `${origin}/api/shopping-link/${delivery.tracking_token}?action=click&item=${item.id}`,
              })),
              unsubscribeUrl: unsub,
              preferencesUrl: `${origin}/account?section=settings`,
              moreUrl: `${origin}/api/shopping-link/${delivery.tracking_token}?action=updates&item=${emailItems[0].id}`,
              openUrl: permission?.personalization
                ? `${origin}/api/shopping-link/${delivery.tracking_token}?action=open`
                : undefined,
            },
          },
        );
        if (!result.sent) {
          // Preferences can change while the email renders. Defer requested
          // items that entered quiet hours and keep valid peers for the next batch.
          if (deferredUntil.size)
            for (const item of eligibleEmail)
              if (!deferredUntil.has(item.id)) deferredUntil.set(item.id, Date.now());
          await deferShoppingEmail(db, delivery.id, deferredUntil);
          const inactive = ids.filter((id: string) => !deferredUntil.has(id));
          if (inactive.length) {
            const r = await db
              .from("shopping_queue")
              .update({ status: "suppressed" })
              .in("id", inactive);
            if (r.error) throw Error("Suppression unavailable.");
          }
          const d = await db
            .from("shopping_deliveries")
            .update({ status: "suppressed", lease_until: null })
            .eq("id", delivery.id);
          if (d.error) throw Error("Delivery status unavailable.");
          continue;
        }
        const r = await db
          .from("shopping_deliveries")
          .update({
            ...(result.providerId ? { provider_id: result.providerId } : {}),
            email_sent: true,
          })
          .eq("id", delivery.id);
        if (r.error) throw Error("Delivery outcome unavailable.");
        const status = await db
          .from("shopping_deliveries")
          .update({ provider_status: "email.sent" })
          .eq("id", delivery.id)
          .is("provider_status", null);
        if (status.error) throw Error("Delivery status unavailable.");
      }
      const awaitingConfirmation = Boolean(
        user?.email &&
        !user.email_confirmed_at &&
        !user.app_metadata?.managed_import &&
        !user.email.endsWith(".invalid"),
      );
      for (const item of eligibleEmail) {
        if (awaitingConfirmation || !emailItems.some((shown) => shown.id === item.id))
          deferredUntil.set(item.id, Date.now() + 86400000);
      }
      await deferShoppingEmail(db, delivery.id, deferredUntil);
      const completed = ids.filter((id: string) => !deferredUntil.has(id));
      if (completed.length) {
        const r = await db
          .from("shopping_queue")
          .update({ status: "sent", sent_at: new Date().toISOString() })
          .in("id", completed)
          .eq("status", "processing");
        if (r.error) throw Error("Queue outcome unavailable.");
      }
      const r = await db
        .from("shopping_deliveries")
        .update({
          status: completed.length ? "sent" : "suppressed",
          sent_at: completed.length ? new Date().toISOString() : null,
          lease_until: null,
        })
        .eq("id", delivery.id);
      if (r.error) throw Error("Delivery outcome unavailable.");
      sent += completed.length;
    } catch {
      const r = await db
        .from("shopping_deliveries")
        .update({
          status: delivery.attempts >= 6 ? "failed" : "pending",
          lease_until: new Date(
            Date.now() + Math.min(60, 2 ** delivery.attempts) * 60000,
          ).toISOString(),
        })
        .eq("id", delivery.id);
      if (r.error) throw Error("Delivery retry could not be saved.");
      if (delivery.attempts >= 6) {
        const q = await db
          .from("shopping_queue")
          .update({ status: "failed" })
          .in("id", delivery.queue_ids)
          .eq("status", "processing");
        if (q.error) throw Error("Queue retry outcome unavailable.");
      }
    }
  }
  return { sent, suppressed };
}

export async function processShoppingWorker() {
  const db = await shoppingDb(),
    controls = await shoppingControls(db),
    now = new Date().toISOString();
  const lease = await db
    .from("shopping_controls")
    .update({ lease_until: new Date(Date.now() + 14 * 60000).toISOString() })
    .eq("id", true)
    .or(`lease_until.is.null,lease_until.lt.${now}`)
    .select("id")
    .maybeSingle();
  if (lease.error) throw Error("Shopping sweep unavailable.");
  if (!lease.data) return { skipped: true };
  const inventory = await syncShoppingInventory(db);
  const retention = await db.rpc("retain_shopping_data");
  if (retention.error) throw Error("Shopping retention unavailable.");
  const oldChanges = await db
    .from("shopping_saved_search_changes")
    .delete()
    .lt("observed_at", new Date(Date.now() - 14 * 86400000).toISOString());
  if (oldChanges.error) throw Error("Listing change retention unavailable.");
  await evaluateWeeklyRanking(db);
  const advertising = await (
    await import("./shopping-advertising.server")
  ).deliverShoppingAdvertising(db);
  if (!controls.notifications) return { inventory, paused: true, ...advertising };
  const queued = await generateShoppingAlerts(db);
  await publishPendingShoppingNotifications(db);
  const delivered = await deliverShoppingAlerts(db);
  return { inventory, queued, ...delivered, ...advertising };
}

async function evaluateWeeklyRanking(db: any) {
  const now = new Date(),
    day = now.getUTCDay();
  now.setUTCDate(now.getUTCDate() - ((day + 6) % 7));
  const week = now.toISOString().slice(0, 10);
  if (!(await shoppingControls(db)).learning) return;
  const prior = await db
    .from("shopping_model_evaluations")
    .select("week")
    .eq("week", week)
    .maybeSingle();
  if (prior.error) throw Error("Ranking evaluation unavailable.");
  if (prior.data) return;
  const rows = await db.rpc("shopping_training_rows");
  if (rows.error) throw Error("Ranking observations unavailable.");
  const { evaluateShoppingRanking, rankingObservations } = await import("./shopping-learning");
  const controls = await shoppingControls(db);
  if (!controls.learning) return;
  const observations = rankingObservations(rows.data ?? [], controls.model_version);
  const evaluation = evaluateShoppingRanking(observations, controls.model?.weights);
  const saved = await db.from("shopping_model_evaluations").insert({
    week,
    ...evaluation,
    baseline: { ...evaluation.baseline, modelVersion: controls.model_version },
  });
  // A concurrent worker may already have recorded this week's candidate.
  if (saved.error && saved.error.code !== "23505")
    throw Error("Ranking evaluation could not be saved.");
}
