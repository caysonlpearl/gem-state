import { isHomepageVehicleListing } from "./homepage-listing-rows.ts";
import { businessForListing } from "./business-performance.ts";
import { selectDiscoveryCards } from "./discovery-ranking.ts";
import type { ClassifiedCard, ClassifiedsHome, ClassifiedsHomeLead } from "./classifieds.functions";
import type { ListingCardSummary } from "./listing-card-summary";
import { landingPreviewInputs } from "./landing-coverage.ts";
import { matchesLandingCard } from "./landing-card-pool.ts";
import { classifiedCategories } from "../config/classifieds.ts";
import { activeSeasonalThemes } from "./seasonal-listings.ts";
import { mixMobileSaleFeed } from "./mobile-sale-feed.ts";
import { LISTING_PREVIEW_LIMIT } from "./listing-preview.ts";

export const HOME_SNAPSHOT_VERSION = 1;
export const HOME_CACHE_LAYOUT_VERSION = 9;
export const HOME_REFRESH_MS = 5 * 60_000;
export const HOME_POPULAR_LIMIT = 150;
export const HOME_MAX_STALE_MS = 6 * 60 * 60_000;
export const HOME_SOURCE_KEYS = [
  "native",
  "vehicles",
  "homes",
  "jobs",
  "services",
  "pets",
  "merchandise",
] as const;
export type HomeSourceKey = (typeof HOME_SOURCE_KEYS)[number];
export type HomeSection = {
  updatedAt: number;
  cards: ListingCardSummary[];
  total?: number;
  categoryCounts?: Record<string, number>;
};
export type HomepageSnapshot = {
  version: 1;
  layoutVersion?: number;
  generatedAt: number;
  sections: Partial<Record<HomeSourceKey, HomeSection>>;
  popularListingIds?: string[];
  sourceFailures?: Partial<
    Record<HomeSourceKey, { at: number; reason: "timeout" | "request_limit" | "unavailable" }>
  >;
};

/** Explicit public-card projection: never persist raw provider payloads, seller
 * accounts, evidence, descriptions, private contacts, or detail-page galleries. */
export function homepageCard(card: ClassifiedCard): ListingCardSummary {
  const {
    id,
    title,
    discoverySellerKey,
    productId,
    productSlug,
    priceCents,
    priceOnRequest,
    currency,
    city,
    state,
    region,
    postalCode,
    categorySlug,
    categoryName,
    condition,
    fulfillmentMode,
    createdAt,
    isFeatured,
    imageUrl,
    vehicle,
    pet,
    home,
    dealer,
    itemDetails,
    directory,
    externalHome,
    externalJob,
    externalPet,
    externalMerchandise,
  } = card;
  return {
    ...(businessForListing(card) ? { businessAttribution: businessForListing(card)! } : {}),
    id,
    title,
    discoverySellerKey,
    productId,
    productSlug,
    priceCents,
    ...(priceCents === 0 && priceOnRequest === true ? { priceOnRequest: true } : {}),
    currency,
    city,
    state,
    region,
    postalCode,
    categorySlug,
    categoryName,
    condition,
    fulfillmentMode,
    createdAt,
    isFeatured,
    imageUrl,
    vehicle,
    pet,
    home,
    dealer,
    itemDetails,
    directory,
    externalHome,
    externalJob,
    externalPet,
    externalMerchandise,
    // Preserve fixed keyword-row eligibility without shipping descriptions.
    landingKeywords: [
      ...new Set(
        landingPreviewInputs
          .filter((input) => input.q && matchesLandingCard(card, input))
          .map((input) => input.q!),
      ),
    ],
    ...(card.externalVehicle
      ? { externalVehicle: { sourceKind: card.externalVehicle.sourceKind } }
      : {}),
    ...(card.job
      ? { job: { ...card.job, jobSummary: "", responsibilities: [], qualifications: [] } }
      : {}),
    ...(card.service ? { service: { ...card.service, reviews: [] } } : {}),
  };
}

