import { isCommercialTruck } from "@/config/commercial-trucks";
import { isRecreationalVehicleCategory } from "@/config/classifieds";
import { isPowersportsCategory, matchesPowersportsDetails } from "@/config/powersports";
import { matchesRvSpecs, rvMakeKey } from "@/config/recreational-vehicles";
import { dealerInventoryPage } from "./vehicle-shopping";
/* eslint-disable @typescript-eslint/no-explicit-any -- publication RPC is migration-backed */
import { shortCache } from "./short-cache.server";
import { withCatalogReadDeadline } from "./catalog-read-deadline";
import { publicServerClient } from "./supabase-public.server";
import { marketCheckCard, matchesProviderFilters } from "./marketcheck.server";
import { marketCheckDescription } from "./marketcheck-contract";
import {
  DEALER_FEED_ID,
  dealerBrowseSearchGroups,
  dealerFeedClassification,
  publishedFeedVehicle,
  type PublishedFeedDealer,
  type PublishedFeedVehicle,
} from "./dealer-feed-contract";
import type {
  ClassifiedBrowseInput,
  ClassifiedCard,
  ClassifiedDetail,
} from "./classifieds.functions";

type Feed = { dealers: PublishedFeedDealer[]; vehicles: PublishedFeedVehicle[] };
async function readFeed(slug?: string, id?: string, fullPhotos = false): Promise<Feed> {
  const client = publicServerClient() as any;
  const signal = AbortSignal.timeout(8000);
  const args = {
    _dealer_slug: slug ?? null,
    _record_id: id ?? null,
    _full_photos: fullPhotos,
  };
  const read = (params: typeof args & { _rv_specs?: boolean }) =>
    client.rpc("read_published_dealer_inventory", params).abortSignal(signal).retry(false);
  let { data, error } = await read({ ...args, _rv_specs: true });
  if (error?.code === "PGRST202") ({ data, error } = await read(args));
  if (error) throw Error("Published dealer inventory is temporarily unavailable.");
  return data ?? { dealers: [], vehicles: [] };
}
export function canIncludeDealerFeed(data: ClassifiedBrowseInput) {
  return (
    !data.includeAllMocks &&
    !data.sellerSlug &&
    (!data.group || data.group === "motors" || data.group === "recreational") &&
    (!data.category ||
      ["cars-trucks", "motorcycles", "powersports", "rvs-campers", "boats", "trailers"].includes(
        data.category,
      ))
  );
}
function cards(feed: Feed, data: ClassifiedBrowseInput): ClassifiedCard[] {
  return feed.vehicles.flatMap((row) => {
    const dealer = feed.dealers.find((d) => d.slug === row.dealer_slug);
    const vehicle = dealer && publishedFeedVehicle(row, dealer);
    const classification = dealerFeedClassification(row);
    if (
      data.group === "recreational" &&
      !isRecreationalVehicleCategory(classification.categorySlug)
    )
      return [];
    if (data.category && classification.categorySlug !== data.category) return [];
    if (data.powersportsOnly && !isPowersportsCategory(classification.categorySlug)) return [];
    if (!matchesPowersportsDetails(classification.itemDetails, data)) return [];
    const rv = classification.categorySlug === "rvs-campers";
    if (rv && !matchesRvSpecs(classification.itemDetails, data)) return [];
    if (
      data.itemDetailKey &&
      data.itemDetailValue &&
      !classification.itemDetails[data.itemDetailKey]
        ?.toLowerCase()
        .includes(data.itemDetailValue.toLowerCase())
    )
      return [];
    if (!vehicle) return [];
    const rvMakes = rv ? data.make?.split("||").map(rvMakeKey).filter(Boolean) : undefined;
    if (rvMakes?.length && !rvMakes.includes(rvMakeKey(vehicle.build.make ?? ""))) return [];
    if (!matchesProviderFilters(vehicle, rv ? { ...data, make: undefined } : data)) return [];
    const card = marketCheckCard(vehicle);
    if (
      data.vehicleSection &&
      isCommercialTruck({ ...card, itemDetails: classification.itemDetails }) !==
        (data.vehicleSection === "commercial")
    )
      return [];
    return [
      {
        ...card,
        ...classification,
        dealer: card.dealer
          ? { ...card.dealer, slug: dealer!.slug, logoUrl: dealer!.logo_url ?? null }
          : null,
      },
    ];
  });
}
export async function dealerFeedCards(
  data: ClassifiedBrowseInput,
  { browseSummaries = false, bestMatch = false, preserveAggregatorVins = false } = {},
) {
  if (!canIncludeDealerFeed(data)) return { cards: [], dealers: [], rvCatalogCards: [] };
  // RV facets are built from the full catalog. Best Match also uses the full
  // direct VIN set when suppressing stale copies from the aggregator.
  const searchGroups =
    data.dealerSlug || data.category === "rvs-campers" || (bestMatch && preserveAggregatorVins)
      ? []
      : dealerBrowseSearchGroups(data.q, bestMatch);
  const readFullCatalog = () =>
    browseSummaries
      ? shortCache("public-dealer-browse-catalog", 60_000, async () => {
          const { data, error } = await readBrowseProjection(5_000, false, 3_800);
          if (error?.code === "PGRST202") return readFeed();
          if (error || !data) throw new Error("Dealer inventory could not be read.");
          return data;
        })
      : shortCache("public-dealer-inventory", 60_000, () => readFeed());
  const feed = await (data.dealerSlug
    ? readFeed(data.dealerSlug)
    : searchGroups.length
      ? shortCache(
          `public-dealer-search:${browseSummaries}:${JSON.stringify(searchGroups)}`,
          60_000,
          async () => {
            const { data, error } = await readBrowseProjection(
              5_000,
              !browseSummaries,
              3_800,
              searchGroups,
            );
            // Keep Browse working against a database awaiting migration.
            if (error?.code === "PGRST202") return readFullCatalog();
            if (error || !data) throw new Error("Dealer inventory could not be read.");
            return data;
          },
        )
      : readFullCatalog());
  return {
    cards: cards(feed, bestMatch ? { ...data, q: undefined } : data),
    dealers: feed.dealers,
    rvCatalogCards: data.category === "rvs-campers" ? cards(feed, { category: "rvs-campers" }) : [],
  };
}
async function readBrowseProjection(
  limit: number,
  includeDescription = true,
  deadlineMs = 1_750,
  searchGroups?: string[][],
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return withCatalogReadDeadline<{
    data: (Feed & { total: number }) | null;
    error: { code?: string } | null;
  }>(
    (supabaseAdmin as any).rpc("browse_dealer_inventory_prefix", {
      p_limit: limit,
      ...(!includeDescription || searchGroups ? { p_include_description: includeDescription } : {}),
      ...(searchGroups ? { p_search_groups: searchGroups } : {}),
    }),
    deadlineMs,
  );
}

