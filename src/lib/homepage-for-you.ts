import type { ListingCardSummary } from "./listing-card-summary";
import { LISTING_PREVIEW_LIMIT } from "./listing-preview.ts";
import { mixMobileSaleFeed, mobileSaleItem } from "./mobile-sale-feed.ts";

const CONTEXT_CARD_LIMIT = Math.floor((LISTING_PREVIEW_LIMIT * 2) / 3);

type SearchContext = { term: string; category: string };
type Context = SearchContext & { matchesArea?: (card: ListingCardSummary) => boolean };
type ViewedListing = {
  id: string;
  category: string;
  type: string;
  make: string;
  model: string;
  seconds: number;
  at: number;
};

type HomepageActivity = {
  search?: SearchContext & { at: number };
  views: ViewedListing[];
};

const CONTEXT_LIFETIME = 30 * 60_000;
const ACTIVITY_KEY = "bb.home-for-you.activity.v1";
const DISCOVERY_KEY = "bb.home-for-you.discovery.v1";
let tabActivity: HomepageActivity | undefined;
let discoveryVisit: number | undefined;

function loadHomepageActivity(): HomepageActivity {
  try {
    const stored: HomepageActivity = JSON.parse(
      window.sessionStorage.getItem(ACTIVITY_KEY) ?? "null",
    );
    const search = stored?.search;
    return {
      search:
        search && typeof search.term === "string" && typeof search.category === "string"
          ? search
          : undefined,
      views: Array.isArray(stored?.views)
        ? stored.views
            .slice(0, 8)
            .filter(
              (view) =>
                view &&
                typeof view.id === "string" &&
                typeof view.category === "string" &&
                Number.isFinite(view.seconds),
            )
        : [],
    };
  } catch {
    return { views: [] };
  }
}

function storeHomepageActivity(activity: HomepageActivity) {
  tabActivity = activity;
  try {
    window.sessionStorage.setItem(ACTIVITY_KEY, JSON.stringify(activity));
  } catch {
    // The current document still works when browser storage is blocked.
  }
}

export function homepageDiscoveryVisit() {
  if (typeof window === "undefined") return 0;
  if (discoveryVisit !== undefined) return discoveryVisit;
  try {
    const stored = window.sessionStorage.getItem(DISCOVERY_KEY);
    const previous = Number(stored);
    discoveryVisit =
      stored !== null && Number.isSafeInteger(previous) && previous >= 0
        ? (previous + 1) % 1_000_000
        : 0;
    window.sessionStorage.setItem(DISCOVERY_KEY, String(discoveryVisit));
  } catch {
    discoveryVisit = Math.floor(Math.random() * 100);
  }
  return discoveryVisit;
}

export function rotateHomepageDiscovery<T>(
  cards: readonly T[],
  visit: number,
  limit = cards.length,
) {
  const length = Math.min(cards.length, limit);
  if (length < 2) return cards;
  const offset = (visit * (length > 3 ? 3 : 1)) % length;
  return offset
    ? [...cards.slice(offset, length), ...cards.slice(0, offset), ...cards.slice(length)]
    : cards;
}

