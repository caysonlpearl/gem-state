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

const CONTEXT_LIFETIME = 30 * 60_000;
let recentSearch: (SearchContext & { at: number }) | undefined;
let recentViews: ViewedListing[] = [];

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
  recentSearch = { term: context.term.slice(0, 160), category: context.category, at: Date.now() };
}

export function rememberHomepageListing(listing: ListingCardSummary, seconds = 0) {
  if (typeof window === "undefined" || !listing.categorySlug || !mobileSaleItem(listing)) return;
  const previous = recentViews.find((view) => view.id === listing.id);
  if (seconds && (!previous || Date.now() - previous.at >= CONTEXT_LIFETIME)) return;
  recentViews = [
    {
      id: listing.id,
      category: listing.categorySlug,
      type: listingType(listing),
      make: listing.vehicle?.make?.toLowerCase() ?? "",
      model: listing.vehicle?.model?.toLowerCase() ?? "",
      seconds: Math.min(120, Math.max(seconds, previous?.seconds ?? 0)),
      at: Date.now(),
    },
    ...recentViews.filter((view) => view.id !== listing.id),
  ].slice(0, 8);
}

export function clearHomepageActivity() {
  recentSearch = undefined;
  recentViews = [];
}

export function readHomepageActivity(now = Date.now()) {
  return {
    search: recentSearch && now - recentSearch.at < CONTEXT_LIFETIME ? recentSearch : undefined,
    views: recentViews.filter(({ at }) => now - at < CONTEXT_LIFETIME),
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

/** Rank public cards in the browser. The open tab's context is never sent or persisted here. */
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
