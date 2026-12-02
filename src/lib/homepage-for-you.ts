import type { ListingCardSummary } from "./listing-card-summary";
import { LISTING_PREVIEW_LIMIT } from "./listing-preview.ts";
import { mixMobileSaleFeed } from "./mobile-sale-feed.ts";

const CONTEXT_CARD_LIMIT = Math.floor((LISTING_PREVIEW_LIMIT * 2) / 3);

/** Current page controls may guide public picks without recording shopping history. */
export function contextualHomepageForYou(
  fallback: readonly ListingCardSummary[],
  candidates: readonly ListingCardSummary[],
  {
    term,
    category,
    matchesArea,
  }: {
    term: string;
    category: string;
    matchesArea?: (card: ListingCardSummary) => boolean;
  },
): readonly ListingCardSummary[] {
  const words = term.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const hasShoppingIntent = Boolean(category || words.join("").length >= 2);
  if (!hasShoppingIntent && !matchesArea) return fallback;

  const matching = candidates.filter((card) => {
    if (category && card.categorySlug !== category) return false;
    if (!hasShoppingIntent || !words.length) return true;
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
  const nearby = matchesArea
    ? mixMobileSaleFeed(matching.filter(matchesArea), [], CONTEXT_CARD_LIMIT)
    : [];
  const nearbyIds = new Set(nearby.map(({ id }) => id));
  const statewide = hasShoppingIntent
    ? mixMobileSaleFeed(
        matching.filter((card) => card.state === "ID" && !nearbyIds.has(card.id)),
        [],
        CONTEXT_CARD_LIMIT - nearby.length,
      )
    : [];
  const contextual = [...nearby, ...statewide];
  if (!contextual.length) return fallback;
  const contextualIds = new Set(contextual.map(({ id }) => id));
  return [...contextual, ...fallback.filter(({ id }) => !contextualIds.has(id))].slice(
    0,
    LISTING_PREVIEW_LIMIT,
  );
}
