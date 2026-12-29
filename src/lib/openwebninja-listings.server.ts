import type {
  ClassifiedBrowseInput,
  ClassifiedCard,
  ClassifiedDetail,
} from "./classifieds.functions";
import {
  HOME_FEED_REGIONS,
  homeFeedRegion,
  homeAddressIdentity,
  homeInRegionalFeed,
  homeSearchReserve,
} from "./home-feed-regions";
import { hasCompleteHomeDetails } from "./openwebninja-cache";
import { matchesLandingCard } from "./landing-card-pool";
import {
  dedupeImageUrls,
  OPENWEBNINJA_ID,
  listedAt,
  canonicalHomePropertyType,
  type OpenWebNinjaHome,
} from "./openwebninja-contract";
import { searchHomesArea, type HomeProvider } from "./openwebninja.server";

/** Legacy city searches can still be refreshed by an operator. Public
 * inventory is selected from all saved searches rather than this allowlist. */
export const OPENWEBNINJA_CITIES = ["Boise", "Meridian", "Nampa", "Idaho Falls", "Coeur d'Alene"];

/** Three regional feeds with weekly, paginated searches and separate budgets. */
export const OPENWEBNINJA_AREAS = HOME_FEED_REGIONS;

export function canIncludeOpenWebNinja(data: ClassifiedBrowseInput) {
  if (data.includeAllMocks || data.sellerSlug || data.dealerSlug || data.group) return false;
  return data.category === "other-real-estate" && data.homeTab !== "build";
}

export function openWebNinjaCard(home: OpenWebNinjaHome): ClassifiedCard {
  return {
    id: `openwebninja-${home.id}`,
    productId: `openwebninja-${home.id}`,
    productSlug: "",
    title: home.address,
    city: home.city,
    state: home.state,
    region: "",
    postalCode: home.zip,
    priceCents: home.priceCents,
    currency: "USD",
    categorySlug: "other-real-estate",
    categoryName: "Homes",
    condition: "",
    fulfillmentMode: "",
    createdAt: listedAt(home),
    isFeatured: home.isFeatured,
    imageUrl: home.imageUrl,
    vehicle: null,
    externalHome: {
      source: "OpenWeb Ninja",
      address: home.address,
      latitude: home.latitude,
      longitude: home.longitude,
      sourceUrl: home.sourceUrl,
      cacheExpiresAt: home.cacheExpiresAt,
    },
    home: {
      mode: home.mode,
      propertyType: canonicalHomePropertyType(home.propertyType) ?? "Home",
      bedrooms: home.beds,
      bathrooms: home.baths,
      squareFeet: home.sqft,
      openHouse: home.openHouse,
      zestimate: home.zestimate,
      rentZestimate: home.rentZestimate,
    },
  };
}

export async function openWebNinjaCards(data: ClassifiedBrowseInput): Promise<ClassifiedCard[]> {
  if (!canIncludeOpenWebNinja(data)) return [];
  const ninja = await import("./openwebninja.server");
  const [homes, completeIds] = await Promise.all([
    ninja.cachedHomes(),
    ninja.completeHomeThumbnails(),
  ]);
  const q = data.q?.trim().toLowerCase();
  const seen = new Set<string>();
  return homes
    .filter((home) => completeIds.has(home.id) && homeInRegionalFeed(home))
    .filter((home) => {
      const identity = homeAddressIdentity(home);
      if (seen.has(identity)) return false;
      seen.add(identity);
      return true;
    })
    .filter(
      (home) =>
        !q || `${home.address} ${home.city} ${home.propertyType ?? ""}`.toLowerCase().includes(q),
    )
    .map((home) =>
      openWebNinjaCard({ ...home, imageUrl: completeIds.get(home.id) ?? home.imageUrl }),
    )
    .filter((card) => matchesLandingCard(card, { ...data, q: undefined }));
}

/** Refresh both published inventory and discovery searches weekly. */
export const PUBLISHED_AREA_REFRESH_DAYS = 7;
export const PREVIEW_AREA_REFRESH_DAYS = 7;
const PROVIDERS: HomeProvider[] = [...new Set(HOME_FEED_REGIONS.map((region) => region.provider))];

/**
 * One step of the scheduled homes job for each subscription, at most one
 * call each: refresh one of its area lists that is due, otherwise fetch full
 * details for one home in its exclusively owned region. Details are fetched
 * once per home, and existing complete records are reused by address.
 */
export async function advanceHomeFeed(areaKey?: (typeof HOME_FEED_REGIONS)[number]["key"]) {
  const selectedArea = HOME_FEED_REGIONS.find((area) => area.key === areaKey);
  const providers = selectedArea ? [selectedArea.provider] : PROVIDERS;
  const sweep = { attempted: new Set<string>(), completed: new Set<string>() };
  const results = await Promise.all(
    providers.map(
      async (provider) =>
        [
          provider,
          await advanceHomeFeedFor(provider, sweep, areaKey).catch((error) => ({
            error: String(error?.message ?? error),
          })),
        ] as const,
    ),
  );
  return Object.fromEntries(results);
}