export function validHomepageSnapshot(value: unknown): value is HomepageSnapshot {
  if (!value || typeof value !== "object") return false;
  const s = value as HomepageSnapshot;
  if (
    s.version !== HOME_SNAPSHOT_VERSION ||
    !Number.isFinite(s.generatedAt) ||
    !s.sections ||
    typeof s.sections !== "object" ||
    (s.popularListingIds !== undefined &&
      (!Array.isArray(s.popularListingIds) ||
        s.popularListingIds.length > HOME_POPULAR_LIMIT ||
        s.popularListingIds.some((id) => typeof id !== "string" || id.length > 200)))
  )
    return false;
  return Object.entries(s.sections).every(
    ([key, section]) =>
      HOME_SOURCE_KEYS.includes(key as HomeSourceKey) &&
      section &&
      Number.isFinite(section.updatedAt) &&
      Array.isArray(section.cards) &&
      section.cards.length <= 1000 &&
      section.cards.every(
        (c) =>
          c &&
          typeof c.id === "string" &&
          typeof c.title === "string" &&
          typeof c.priceCents === "number",
      ),
  );
}

const newest = (a: ListingCardSummary, b: ListingCardSummary) =>
  Number(b.isFeatured) - Number(a.isFeatured) ||
  (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) ||
  a.id.localeCompare(b.id);
const motorCategories = new Set<string>(
  classifiedCategories
    .filter((category) => category.group === "motors")
    .map((category) => category.slug),
);
export function uniqueHomeCards(cards: ListingCardSummary[]) {
  return [...new Map(cards.map((card) => [card.id, card])).values()];
}

/** Expiry applies to each source's last successful read, not the last time a
 * different source refreshed. A failed source therefore cannot live forever. */
export function homepagePayload(
  snapshot: HomepageSnapshot,
  now = Date.now(),
  regionalPreviews = false,
): { home: ClassifiedsHome; lead: ClassifiedsHomeLead } {
  const rows = (key: HomeSourceKey) => {
    const section = snapshot.sections[key];
    return section && now - section.updatedAt <= HOME_MAX_STALE_MS ? section.cards : [];
  };
  const regionalRows = (key: HomeSourceKey) =>
    rows(key).filter((card) => regionalPreviews || card.state === "ID");
  const native = rows("native");
  const motors = uniqueHomeCards([
    ...native.filter((c) => motorCategories.has(c.categorySlug ?? "")),
    ...rows("vehicles"),
  ])
    .filter((c) => c.state === "ID")
    .sort(newest);
  const recent = uniqueHomeCards([
    ...native,
    ...regionalRows("homes"),
    ...regionalRows("jobs"),
    ...rows("services"),
    ...regionalRows("pets"),
  ]).sort(newest);
  const categoryCounts = {
    ...(native.length ? (snapshot.sections.native?.categoryCounts ?? {}) : {}),
  };
  const jobs = recent.filter((c) => c.job).length;
  categoryCounts.jobs = jobs;
  const totalActive =
    (native.length ? (snapshot.sections.native?.total ?? native.length) : 0) +
    regionalRows("jobs").length;
  return {
    home: {
      categoryCounts,
      totalActive,
      motors,
      recent,
      ...(!regionalPreviews
        ? {
            regionalPets: rows("pets")
              .filter((card) => card.pet && card.state && card.state !== "ID")
              .sort(newest),
          }
        : {}),
      onlineMerchandise: rows("merchandise"),
      seasonalThemes: activeSeasonalThemes(now),
    },
    lead: {
      categoryCounts,
      totalActive,
      ...(snapshot.sourceFailures?.vehicles || snapshot.sourceFailures?.native
        ? { inventoryUnavailable: true }
        : {}),
      motors: selectDiscoveryCards(
        motors.filter((c) => c.categorySlug === "cars-trucks" && isHomepageVehicleListing(c)),
        24,
      ),
    },
  };
}

/** Shared app discovery mix, with aggregate demand as a preference among current cards. */
export function homepageForYou(
  { recent, motors }: ClassifiedsHome,
  popularListingIds: readonly string[] = [],
) {
  const candidates = [...recent, ...motors].filter((card) => card.state === "ID");
  const popular = new Set(popularListingIds);
  const preferred = mixMobileSaleFeed(
    candidates.filter((card) => popular.has(card.id)),
    popularListingIds,
    Math.floor(LISTING_PREVIEW_LIMIT / 2),
  );
  return mixMobileSaleFeed(
    candidates,
    preferred.map(({ id }) => id),
    LISTING_PREVIEW_LIMIT,
  );
}
