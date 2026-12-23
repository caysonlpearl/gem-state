import { currentListingAlertCard } from "./listing-alerts.server.ts";
import { accountDeletionPending } from "./account-deletion-access.server.ts";
import { campaignForItem, marketingAllowed, lastMarketingActivity } from "./shopping-marketing.ts";
/* eslint-disable @typescript-eslint/no-explicit-any -- shared private queue rows */
import {
  interests,
  reminderStep,
  matchesShoppingSearch,
  shoppingPriceInterest,
} from "./shopping-contract.ts";
import {
  shoppingPermission,
  shoppingActivity,
  shoppingExternalEligibility,
} from "./shopping.server.ts";
export async function shoppingReminderProgress(db: any, subject: string) {
  return (await import("./shopping-activity.server.ts")).loadShoppingReminderProgress(db, subject);
}
export function completedReminder(progress: any, anchor: number, step: number) {
  return (
    progress && Number(progress.reminder_anchor) >= anchor && Number(progress.reminder_step) >= step
  );
}
export async function shoppingDeliveryCandidates(
  db: any,
  delivery: any,
  statuses = ["processing"],
  { requestedOnly = false } = {},
) {
  if (await accountDeletionPending(db, delivery.user_id))
    return { account: { delivery_blocked: true }, permission: null, eligible: [] };
  // History and sent steps can require several pages. Read them before the final recipient,
  // queue, search and availability snapshots, so withdrawal during that work
  // cannot leave a discretionary delivery using earlier permission flags.
  const progress = await shoppingReminderProgress(db, `u:${delivery.user_id}`);
  const activity = await shoppingActivity(db, `u:${delivery.user_id}`);
  const queue = db
    .from("shopping_queue")
    .select("*")
    .in("id", delivery.queue_ids)
    .eq("user_id", delivery.user_id)
    .in("status", statuses);
  const [accountResult, permission, queued, searches, prefs] = await Promise.all([
    db.from("shopping_accounts").select("*").eq("user_id", delivery.user_id).maybeSingle(),
    shoppingPermission(db, `u:${delivery.user_id}`),
    requestedOnly ? queue.eq("requested", true) : queue,
    db
      .from("saved_searches")
      .select("id,name,search,paused,email_alerts,created_at,updated_at")
      .eq("user_id", delivery.user_id)
      .limit(500),
    db
      .from("account_notification_preferences")
      .select("saved_search_matches")
      .eq("user_id", delivery.user_id)
      .maybeSingle(),
  ]);
  if (accountResult.error || queued.error || searches.error || prefs.error)
    throw Error("Delivery preferences unavailable.");
  // Legacy web searches can predate the shopping account. Honor their explicit
  // inbox request without inferring any email or personalization permission.
  const account = accountResult.data ?? {
    history_after: permission?.history_after ?? "1970-01-01",
    shopping_alerts: false,
    delivery_blocked: true,
  };
  const items = queued.data ?? [];
  if (!items.length) return { account, permission, eligible: [] };
  const requestIds = items
    .filter((item: any) => item.requested && item.payload.listing_alert_id)
    .map((item: any) => item.payload.listing_alert_id);
  const requests = requestIds.length
    ? await db
        .from("shopping_listing_alerts")
        .select("*")
        .eq("user_id", delivery.user_id)
        .in("id", requestIds)
    : { data: [] };
  if (requests.error) throw Error("Requested listing alerts unavailable.");
  const requestsById = new Map<string, any>(requests.data.map((row: any) => [row.id, row]));
  const inventory = await db
    .from("shopping_inventory")
    .select("*")
    .in("listing_id", [...new Set(items.map((i: any) => i.listing_id))]);
  if (inventory.error) throw Error("Current inventory unavailable.");
  const nativeIds = inventory.data
    .filter((r: any) => /^[0-9a-f-]{36}$/i.test(r.listing_id))
    .map((r: any) => r.listing_id);
  const native = nativeIds.length
    ? await db
        .from("asks")
        .select("id,price_cents,currency,products!inner(status)")
        .in("id", nativeIds)
        .eq("status", "active")
        .eq("is_demo", false)
        .not("approved_at", "is", null)
        .gt("expires_at", new Date().toISOString())
        .eq("products.status", "published")
    : { data: [] };
  if (native.error) throw Error("Native availability unavailable.");
  const liveNative = new Map<string, { price_cents?: number; currency?: string }>(
      native.data.map((r: any) => [r.id, r]),
    ),
    byId = new Map<string, any>(inventory.data.map((r: any) => [r.listing_id, r]));
  const profile = interests(permission?.personalization ? activity : []);
  const eligible: any[] = [];
  for (const item of items) {
    const campaign = campaignForItem(item);
    if (Date.parse(item.created_at) < Date.parse(account.history_after)) continue;
    if (item.payload.expires_at && Date.parse(item.payload.expires_at) <= Date.now()) continue;
    if (
      !item.requested &&
      (account.shopping_alerts !== true || (campaign !== "welcome" && !permission?.personalization))
    )
      continue;
    if (item.requested && item.payload.listing_alert_id) {
      const intent = requestsById.get(item.payload.listing_alert_id);
      if (
        !intent?.enabled ||
        intent.revision !== item.payload.revision ||
        intent.listing_id !== item.listing_id
      )
        continue;
      const card = await currentListingAlertCard(db, item.listing_id);
      if (!card) continue;
      if (
        intent.kind === "price" &&
        !(card.priceCents > 0 && card.priceCents <= intent.target_cents)
      )
        continue;
      if (
        intent.kind === "reminder" &&
        !(
          Date.parse(intent.remind_at) <= Date.now() &&
          Date.parse(intent.remind_at) >= Date.now() - 7 * 86400000
        )
      )
        continue;
      const email = Boolean(
        intent.email &&
        accountResult.data &&
        marketingAllowed(account, campaign) &&
        (!account.suppressed_at ||
          Date.parse(intent.updated_at) > Date.parse(account.suppressed_at)),
      );
      eligible.push({ ...item, card, email });
      continue;
    }
    const inv = byId.get(item.listing_id);
    if (
      !inv ||
      Date.parse(inv.valid_until) <= Date.now() ||
      (nativeIds.includes(item.listing_id) && !liveNative.has(item.listing_id))
    )
      continue;
    const interest = profile.get(item.listing_id);
    if (interest?.dismissed || interest?.purchased) continue;
    if (
      campaign === "welcome" &&
      Date.parse(account.alerts_updated_at ?? "") !== item.payload.anchor
    )
      continue;
    if (
      campaign === "comeback" &&
      (lastMarketingActivity(activity) !== item.payload.anchor ||
        Date.now() - item.payload.anchor < 14 * 86400000)
    )
      continue;
    if (campaign === "saved_reminder" && item.payload.campaign && !interest?.favorite) continue;
    if (campaign === "viewed_reminder" && item.payload.campaign && interest?.favorite) continue;
    if (
      item.kind === "reminder" &&
      (!interest ||
        (completedReminder(
          progress.get(item.listing_id),
          item.payload.interest_at,
          item.payload.step,
        ) &&
          !(
            statuses.includes("sent") &&
            item.status === "sent" &&
            Number(progress.get(item.listing_id)?.reminder_anchor) === item.payload.interest_at &&
            Number(progress.get(item.listing_id)?.reminder_step) === item.payload.step
          )) ||
        !reminderStep(interest) ||
        interest.contactAt > Date.now() - 7 * 86400000 ||
        interest.lastAt !== item.payload.interest_at)
    )
      continue;
    if (
      item.kind === "price_drop" &&
      (!shoppingPriceInterest(interest) ||
        inv.price_cents <= 0 ||
        inv.price_version !== item.payload.price_version ||
        inv.price_cents >= item.payload.previous_price_cents)
    )
      continue;
    let email = accountResult.data !== null && marketingAllowed(account, campaign);
    let card = inv.card;
    let searchNames: string[] | undefined;
    if (item.requested) {
      const live = liveNative.get(item.listing_id);
      if (live?.price_cents != null)
        card = {
          ...card,
          priceCents: Number(live.price_cents),
          currency: live.currency ?? card.currency,
        };
      const matching = searches.data.filter(
        (s: any) =>
          item.payload.search_ids?.includes(s.id) &&
          !s.paused &&
          (!account.suppressed_at ||
            Date.parse(s.created_at) > Date.parse(account.suppressed_at)) &&
          (!item.payload.trigger_search_ids ||
            Date.parse(s.updated_at) < item.payload.observed_ms) &&
          matchesShoppingSearch(card, s.search ?? {}),
      );
      const triggering = item.payload.trigger_search_ids
        ? matching.filter((s: any) => item.payload.trigger_search_ids.includes(s.id))
        : matching;
      if (!triggering.length) continue;
      searchNames = [...new Set<string>(matching.map((s: any) => s.name).filter(Boolean))].slice(
        0,
        2,
      );
      email =
        email &&
        triggering.some((s: any) => s.email_alerts) &&
        prefs.data?.saved_search_matches !== false;
    }
    eligible.push({ ...item, card, email, searchNames });
  }
  const allowed = await shoppingExternalEligibility(
    db,
    eligible.map((item) => item.listing_id),
  );
  return { account, permission, eligible: eligible.filter((item) => allowed.has(item.listing_id)) };
}
