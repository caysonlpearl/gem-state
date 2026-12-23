/* eslint-disable @typescript-eslint/no-explicit-any -- migration-backed account records */
import { readRequestedAlertDelivery } from "./requested-alert-delivery.server.ts";
import { shoppingExternalEligibility } from "./shopping.server.ts";
import {
  alertListingId,
  listingAlertChange,
  type ListingAlertScreen,
} from "./listing-alerts-contract.ts";
import type { ShoppingCard } from "./shopping-contract.ts";

const nativeId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const day = 86400_000;

export async function currentListingAlertCard(db: any, id: string): Promise<ShoppingCard | null> {
  if (nativeId.test(id)) {
    const result = await db
      .from("asks")
      .select("id,price_cents,currency,created_at,products!inner(name,status,categories(slug))")
      .eq("id", id)
      .eq("status", "active")
      .eq("is_demo", false)
      .not("approved_at", "is", null)
      .gt("expires_at", new Date().toISOString())
      .eq("products.status", "published")
      .maybeSingle();
    if (result.error) throw Error("Could not check listing availability.");
    const row = result.data;
    if (!row || row.currency !== "USD") return null;
    return {
      id,
      title: row.products.name,
      categorySlug: row.products.categories?.slug ?? "general",
      priceCents: Number(row.price_cents),
      createdAt: row.created_at,
    };
  }
  const result = await db
    .from("shopping_inventory")
    .select("card,price_cents")
    .eq("listing_id", id)
    .gt("valid_until", new Date().toISOString())
    .maybeSingle();
  if (result.error) throw Error("Could not check listing availability.");
  if (
    !result.data ||
    (result.data.card.currency && result.data.card.currency !== "USD") ||
    !(await shoppingExternalEligibility(db, [id])).has(id)
  )
    return null;
  return { ...result.data.card, priceCents: Number(result.data.price_cents) };
}

export async function readListingAlerts(
  db: any,
  userId: string,
  listingId?: string,
): Promise<ListingAlertScreen> {
  const [rows, listing, delivery] = await Promise.all([
    db
      .from("shopping_listing_alerts")
      .select("*")
      .eq("user_id", userId)
      .order("enabled", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(100),
    listingId ? currentListingAlertCard(db, alertListingId.parse(listingId)) : null,
    listingId ? undefined : readRequestedAlertDelivery(db, userId),
  ]);
  if (rows.error) throw Error("Could not load My Alerts.");
  const keys = rows.data.map((row: any) => `request:${row.revision}`);
  const queue = keys.length
    ? await db
        .from("shopping_queue")
        .select("event_key,notification_id")
        .eq("user_id", userId)
        .in("event_key", keys)
    : { data: [] };
  if (queue.error) throw Error("Could not load alert history.");
  const ids = queue.data.map((row: any) => row.notification_id);
  const published = ids.length
    ? await db.from("notifications").select("id").eq("user_id", userId).in("id", ids)
    : { data: [] };
  if (published.error) throw Error("Could not load alert history.");
  const publishedIds = new Set(published.data.map((row: any) => row.id));
  const delivered = new Set(
    queue.data
      .filter((row: any) => publishedIds.has(row.notification_id))
      .map((row: any) => row.event_key),
  );
  return {
    delivery,
    listing: listing
      ? { id: listing.id, title: listing.title, priceCents: listing.priceCents }
      : null,
    items: rows.data.map((row: any) => ({
      listingId: row.listing_id,
      title: row.listing_title,
      kind: row.kind,
      targetCents: row.target_cents,
      remindAt: row.remind_at,
      enabled: row.enabled,
      email: row.email,
      revision: row.revision,
      delivered: delivered.has(`request:${row.revision}`),
    })),
  };
}

export async function changeListingAlert(db: any, userId: string, input: unknown) {
  const value = listingAlertChange.parse(input);
  const existing = await db
    .from("shopping_listing_alerts")
    .select("revision")
    .eq("user_id", userId)
    .eq("listing_id", value.listingId)
    .eq("kind", value.kind)
    .maybeSingle();
  if (existing.error) throw Error("Could not load My Alerts.");
  if (existing.data?.revision === value.revision) return { ok: true };
  if (value.enabled && value.kind === "reminder") {
    const at = Date.parse(value.remindAt ?? "");
    const now = Date.now();
    if (!Number.isFinite(at) || at < now + 60_000 || at > now + 365 * day)
      throw Error("Choose a reminder time from one minute to one year from now.");
  }
  const listing = value.enabled ? await currentListingAlertCard(db, value.listingId) : null;
  if (value.enabled && (!listing || (value.kind === "price" && listing.priceCents <= 0)))
    throw Error("This listing no longer has an available price or reminder.");
  const current = await db.rpc("write_shopping_listing_alert", {
    _user: userId,
    _listing: value.listingId,
    _title: listing?.title.slice(0, 240) ?? "Listing",
    _kind: value.kind,
    _target: value.targetCents,
    _remind_at: value.remindAt,
    _enabled: value.enabled,
    _email: value.email,
    _previous: value.previous,
    _revision: value.revision,
  });
  if (current.error) throw Error("Could not save the alert. Try again.");
  if (!current.data) throw Error("Could not save the alert. Refresh My Alerts and try again.");
  return { ok: true };
}
