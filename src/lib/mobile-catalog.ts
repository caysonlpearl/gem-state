import { rankBestMatch } from "./best-match.ts";
import { matchesLandingCard, landingCards } from "./landing-card-pool.ts";
import type { ClassifiedBrowseInput } from "./classified-browse-contract.ts";
import { classifiedCategories, isRecreationalVehicleCategory } from "../config/classifieds.ts";
import type { ListingCardSummary } from "./listing-card-summary";
import { mobileListingAllowed } from "./mobile-contract.ts";
import { mobileSaleItem, mobileSaleScope, mixMobileSaleFeed } from "./mobile-sale-feed.ts";
import { homepagePayload, type HomepageSnapshot } from "./homepage-snapshot-contract.ts";
import { initialHomepagePayload } from "./homepage-initial-payload.ts";

/** Reuse the website's row projection after applying the permanent app catalog boundary. */
export function mobileHomepage(snapshot: HomepageSnapshot, now = Date.now()) {
  const payload = homepagePayload(snapshot, now);
  const allowed = (card: ListingCardSummary) =>
    mobileListingAllowed(card) &&
    (!card.externalHome?.cacheExpiresAt || Date.parse(card.externalHome.cacheExpiresAt) > now);
  return initialHomepagePayload(
    {
      ...payload.home,
      motors: payload.home.motors.filter(allowed),
      recent: payload.home.recent.filter(allowed),
      onlineMerchandise: [],
      seasonalThemes: undefined,
    },
    { ...payload.lead, motors: payload.lead.motors.filter(allowed) },
  );
}
type Filters = {
  q?: string;
  category?: string;
  group?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  state?: string;
  priceMin?: number;
  priceMax?: number;
  sort?: string;
  page?: number;
};
/** Use the published card snapshot for opening discovery. Explicit filters
 * and sorts still use the full marketplace browse service. */
export function mobileSnapshotFirst(filters: Filters) {
  return (
    !filters.q?.trim() &&
    !filters.category &&
    !filters.group &&
    !filters.city &&
    !filters.region &&
    !filters.postalCode &&
    !filters.state &&
    filters.priceMin == null &&
    filters.priceMax == null &&
    (!filters.sort || filters.sort === "newest")
  );
}
/** Match the website's existing snapshot freshness ceiling. This is a bounded
 * fallback, not a claim that all matching marketplace inventory was searched. */
export function mobileCachedBrowse(
  snapshot: {
    sections: Record<string, { cards: ListingCardSummary[]; updatedAt: number } | undefined>;
  },
  filters: Filters,
  now = Date.now(),
) {
  const cards = Object.values(snapshot.sections)
    .filter((section) => section && now - section.updatedAt <= 6 * 3600000)
    .flatMap((section) => section!.cards);
  const query = filters.q?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const matches = [...new Map(cards.map((c) => [c.id, c])).values()].filter(
    (card) =>
      mobileListingAllowed(card) &&
      (!card.externalHome?.cacheExpiresAt || Date.parse(card.externalHome.cacheExpiresAt) > now) &&
      (!filters.category || card.categorySlug === filters.category) &&
      (!filters.group ||
        (filters.group === "recreational"
          ? isRecreationalVehicleCategory(card.categorySlug)
          : classifiedCategories.some(
              (c) => c.slug === card.categorySlug && c.group === filters.group,
            ))) &&
      (!filters.city || String(card.city).toLowerCase() === filters.city.toLowerCase()) &&
      (!filters.state || String(card.state).toLowerCase() === filters.state.toLowerCase()) &&
      (!filters.region || card.region === filters.region) &&
      (!filters.postalCode || (card.postalCode ?? "").startsWith(filters.postalCode)) &&
      (filters.priceMin == null || card.priceCents >= filters.priceMin * 100) &&
      (filters.priceMax == null || card.priceCents <= filters.priceMax * 100) &&
      query.every((term) => String(card.title).toLowerCase().includes(term)),
  );
  matches.sort(
    (a, b) =>
      (filters.sort === "price_low"
        ? a.priceCents - b.priceCents
        : filters.sort === "price_high"
          ? b.priceCents - a.priceCents
          : filters.sort === "mileage_low"
            ? (a.vehicle?.mileage ?? Infinity) - (b.vehicle?.mileage ?? Infinity)
            : Date.parse(b.createdAt) - Date.parse(a.createdAt)) ||
      String(a.id).localeCompare(String(b.id)),
  );
  const page = filters.page ?? 1,
    pageSize = 24;
  return {
    listings: matches.slice((page - 1) * pageSize, page * pageSize),
    total: matches.length,
    page,
    pageSize,
    incomplete: true,
  };
}

/** Full-filter fallback uses the website predicate, never the older basic discovery filter. */
export function mobileCachedSearch(
  snapshot: {
    sections: Record<string, { cards: ListingCardSummary[]; updatedAt: number } | undefined>;
  },
  filters: ClassifiedBrowseInput,
  now = Date.now(),
) {
  const cards = Object.values(snapshot.sections)
    .filter((section) => section && now - section.updatedAt <= 6 * 3600000)
    .flatMap((section) => section!.cards)
    .filter(
      (card) =>
        mobileListingAllowed(card) &&
        (!card.externalHome?.cacheExpiresAt || Date.parse(card.externalHome.cacheExpiresAt) > now),
    );
  const matchInput = filters.sort === "best_match" ? { ...filters, q: undefined } : filters;
  const matching = landingCards(cards, matchInput).filter(
    (card) => !mobileSaleScope(filters) || mobileSaleItem(card),
  );
  const page = filters.page ?? 1,
    pageSize = 24;
  const matches =
    filters.sort === "best_match"
      ? rankBestMatch(matching, filters, { now })
      : mobileSaleScope(filters) && !filters.sort
        ? mixMobileSaleFeed(matching, [], page * pageSize)
        : matching;
  return {
    listings: matches.slice((page - 1) * pageSize, page * pageSize),
    total: filters.sort === "best_match" ? matches.length : matching.length,
    page,
    pageSize,
    incomplete: true,
  };
}

/** Source adapters can return a broader cache than a specialized query. Recheck every
 * public predicate before exposing a full-search page. Ownership filtering was already
 * resolved by the domain service; a snapshot cannot establish it and stays fail-closed. */
export function mobileSearchPage<T extends ListingCardSummary>(
  page: {
    listings: T[];
    total: number;
    page: number;
    pageSize: number;
    incomplete?: boolean;
    limitedResults?: boolean;
    bestMatchModel?: string;
  },
  filters: ClassifiedBrowseInput,
) {
  const publicFilters = {
    ...filters,
    q: filters.sort === "best_match" ? undefined : filters.q,
    sellerSlug: undefined,
    dealerSlug: undefined,
  };
  const listings = page.listings.filter(
    (card) =>
      mobileListingAllowed(card) &&
      (!mobileSaleScope(filters) || mobileSaleItem(card)) &&
      matchesLandingCard(card, publicFilters),
  );
  return {
    ...page,
    listings,
    incomplete:
      page.incomplete === true ||
      page.limitedResults === true ||
      listings.length !== page.listings.length,
  };
}