async function advanceHomeFeedFor(
  provider: HomeProvider,
  sweep: { attempted: Set<string>; completed: Set<string> },
  areaKey?: (typeof HOME_FEED_REGIONS)[number]["key"],
) {
  const ninja = await import("./openwebninja.server");
  const db = ninja.cacheDb();
  if (!db || !ninja.openWebNinjaConfigured(provider)) return { skipped: "not configured" };
  const now = Date.now();
  const since = new Date(now - 31 * 86_400_000).toISOString();
  const today = now - 86_400_000;
  const { data: recentRequests, error: paceError } = await db
    .from("openwebninja_api_requests")
    .select("cache_key,provider,account,created_at")
    .gte("created_at", since)
    .limit(800);
  const providerRequests = (recentRequests ?? []).filter((row) => row.provider === provider);
  if (paceError) return { skipped: "per-provider budgets not set up" };
  const budgets = ninja.homeProviderAccounts(provider).map((account) => {
    const requests = providerRequests.filter((row) => (row.account ?? "primary") === account);
    return { account, requests };
  });
  const available = budgets.filter((budget) => budget.requests.length < 100);
  if (!available.length) return { skipped: "monthly allowance reached" };
  // A failed/partial property must not monopolize the queue or be retried by
  // the other subscription immediately. Retry it after a day, within DB caps.
  const attempted = new Set<string>();
  let lastProviderDetail: { id: string; requestedAt: number } | undefined;
  for (const row of recentRequests ?? []) {
    try {
      const key = JSON.parse(row.cache_key);
      if (key.kind !== "property" || key.id == null) continue;
      const id = String(key.id);
      const requestedAt = Date.parse(row.created_at) || now;
      if (requestedAt >= today) attempted.add(id);
      if (row.provider === provider && requestedAt > (lastProviderDetail?.requestedAt ?? 0))
        lastProviderDetail = { id, requestedAt };
    } catch {
      /* Old malformed diagnostics are not property candidates. */
    }
  }
  const have = await ninja.completeHomeDetailIds();
  const dueDetails = await ninja.propertyDetailRefreshIds();

  const searchKeys = HOME_FEED_REGIONS.filter((area) => area.provider === provider).flatMap((area) =>
    (["buy", "rent"] as const).flatMap((mode) =>
      Array.from({ length: mode === "buy" ? area.salePages : area.rentPages }, (_, index) => ({
        area,
        mode,
        page: index + 1,
        key: ninja.areaSearchKey("ID", area.key, mode, provider, index + 1),
      })),
    ),
  );
  const { data: searchRows, error: searchError } = await db
    .from("openwebninja_cache")
    .select("cache_key,payload,expires_at")
    // A pattern, not .in(): the JSON keys contain commas, which break
    // PostgREST's in-list and silently match nothing.
    .like("cache_key", '%"kind":"area-search"%');
  if (searchError) return { skipped: "saved searches unavailable" };
  const rowByKey = new Map((searchRows ?? []).map((row) => [row.cache_key, row]));

  // 1. This subscription's most overdue area list.
  const due = searchKeys
    .filter((entry) => !areaKey || entry.area.key === areaKey)
    .map((entry) => {
      const row = rowByKey.get(entry.key);
      const ttl =
        row && JSON.parse(row.cache_key).v >= 3 ? ninja.REGIONAL_SEARCH_CACHE_MS : ninja.CACHE_MS;
      const fetchedAt = row ? Date.parse(row.expires_at) - ttl : 0;
      const published = (row?.payload?.homes ?? []).some((home: { id: string }) =>
        have.has(home.id),
      );
      const refreshDays = published ? PUBLISHED_AREA_REFRESH_DAYS : PREVIEW_AREA_REFRESH_DAYS;
      return { ...entry, overdueBy: Date.now() - fetchedAt - refreshDays * 86_400_000 };
    })
    .filter((entry) => entry.overdueBy > 0)
    .sort((a, b) => b.overdueBy - a.overdueBy)[0];
  if (due) {
    const budget = available.find((entry) => entry.requests.length < 100);
    if (!budget) return { skipped: "monthly allowance reached" };
    const result = await searchHomesArea("ID", due.area, due.mode, {
      forceRefresh: true,
      provider,
      page: due.page,
      account: budget.account,
    });
    return {
      refreshed: `${due.area.key} ${due.mode} page ${due.page}`,
      homes: result.homes.length,
      account: budget.account,
    };
  }

  // Both accounts maintain the same inventory. Reserve the remaining weekly
  // searches once across their combined allowance, not once per account.
  const maintenanceReserve = homeSearchReserve(
    providerRequests,
    new Set(searchKeys.map((entry) => entry.key)),
  );
  const remaining = budgets.reduce(
    (sum, budget) => sum + Math.max(0, 100 - budget.requests.length),
    0,
  );
  // The current reservation RPC accepts up to 15 reserved requests. Seed
  // additional weekly searches first when a new area's cold reserve is higher.
  if (remaining <= maintenanceReserve || maintenanceReserve > 15)
    return {
      skipped: "weekly refresh allowance protected",
      remaining,
      reservedForSearches: maintenanceReserve,
    };
  const budget = available[0];

  // 2. Refill an empty sale or rental tab, then prioritize monthly renewals.
  const allHomes = await ninja.cachedHomes();
  const completeAddresses = new Set(
    allHomes.filter((home) => have.has(home.id)).map(homeAddressIdentity),
  );
  const homes = allHomes.filter((home) => {
    const region = homeFeedRegion(home);
    return (
      region?.provider === provider &&
      (!areaKey || region.key === areaKey) &&
      homeInRegionalFeed(home) &&
      home.id.startsWith("redfin-") === (provider === "redfin") &&
      // A vacant lot cannot satisfy the complete-home gate.
      (home.propertyType !== "Land" ||
        [home.beds, home.baths, home.sqft].some((value) => typeof value === "number" && value > 0))
    );
  });
  const regionMode = (home: OpenWebNinjaHome) => `${homeFeedRegion(home)?.key}:${home.mode}`;
  const completeModes = new Set(homes.filter((home) => have.has(home.id)).map(regionMode));
  const twinFallsRentals = new Set(
    homes
      .filter((home) => home.mode === "rent" && home.city.trim().toLowerCase() === "twin falls")
      .map((home) => home.id),
  );
  const houseTypes = ["Single-family home", "Townhome", "Duplex"];
  const needsLocalRentalHouse = !homes.some(
    (home) =>
      twinFallsRentals.has(home.id) &&
      have.has(home.id) &&
      houseTypes.includes(canonicalHomePropertyType(home.propertyType) ?? ""),
  );
  const priorityHouse = (home: OpenWebNinjaHome) => {
    if (
      !needsLocalRentalHouse ||
      homeFeedRegion(home)?.key !== "magic-valley" ||
      !houseTypes.includes(canonicalHomePropertyType(home.propertyType) ?? "")
    )
      return 0;
    return twinFallsRentals.has(home.id) ? 2 : 1;
  };
  // Search pages arrive at different times. Alternating successful reservations
  // gives Twin Falls a turn even when Eastern Idaho's newer searches sort first.
  const twinFallsTurn = !twinFallsRentals.has(lastProviderDetail?.id ?? "");
  const detailTurn = (home: OpenWebNinjaHome) =>
    Number(provider === "realestate" && !areaKey && twinFallsRentals.has(home.id) === twinFallsTurn);
  const ids = [
    ...new Set(
      homes
        .filter((home) => !completeAddresses.has(homeAddressIdentity(home)) || have.has(home.id))
        .sort(
          (a, b) =>
            priorityHouse(b) - priorityHouse(a) ||
            Number(!completeModes.has(regionMode(b))) - Number(!completeModes.has(regionMode(a))) ||
            detailTurn(b) - detailTurn(a) ||
            Number(dueDetails.has(b.id)) - Number(dueDetails.has(a.id)),
        )
        .map((home) => home.id),
    ),
  ];
  const next = ids.find((id) => !have.has(id) && !attempted.has(id) && !sweep.attempted.has(id));
  if (!next)
    return {
      done: ids.every((id) => have.has(id)),
      homes: ids.length,
      skipped: "no eligible detail candidates",
    };
  sweep.attempted.add(next);
  const detail = await ninja.propertyDetails(next, null, {
    provider,
    account: budget.account,
    budget: {
      accounts: budgets.map((entry) => entry.account),
      reservedSearches: maintenanceReserve,
    },
  });
  // A budget rejection reserves no call. The same region owner may retry
  // later; upstream attempts are also protected by the DB ledger.
  if (!detail.ok && detail.status === "limited") sweep.attempted.delete(next);
  // Skip duplicate work within this sweep without modifying the public
  // eligibility cache; public visibility still requires a saved detail row.
  if (detail.ok) sweep.completed.add(next);
  return {
    detailed: next,
    account: budget.account,
    ok: detail.ok,
    remaining: ids.filter((id) => !have.has(id) && !sweep.completed.has(id)).length,
  };
}