export async function dealerFeedBrowsePrefix(limit: number) {
  const { data, error } = await readBrowseProjection(limit);
  if (error || !data || !Array.isArray(data.vehicles) || !Array.isArray(data.dealers))
    throw new Error("Dealer inventory could not be read.");
  const page = cards(data, {});
  if (page.length !== data.vehicles.length || typeof data.total !== "number")
    throw new Error("Dealer inventory could not be read.");
  return { cards: page, dealers: data.dealers, rvCatalogCards: [], total: data.total };
}

export async function dealerFeedDetail(id: string): Promise<ClassifiedDetail | null> {
  if (!DEALER_FEED_ID.test(id)) return null;
  const feed = await readFeed(undefined, id.slice("dealerfeed-".length), true);
  const row = feed.vehicles[0],
    dealer = row && feed.dealers.find((d) => d.slug === row.dealer_slug);
  const vehicle = row && dealer && publishedFeedVehicle(row, dealer);
  if (!vehicle) return null;
  const card = cards(feed, {})[0];
  if (!card) return null;
  return {
    ...card,
    description: marketCheckDescription(vehicle),
    postalCode: vehicle.location.zip,
    expiresAt: null,
    sellerNote: null,
    variantId: id,
    seller: dealer!.owner_user_id
      ? {
          userId: dealer!.owner_user_id,
          slug: dealer!.slug,
          displayName: dealer!.display_name,
          bio: null,
          avatarUrl: dealer!.logo_url ?? null,
          payoutVerified: false,
          ratingAverage: null,
          reviewCount: 0,
          contactPhone: dealer!.phone,
          contactEmail: dealer!.email ?? null,
          allowInternalMessages: dealer!.inbox_enabled === true,
          sellerType: "Dealer",
        }
      : null,
    images: vehicle.media.photoLinks.map((url) => ({ url, alt: vehicle.heading })),
    shareImageUrl: vehicle.media.photoLinks[0] ?? null,
  };
}
export async function dealerFeedStorefront(slug: string, page = 1, mobileCatalog = false) {
  const feed = await readFeed(slug),
    dealer = feed.dealers[0];
  if (!dealer) return null;
  const mobile = mobileCatalog ? await import("./mobile-storefront-contract.ts") : null;
  if (mobile && !mobile.mobileStorefrontIdentityAllowed(dealer.display_name, null)) return null;
  const all = cards(feed, {});
  const listings = mobile ? all.filter((card) => mobile.mobileStorefrontCardAllowed(card)) : all;
  return {
    id: dealer.dealer_id ?? `dealerfeed-${slug}`,
    messagingEnabled: dealer.inbox_enabled === true && Boolean(dealer.dealer_id),
    ownerUserId: dealer.owner_user_id ?? undefined,
    legalName: dealer.display_name,
    displayName: dealer.display_name,
    slug: dealer.slug,
    phone: dealer.phone,
    email: dealer.email ?? null,
    website: dealer.website,
    addressLine1: dealer.address_line1,
    city: dealer.city,
    state: dealer.state,
    postalCode: dealer.postal_code,
    logoUrl: dealer.logo_url ?? null,
    description: `Vehicle inventory provided with permission by ${dealer.display_name}.`,
    ...dealerInventoryPage(listings, page),
  };
}
