import type { ClassifiedsHome } from "./classifieds.functions";
import { inputFromSearch, type Search } from "./browse-search.ts";
import { selectDiscoveryCards } from "./discovery-ranking.ts";
import { landingPreviewCards } from "./landing-card-pool.ts";
import { LISTING_PREVIEW_LIMIT } from "./listing-preview.ts";
import { seasonalListingRow } from "./seasonal-listings.ts";
import type { ListingCardSummary } from "./listing-card-summary";
import { classifiedShowcaseRows } from "../config/landing-preview-rows.ts";

export function isAllItemsOverview(search: Search) {
  return (
    search.allCategories === true &&
    (search.page ?? 1) === 1 &&
    (!search.sort || search.sort === "newest") &&
    Object.entries(search).every(
      ([key, value]) =>
        value == null ||
        value === false ||
        ["allCategories", "page", "sort"].includes(key) ||
        (key === "view" && value === "grid"),
    )
  );
}

export function generalClassifiedRows(
  saved: ClassifiedsHome | null | undefined,
  listings: readonly ListingCardSummary[],
  search: Search,
) {
  const generalListings = landingPreviewCards(
    [...(saved?.recent ?? []), ...listings],
    inputFromSearch(search),
  ).filter((listing) => !listing.vehicle);
  const seasonal = seasonalListingRow(generalListings, saved?.seasonalThemes);
  const sellerCounts = new Map<string, number>();
  const seasonalCards = selectDiscoveryCards(seasonal?.listings ?? [], LISTING_PREVIEW_LIMIT);
  const seasonalIds = new Set(seasonalCards.map((card) => card.id));
  const otherListings = generalListings.filter((card) => !seasonalIds.has(card.id));
  const first = selectDiscoveryCards(
    otherListings.length ? otherListings : generalListings,
    LISTING_PREVIEW_LIMIT,
    sellerCounts,
  );
  const second = seasonal
    ? seasonalCards
    : selectDiscoveryCards(
        generalListings,
        LISTING_PREVIEW_LIMIT,
        sellerCounts,
        new Set(first.map((card) => card.id)),
      );
  return [
    {
      title: "Top listings",
      listings: first,
    },
    {
      title: seasonal?.title ?? "Newest listings",
      listings: second,
      query: seasonal?.search,
    },
  ];
}

export function varietyOf<T extends { id: string; title: string }>(
  listings: readonly T[],
  count: number,
) {
  const key = (listing: T) =>
    listing.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(" ")
      .slice(0, 4)
      .join(" ");
  const picked: T[] = [];
  const seen = new Set<string>();
  for (const listing of listings) {
    if (seen.has(key(listing))) continue;
    seen.add(key(listing));
    picked.push(listing);
  }
  for (const listing of listings) {
    if (picked.length >= count) break;
    if (!picked.includes(listing)) picked.push(listing);
  }
  return selectDiscoveryCards(
    [...picked, ...listings.filter((card) => !picked.includes(card))],
    count,
  );
}

export function showcaseSearch(search: Search, href: string): Search {
  const params = Object.fromEntries(new URL(href, "https://onbluebird.com").searchParams);
  return {
    ...search,
    ...params,
    // Row links target results, but these are still landing-page previews.
    ...(search.category === "firearms" && search.firearmMode !== "results"
      ? { firearmMode: "landing" as const }
      : {}),
    page: 1,
  };
}

export function classifiedsShowcase(
  saved: ClassifiedsHome | null | undefined,
  rows: readonly { title: string; action: string; href: string }[],
  baseSearch: Search,
  topListings: readonly ListingCardSummary[],
  extraInventory?: readonly ListingCardSummary[],
  select = varietyOf<ListingCardSummary>,
) {
  const pool = [
    ...(saved?.recent ?? []),
    ...(saved?.motors ?? []),
    ...(saved?.onlineMerchandise ?? []),
    ...topListings,
    ...(extraInventory ?? []),
  ];
  const sellerCounts = new Map<string, number>();
  const topCandidates = landingPreviewCards(
    pool,
    inputFromSearch(
      baseSearch.category === "firearms"
        ? {
            ...baseSearch,
            firearmMode: "landing",
            firearmListingType: "Firearm",
            firearmType: undefined,
            firearmBrand: undefined,
            firearmAccessoryType: undefined,
          }
        : baseSearch,
    ),
  );
  const top = selectDiscoveryCards(
    varietyOf(topCandidates, topCandidates.length),
    LISTING_PREVIEW_LIMIT,
    sellerCounts,
  );
  const shownIds = new Set(top.map((listing) => listing.id));
  return rows.map((row) => {
    const matching = landingPreviewCards(
      pool,
      inputFromSearch(showcaseSearch(baseSearch, row.href)),
    );
    const fresh = selectDiscoveryCards(
      select(matching, matching.length),
      LISTING_PREVIEW_LIMIT,
      sellerCounts,
      shownIds,
    );
    const picks =
      fresh.length >= LISTING_PREVIEW_LIMIT
        ? fresh
        : [
            ...fresh,
            ...select(
              matching.filter((listing) => !fresh.some((pick) => pick.id === listing.id)),
              LISTING_PREVIEW_LIMIT - fresh.length,
            ),
          ];
    for (const listing of picks) shownIds.add(listing.id);
    return { title: row.title, href: row.href, action: row.action, listings: picks };
  });
}

export function prepareAllItemsOverview(saved: ClassifiedsHome) {
  if (!saved.recent.length) return null;
  const search = { allCategories: true } as const;
  return {
    total: saved.totalActive,
    generalRows: generalClassifiedRows(saved, [], search),
    showcaseRows: classifiedsShowcase(saved, classifiedShowcaseRows, search, []),
  };
}