/** Operator-only refresh of all statewide geographic feeds. */
export async function refreshOpenWebNinjaSearches() {
  const { searchHomesArea: searchArea } = await import("./openwebninja.server");
  const responses = await Promise.all(
    HOME_FEED_REGIONS.flatMap((area) =>
      (["buy", "rent"] as const).flatMap((mode) =>
        Array.from({ length: mode === "buy" ? area.salePages : area.rentPages }, (_, index) =>
          searchArea("ID", area, mode, {
            forceRefresh: true,
            provider: area.provider,
            page: index + 1,
          }),
        ),
      ),
    ),
  );
  return {
    areas: HOME_FEED_REGIONS.length,
    modes: 2,
    refreshed: responses.filter((response) => response.homes.length > 0).length,
  };
}

export async function openWebNinjaDetail(listingId: string): Promise<ClassifiedDetail | null> {
  const match = listingId.match(OPENWEBNINJA_ID);
  const id = match?.[0].slice("openwebninja-".length);
  if (!id) return null;
  const { cachedHome, propertyDetails } = await import("./openwebninja.server");
  const found = await cachedHome(id);
  if (!found?.home || !homeInRegionalFeed(found.home)) return null;
  const home = found.home;
  const details = await propertyDetails(home.id, home.sourceUrl, { cacheOnly: true });
  const extra = details.ok ? details.value : null;
  // Direct links follow the same completeness gate as public browse.
  if (!hasCompleteHomeDetails(extra)) return null;
  const card = openWebNinjaCard(home);
  // Cached property payloads may predate the provider-variant normalizer, so
  // apply the same dedupe when reading them instead of spending another API
  // request just to rewrite an existing cache entry.
  const images = extra?.images.length
    ? dedupeImageUrls(extra.images)
    : home.imageUrl
      ? [home.imageUrl]
      : [];
  const priceHistory = [
    ...(extra?.priceHistory ?? []),
    ...(extra?.originalListPrice
      ? [{ label: "Original list price", amount: extra.originalListPrice, date: null }]
      : []),
    ...(extra?.lastSalePrice
      ? [{ label: "Last recorded sale", amount: extra.lastSalePrice, date: extra.lastSaleDate }]
      : []),
    ...(extra?.priceReducedAt
      ? [
          {
            label: "Recent price reduction",
            amount: home.priceCents / 100,
            date: extra.priceReducedAt,
          },
        ]
      : []),
    { label: "Current list price", amount: home.priceCents / 100, date: null },
  ].filter(
    (entry, index, all) =>
      index === 0 || entry.amount !== all[index - 1]?.amount || entry.date !== all[index - 1]?.date,
  );
  const acreage = extra?.lotSize && extra.lotSize > 0 ? extra.lotSize / 43_560 : null;
  return {
    ...card,
    externalHome: {
      ...card.externalHome,
      source: "OpenWeb Ninja",
      sourceUrl: extra?.url ?? home.sourceUrl,
      // Details cached before attribution was kept have none.
      listedBy: extra?.listedBy ?? null,
      schools: extra?.schools ?? [],
    },
    listingNumber: home.id,
    description: extra?.description ?? null,
    postalCode: home.zip,
    expiresAt: null,
    sellerNote: null,
    variantId: card.id,
    seller: null,
    home: {
      ...card.home!,
      propertyType: extra?.propertyType ?? card.home!.propertyType,
      bedrooms:
        extra?.bedrooms != null && extra.bedrooms >= 0 ? extra.bedrooms : card.home!.bedrooms,
      bathrooms: extra?.bathrooms && extra.bathrooms > 0 ? extra.bathrooms : card.home!.bathrooms,
      squareFeet:
        extra?.squareFeet && extra.squareFeet > 0 ? extra.squareFeet : card.home!.squareFeet,
      yearBuilt: extra?.yearBuilt ?? null,
      acreage: acreage ? `${acreage.toFixed(2)} acres` : null,
      heating: extra?.heating ?? null,
      cooling: extra?.cooling ?? null,
      garageParking: extra?.parking ?? null,
      hoaFees: extra?.hoaFees ?? null,
      schoolDistrict: extra?.schoolDistrict ?? null,
      amenities: extra?.amenities ?? [],
      appliancesIncluded: extra?.appliances ?? null,
      exteriorMaterial: extra?.exteriorMaterial ?? null,
      specialFeatures: extra?.specialFeatures ?? null,
      priceHistory,
      taxHistory: extra?.taxHistory ?? [],
      zestimate: extra?.zestimate ?? home.zestimate ?? null,
      rentZestimate: extra?.rentZestimate ?? home.rentZestimate ?? null,
      openHouse: extra?.openHouse ?? home.openHouse ?? null,
    },
    images: images.map((url) => ({ url, alt: card.title })),
  } as unknown as ClassifiedDetail;
}
