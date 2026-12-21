import { isOrdinaryRetailProduct, RETAIL_PRODUCT_SCOPES } from "./retail-product.ts";
import { listingPreviewCards } from "./listing-preview.ts";
import { withCatalogReadDeadline } from "./catalog-read-deadline.ts";
/* eslint-disable @typescript-eslint/no-explicit-any -- provider cache migration */
import type {
  ClassifiedBrowseInput,
  ClassifiedCard,
  ClassifiedDetail,
} from "./classifieds.functions";
import {
  firearmDetails,
  merchandiseFreshSince,
  normalizeMerchandise,
  type AffiliateMerchandise,
} from "./avantlink-contract.ts";

const categories = {
  "apparel-accessories": "Apparel & Accessories",
  "outdoor-sporting": "Outdoor & Sporting",
  "tools-equipment": "Tools & Equipment",
  firearms: "Firearms",
};
const firearmFilters = [
  "firearmListingType",
  "firearmType",
  "firearmBrand",
  "firearmAccessoryType",
];
const maxAge = merchandiseFreshSince;
const present = (v: unknown) => v !== undefined && v !== null && v !== false && v !== "";
const bounded = (query: any) =>
  typeof query.abortSignal === "function" ? query.abortSignal(AbortSignal.timeout(8000)) : query;

export function canIncludeMerchandise(data: ClassifiedBrowseInput): boolean {
  if (
    data.sellerSlug ||
    data.dealerSlug ||
    (data.group && data.group !== "classifieds") ||
    (data.category && !(data.category in categories))
  )
    return false;
  // Online retail inventory has no physical location in this feed. In
  // particular ID/UT, radius, and map searches cannot establish a match.
  return !Object.entries(data).some(
    ([key, value]) =>
      present(value) &&
      ((/^(?:home|job|pet|service|firearm)/.test(key) && !firearmFilters.includes(key)) ||
        [
          "state",
          "city",
          "region",
          "postalCode",
          "radiusMiles",
          "latitude",
          "longitude",
          "condition",
          "fulfillment",
          "postedWithin",
          "make",
          "model",
          "yearMin",
          "yearMax",
          "mileageMax",
          "bodyStyle",
          "transmission",
          "drivetrain",
          "fuelType",
          "exteriorColor",
          "titleStatus",
        ].includes(key)),
  );
}

export function merchandiseCard(
  product: AffiliateMerchandise,
  row: { first_seen_at: string; source_refreshed_at: string },
): ClassifiedCard {
  const productPath = product.productUrl ? new URL(product.productUrl).pathname : undefined;
  return {
    id: `avantlink-${product.id}`,
    productId: `avantlink-${product.id}`,
    productSlug: "",
    title: product.title,
    priceCents: product.priceCents,
    currency: "USD",
    city: "",
    state: "",
    region: "",
    categorySlug: product.categorySlug,
    categoryName: categories[product.categorySlug],
    condition: "",
    fulfillmentMode: "",
    createdAt: row.first_seen_at,
    isFeatured: false,
    imageUrl: product.images[0] ?? null,
    vehicle: null,
    itemDetails: {
      itemType: product.category,
      ...(product.brand ? { brand: product.brand } : {}),
      ...(firearmDetails(product.department, product.category) ?? {}),
    },
    externalMerchandise: {
      source: "Guns.com",
      buyUrl: product.buyUrl,
      productKey: productPath?.startsWith("/gear/p/") ? productPath.replace(/\/$/, "") : undefined,
      sku: product.sku,
      brand: product.brand,
      department: product.department,
      category: product.category,
      subcategory: product.subcategory,
      retailPriceCents: product.retailPriceCents,
      variants: product.variants,
      refreshedAt: row.source_refreshed_at,
    },
  };
}

