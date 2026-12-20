import { shoppingEvent, type ShoppingEvent } from "./shopping-contract.ts";
import {
  mobileCategories,
  mobileCategoryAllowed,
  mobileListingAllowed,
} from "./mobile-contract.ts";
import { isMotorsCategory } from "./classifieds-display.ts";
/** Vehicle taxonomy, excluding parts/accessories; never infer a vehicle from its title. */
export const mobileRecommendationVehicle = (card: { categorySlug?: unknown }) =>
  typeof card.categorySlug === "string" &&
  card.categorySlug !== "auto-parts" &&
  isMotorsCategory(card.categorySlug);

const homeRecommendationCategory = (slug: unknown) => slug !== "jobs" && slug !== "services";

export const homeRecommendationScope = {
  categories: mobileCategories.map(({ slug }) => slug).filter(homeRecommendationCategory),
  eligible: (card: Parameters<typeof mobileListingAllowed>[0]) =>
    mobileListingAllowed(card) && homeRecommendationCategory(card.categorySlug),
};

const contextKeys = new Set([
  "position",
  "placement",
  "model",
  "source",
  "method",
  "seconds",
  "photo",
  "visible",
  "rank_visual",
  "rank_budget",
  "rank_location",
  "rank_freshness",
  "rank_engagement",
  "rank_intent",
  "rank_batch",
  "rank_retrieval",
]);
/** Native activity has a smaller contract than the website; no fingerprint,
 * hardware, IP, advertising identifiers, messages, or arbitrary metadata. */
export function mobileShoppingEvent(input: unknown): ShoppingEvent | null {
  const event = shoppingEvent(input);
  if (!event || (event.search?.category && !mobileCategoryAllowed(event.search.category)))
    return null;
  return {
    ...event,
    context: Object.fromEntries([
      ...Object.entries(event.context ?? {}).filter(([key]) => contextKeys.has(key)),
      ["platform", "native"],
    ]),
  };
}
export function mobileGuestSubject(value: string | null): string | null {
  return value &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? `g:${value}`
    : null;
}