function searchWords(term: string) {
  return term.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function hasSearch({ term, category }: SearchContext) {
  return Boolean(category || searchWords(term).join("").length >= 2);
}

function listingType(card: ListingCardSummary) {
  return (
    card.vehicle?.bodyStyle ||
    card.itemDetails?.powersportsSubtype ||
    card.itemDetails?.itemType ||
    card.home?.mode ||
    ""
  ).toLowerCase();
}

export function rememberHomepageSearch(context: SearchContext) {
  if (typeof window === "undefined" || !hasSearch(context)) return;
  storeHomepageActivity({
    ...readHomepageActivity(),
    search: { term: context.term.slice(0, 160), category: context.category, at: Date.now() },
  });
}

export function rememberHomepageListing(listing: ListingCardSummary, seconds = 0) {
  if (typeof window === "undefined" || !listing.categorySlug || !mobileSaleItem(listing)) return;
  const activity = readHomepageActivity();
  const previous = activity.views.find((view) => view.id === listing.id);
  if (seconds && !previous) return;
  storeHomepageActivity({
    ...activity,
    views: [
      {
        id: listing.id,
        category: listing.categorySlug,
        type: listingType(listing),
        make: listing.vehicle?.make?.toLowerCase() ?? "",
        model: listing.vehicle?.model?.toLowerCase() ?? "",
        seconds: Math.min(120, Math.max(seconds, previous?.seconds ?? 0)),
        at: Date.now(),
      },
      ...activity.views.filter((view) => view.id !== listing.id),
    ].slice(0, 8),
  });
}

export function clearHomepageActivity() {
  tabActivity = { views: [] };
  try {
    window.sessionStorage.removeItem(ACTIVITY_KEY);
  } catch {
    // No tab storage to clear.
  }
}

export function readHomepageActivity(now = Date.now()): HomepageActivity {
  if (typeof window === "undefined") return { views: [] };
  const { search, views } = (tabActivity ??= loadHomepageActivity());
  const recent = (at: number) => Number.isFinite(at) && now >= at && now - at < CONTEXT_LIFETIME;
  return {
    search: search && recent(search.at) ? search : undefined,
    views: views.filter(({ at }) => recent(at)),
  };
}

function matchingSearch(cards: readonly ListingCardSummary[], { category, term }: SearchContext) {
  const words = searchWords(term);
  return cards.filter((card) => {
    if (category && card.categorySlug !== category) return false;
    const searchable = [
      card.title,
      card.categoryName,
      card.vehicle?.year,
      card.vehicle?.make,
      card.vehicle?.model,
      card.vehicle?.trim,
      card.vehicle?.bodyStyle,
      card.itemDetails?.itemType,
      card.itemDetails?.powersportsSubtype,
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => searchable.includes(word));
  });
}

/** Rank public cards in the browser. The open tab's context never leaves the browser here. */
function homepageContextPicks(
  candidates: readonly ListingCardSummary[],
  context: Context,
  activity?: ReturnType<typeof readHomepageActivity>,
) {
  const { matchesArea } = context;
  const unique = [...new Map(candidates.map((card) => [card.id, card])).values()];
  const available = unique.filter((card) => card.state === "ID" || matchesArea?.(card));
  const mix = (cards: readonly ListingCardSummary[], preferred: string[] = []) => {
    const nearby = matchesArea
      ? mixMobileSaleFeed(cards.filter(matchesArea), preferred, CONTEXT_CARD_LIMIT)
      : [];
    const nearbyIds = new Set(nearby.map(({ id }) => id));
    return [
      ...nearby,
      ...mixMobileSaleFeed(
        cards.filter((card) => card.state === "ID" && !nearbyIds.has(card.id)),
        preferred,
        CONTEXT_CARD_LIMIT - nearby.length,
      ),
    ];
  };

  if (hasSearch(context)) return mix(matchingSearch(available, context));

  const views = activity?.views ?? [];
  const viewed = new Set(views.map(({ id }) => id));
  const unseen = available.filter(({ id }) => !viewed.has(id));
  const search = activity?.search;
  const searchPicks = search ? mix(matchingSearch(unseen, search)) : [];
  const scored = unseen
    .map((card) => {
      const score = views.reduce((sum, view, index) => {
        if (card.categorySlug !== view.category) return sum;
        const sameType = Boolean(view.type && listingType(card) === view.type);
        const sameMake = Boolean(view.make && card.vehicle?.make?.toLowerCase() === view.make);
        const sameModel = sameMake && view.model === card.vehicle?.model?.toLowerCase();
        const similarity = 1 + 2 * Number(sameType) + 2 * Number(sameMake) + 3 * Number(sameModel);
        return sum + (similarity * (1 + view.seconds / 60)) / (1 + index / 2);
      }, 0);
      return { card, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
  const viewPicks = mix(
    scored.map(({ card }) => card),
    scored.map(({ card }) => card.id),
  );
  const areaPicks = matchesArea
    ? mixMobileSaleFeed(unseen.filter(matchesArea), [], CONTEXT_CARD_LIMIT)
    : [];
  return mergeHomepagePicks(searchPicks, viewPicks, areaPicks).slice(0, CONTEXT_CARD_LIMIT);
}

export function mergeHomepagePicks(...groups: (readonly ListingCardSummary[])[]) {
  const cards = new Map<string, ListingCardSummary>();
  for (const card of groups.flat()) {
    if (!cards.has(card.id)) cards.set(card.id, card);
    if (cards.size === LISTING_PREVIEW_LIMIT) break;
  }
  return [...cards.values()];
}

export function contextualHomepageForYou(
  fallback: readonly ListingCardSummary[],
  candidates: readonly ListingCardSummary[],
  context: Context,
  activity?: ReturnType<typeof readHomepageActivity>,
): readonly ListingCardSummary[] {
  const picks = homepageContextPicks(candidates, context, activity);
  return picks.length ? mergeHomepagePicks(picks, fallback) : fallback;
}