/** Reads saved rows only. Browsing never triggers a ProductSearch request. */
export async function merchandiseCards(
  data: ClassifiedBrowseInput,
  injectedDb?: any,
  limit = 5000,
  options?: { scopeKeys: string[]; requireSuccessfulRead: true },
): Promise<{ cards: ClassifiedCard[]; limited: boolean }> {
  if (!canIncludeMerchandise(data)) return { cards: [], limited: false };
  const db = injectedDb ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  let query = db
    .from("avantlink_merchandise")
    .select("id,payload:payload->raw,first_seen_at,source_refreshed_at", { count: "exact" })
    .eq("active", true)
    .gte("source_refreshed_at", maxAge());
  if (options) query = query.in("scope_key", options.scopeKeys);
  // Guns.com "Range Gear" (cases, locks, targets) is filed under Outdoor &
  // Sporting but also belongs on Firearms, where its accessory rows live.
  if (data.category === "firearms")
    query = query.or('category_slug.eq.firearms,scope_key.like."Range Gear/*"');
  else if (data.category) query = query.eq("category_slug", data.category);
  if (data.priceMin != null) query = query.gte("price_cents", Math.round(data.priceMin * 100));
  if (data.priceMax != null) query = query.lte("price_cents", Math.round(data.priceMax * 100));
  if (data.q) query = query.ilike("title", `%${data.q.replace(/[\\%_]/g, "\\$&")}%`);
  query =
    data.sort === "price_low" || data.sort === "price_high"
      ? query.order("price_cents", { ascending: data.sort === "price_low" })
      : query.order("first_seen_at", { ascending: false });
  query = query.order("id", { ascending: true });
  const rows: any[] = [];
  let count = 0;
  const ceiling = options ? Infinity : Math.max(1, Math.min(5000, limit));
  // Supabase applies a response-row cap even when a larger range is asked
  // for. Explicit pages keep merchandise beyond the first 1,000 reachable.
  for (let offset = 0; offset < ceiling; offset += 1000) {
    const size = Math.min(1000, ceiling - offset);
    const result = await bounded(query.range(offset, offset + size - 1));
    if (result.error) {
      if (options?.requireSuccessfulRead) throw new Error("Retail listings could not be read.");
      return { cards: [], limited: false };
    }
    count = result.count ?? count;
    rows.push(...(result.data ?? []));
    if ((result.data?.length ?? 0) < size) break;
  }
  const cards: ClassifiedCard[] = [];
  for (const row of rows ?? []) {
    const p = normalizeMerchandise(row.payload?.raw ?? row.payload);
    if (!p || (data.hasPhotos && !p.images.length)) continue;
    if (data.itemDetailKey && data.itemDetailValue) {
      const actual = ({ itemType: p.category, brand: p.brand } as Record<string, string>)[
        data.itemDetailKey
      ];
      if (!actual || !data.itemDetailValue.split(/\|{1,2}/).includes(actual)) continue;
    }
    const card = merchandiseCard(p, row);
    if (data.category === "firearms" && card.categorySlug !== "firearms") {
      card.categorySlug = "firearms";
      card.categoryName = categories.firearms;
    }
    const details = card.itemDetails as Record<string, string | undefined>;
    if (
      (
        [
          [data.firearmListingType, "listingType"],
          [data.firearmType, "firearmType"],
          [data.firearmBrand, "brand"],
          [data.firearmAccessoryType, "accessoryType"],
        ] as const
      ).some(([filter, key]) => filter && details[key]?.toLowerCase() !== filter.toLowerCase())
    )
      continue;
    cards.push(card);
  }
  const { data: reports, error: reportsError } = await bounded(
    db
      .from("partner_job_reports")
      .select("listing_id")
      .eq("status", "reviewed")
      .like("listing_id", "avantlink-%"),
  );
  // A failed moderation read must not make removed products reappear.
  if (reportsError) {
    if (options?.requireSuccessfulRead) throw new Error("Retail moderation could not be read.");
    return { cards: [], limited: false };
  }
  const removed = new Set((reports ?? []).map((r: any) => r.listing_id));
  return {
    cards: cards.filter((card) => !removed.has(card.id)),
    limited: (count ?? 0) > (rows?.length ?? 0),
  };
}

/** The narrow collection must reach every approved, current household product. */
export async function everydayMerchandiseCards(data: ClassifiedBrowseInput, injectedDb?: any) {
  const { cards, limited } = await merchandiseCards(data, injectedDb, undefined, {
    scopeKeys: RETAIL_PRODUCT_SCOPES,
    requireSuccessfulRead: true,
  });
  if (limited) throw new Error("Retail product inventory could not be read.");
  return cards.filter(isOrdinaryRetailProduct);
}

/** A database-ordered prefix is enough for newest-first browse. Filters that
 * depend on normalized details still use the full matching candidate set. */
export function canReadMerchandisePrefix(data: ClassifiedBrowseInput) {
  return (
    data.category !== "firearms" &&
    !data.hasPhotos &&
    (!data.itemDetailKey || !data.itemDetailValue) &&
    !firearmFilters.some((key) => present(data[key as keyof ClassifiedBrowseInput]))
  );
}

export async function browseMerchandisePrefix(
  data: ClassifiedBrowseInput,
  limit: number,
  injectedDb?: any,
): Promise<{ cards: ClassifiedCard[]; limited: boolean; total: number }> {
  const db = injectedDb ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const { data: result, error } = await withCatalogReadDeadline<any>(
    db.rpc("browse_merchandise_prefix", {
      p_limit: limit,
      p_category: data.category ?? null,
      p_term_pattern: data.q ? `%${data.q.replace(/[\\%_]/g, "\\$&")}%` : null,
      p_min_cents: data.priceMin == null ? null : Math.round(data.priceMin * 100),
      p_max_cents: data.priceMax == null ? null : Math.round(data.priceMax * 100),
      p_ordinary_scopes: canIncludeEverydayMerchandise(data) ? RETAIL_PRODUCT_SCOPES : [],
    }),
    1_750,
  );
  if (error || !Array.isArray(result?.rows) || typeof result?.total !== "number")
    throw new Error("Retail listings could not be read.");
  const cards = result.rows.map(
    (row: { id: string; first_seen_at: string; source_refreshed_at: string; raw: unknown }) => {
      const product = normalizeMerchandise(row.raw);
      if (!product || product.id !== row.id) throw new Error("Retail listing could not be read.");
      return merchandiseCard(product, row);
    },
  );
  return { cards, limited: result.limited === true, total: result.total };
}

