import type { ClassifiedCard } from "./classifieds.functions";
import type { LiveListingRow } from "./landing-pages.server";

import { listingPath } from "./listing-url.ts";
import { isSeoTestListing } from "./seo-policy.ts";

export const COMPARISON_RETAIL_SCOPES = [
  "Gear/Apparel",
  "Gear/Drinkware",
  "Gear/Hats",
  "Gear/Shirts",
];
export const LOCAL_COMPARISON_CATEGORIES = [
  "apparel-accessories",
  "general",
  "home-garden",
  "outdoor-sporting",
  "collectibles",
];
export const LOCAL_COMPARISON_TITLE_PATTERN =
  "shirt|tee|hoodie|sweatshirt|sweater|cardigan|hat|cap|beanie|water bottle|tumbler|mug|thermos";

const comparisonKinds = {
  hoodies: /\b(?:hoodies?|hooded sweatshirts?)\b/i,
  "T-shirts": /\b(?:t[\s-]?shirts?|tees?)\b/i,
  shirts: /\b(?:shirts?|polos?)\b/i,
  sweaters: /\b(?:sweaters?|cardigans?)\b/i,
  beanies: /\bbeanies?\b/i,
  hats: /\b(?:hats?|caps?)\b/i,
  "water bottles": /\b(?:water bottles?|nalgene)\b/i,
  tumblers: /\btumblers?\b/i,
  mugs: /\bmugs?\b/i,
} as const;

type ComparisonKind = keyof typeof comparisonKinds;
export type RetailComparison = {
  kind: ComparisonKind;
  alternatives: { id: string; title: string; path: string; city: string; priceCents: number }[];
};

function comparisonKind(title: string, kinds: ComparisonKind[]) {
  return kinds.find((kind) => comparisonKinds[kind].test(title));
}

export function retailComparisonKind(card: Pick<ClassifiedCard, "title" | "externalMerchandise">) {
  const offer = card.externalMerchandise;
  if (!offer || offer.department !== "Gear" || isSeoTestListing(card.title)) return undefined;
  switch (offer.category) {
    case "Apparel":
      return comparisonKind(card.title, [
        "hoodies",
        "T-shirts",
        "shirts",
        "sweaters",
        "beanies",
        "hats",
      ]);
    case "Shirts":
      return comparisonKind(card.title, ["hoodies", "T-shirts", "shirts"]);
    case "Hats":
      return comparisonKind(card.title, ["beanies", "hats"]);
    case "Drinkware":
      return comparisonKind(card.title, ["water bottles", "tumblers", "mugs"]);
    default:
      return undefined;
  }
}

function localComparisonKind(title: string, category: string) {
  switch (category) {
    case "apparel-accessories":
      return comparisonKind(title, [
        "hoodies",
        "T-shirts",
        "shirts",
        "sweaters",
        "beanies",
        "hats",
      ]);
    case "general": {
      if (/\bcardigans?\b/i.test(title)) return "sweaters";
      const clothing = comparisonKind(title, ["hoodies", "beanies"]);
      return clothing ?? comparisonKind(title, ["water bottles", "tumblers", "mugs"]);
    }
    case "home-garden":
    case "outdoor-sporting":
    case "collectibles":
      return comparisonKind(title, ["water bottles", "tumblers", "mugs"]);
    default:
      return undefined;
  }
}

const identityText = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function retailPriceComparisons(cards: ClassifiedCard[], localRows: LiveListingRow[]) {
  const byKind = new Map<ComparisonKind, RetailComparison["alternatives"]>();
  for (const row of localRows) {
    const place = Array.isArray(row.classified_listing_details)
      ? row.classified_listing_details[0]
      : row.classified_listing_details;
    const title = row.products?.name?.trim();
    if (
      !title ||
      place?.state !== "ID" ||
      !place.city?.trim() ||
      !Number.isFinite(row.price_cents) ||
      row.price_cents <= 0 ||
      isSeoTestListing(title)
    )
      continue;
    const kind = localComparisonKind(title, row.products?.categories?.slug ?? "");
    if (!kind) continue;
    const alternatives = byKind.get(kind) ?? [];
    // Multiple sizes or repeated ads from one seller must not crowd the comparison.
    if (
      alternatives.some(
        (item) =>
          identityText(item.title) === identityText(title) &&
          item.city === place.city &&
          item.priceCents === row.price_cents,
      )
    )
      continue;
    alternatives.push({
      id: row.id,
      title,
      path: listingPath({ id: row.id, title, city: place.city }),
      city: place.city,
      priceCents: row.price_cents,
    });
    byKind.set(kind, alternatives);
  }

  const seenProducts = new Set<string>();
  const result = new Map<string, { card: ClassifiedCard; comparison: RetailComparison }>();
  // A stable representative for size variants with the same named product.
  for (const card of [...cards].sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))) {
    const kind = retailComparisonKind(card);
    if (!kind || !card.imageUrl || card.priceCents <= 0) continue;
    const local = byKind.get(kind) ?? [];
    // A placeholder price can be thousands of dollars even when the public
    // description asks for a few dollars. Do not promote it as a comparison.
    const comparable = local.filter((item) => item.priceCents <= card.priceCents * 10);
    if (comparable.length < 2) continue;
    const product = `${kind}:${identityText(card.externalMerchandise?.brand ?? "")}:${identityText(card.title)}`;
    if (seenProducts.has(product)) continue;
    seenProducts.add(product);
    const alternatives = comparable
      .sort(
        (a, b) =>
          Math.abs(a.priceCents - card.priceCents) - Math.abs(b.priceCents - card.priceCents) ||
          a.priceCents - b.priceCents ||
          a.id.localeCompare(b.id),
      )
      .slice(0, 4);
    result.set(card.id, { card, comparison: { kind, alternatives } });
  }
  return result;
}