/** Count-only read of the whole visible retailer catalog. Browse pages keep
 * the newest-5,000 window; the site-wide total must not inherit that cap. */
export async function merchandiseCatalogTotal(injectedDb?: any): Promise<{
  cards: ClassifiedCard[];
  limited: boolean;
  total: number;
}> {
  const db = injectedDb ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const eligible = () =>
    db
      .from("avantlink_merchandise")
      .select("id", { count: "exact", head: true })
      .eq("active", true)
      .gte("source_refreshed_at", maxAge());
  const [catalog, reports] = await Promise.all([
    withCatalogReadDeadline<any>(eligible(), 1_750),
    withCatalogReadDeadline<any>(
      db
        .from("partner_job_reports")
        .select("listing_id")
        .eq("status", "reviewed")
        .like("listing_id", "avantlink-%")
        .limit(1000),
      1_750,
    ),
  ]);
  if (catalog.error || typeof catalog.count !== "number" || reports.error)
    throw new Error("Retail listings could not be counted.");
  const removedIds = [
    ...new Set<string>(
      (reports.data ?? []).map((row: { listing_id: string }) =>
        row.listing_id.slice("avantlink-".length),
      ),
    ),
  ];
  let removed = 0;
  if (removedIds.length) {
    const hidden = await withCatalogReadDeadline<any>(eligible().in("id", removedIds), 1_750);
    if (hidden.error || typeof hidden.count !== "number")
      throw new Error("Retail listings could not be counted.");
    removed = hidden.count;
  }
  return { cards: [], limited: false, total: catalog.count - removed };
}

export function mergeMerchandiseCards(browse: ClassifiedCard[], everyday: ClassifiedCard[]) {
  const existing = new Set(browse.map((card) => card.id));
  return [...browse, ...everyday.filter((card) => !existing.has(card.id))];
}

export function canIncludeEverydayMerchandise(data: ClassifiedBrowseInput) {
  return !data.category || ["apparel-accessories", "outdoor-sporting"].includes(data.category);
}

/** Background-only, compact samples of already-saved inventory. One database
 * request covers all scopes, including interrupted refreshes with old active
 * rows. No provider request or import is started here. */
export async function merchandiseHomeCards(injectedDb?: any): Promise<ClassifiedCard[]> {
  const db = injectedDb ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const { data, error } = await withCatalogReadDeadline<any>(
    db.rpc("homepage_merchandise_previews", { p_per_scope: 12 }),
  );
  if (error) throw new Error("Saved product previews could not be read.");
  return (data ?? []).flatMap((row: any) => {
    const product = normalizeMerchandise(row.product);
    if (!product) return [];
    const card = merchandiseCard(product, row);
    // Preserve the existing browse adapter's cross-listed category.
    if (product.department === "Range Gear") {
      card.categorySlug = "firearms";
      card.categoryName = categories.firearms;
    }
    return [card];
  });
}

export async function merchandiseDetail(
  listingId: string,
  injectedDb?: any,
): Promise<ClassifiedDetail | null> {
  const id = /^avantlink-(\d{1,20})$/.exec(listingId)?.[1];
  if (!id) return null;
  const db = injectedDb ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const [{ data: row, error }, { data: removed, error: reportError }] = await Promise.all([
    bounded(
      db
        .from("avantlink_merchandise")
        .select("payload,first_seen_at,source_refreshed_at")
        .eq("id", id)
        .eq("active", true)
        .gte("source_refreshed_at", maxAge())
        .maybeSingle(),
    ),
    bounded(
      db
        .from("partner_job_reports")
        .select("id")
        .eq("listing_id", listingId)
        .eq("status", "reviewed")
        .limit(1),
    ),
  ]);
  // A transient read failure is not evidence that an item was removed.
  // Let the shared query retry and retain its last good data on refetch.
  if (error || reportError) throw new Error("Could not load this listing. Please try again.");
  if (!row || removed?.length) return null;
  const p = normalizeMerchandise(row.payload?.raw);
  if (!p || p.id !== id) return null;
  return {
    ...merchandiseCard(p, row),
    description: p.description || p.shortDescription || null,
    postalCode: null,
    expiresAt: null,
    sellerNote: null,
    variantId: "",
    seller: null,
    listingNumber: p.sku,
    images: p.images.map((url) => ({ url, alt: p.title })),
  };
}

/** Related products use saved, moderation-filtered inventory and no geographic claim. */
export async function merchandiseRelatedCards(excludeId: string, category?: string, db?: any) {
  if (!/^avantlink-\d{1,20}$/.test(excludeId)) return [];
  const { cards } = await merchandiseCards(
    { ...(category ? { category } : {}), sort: "newest" },
    db,
    64,
  );
  return listingPreviewCards(cards, [excludeId]);
}
