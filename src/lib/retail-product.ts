import type { ClassifiedCard } from "./classifieds.functions";
import type { LiveListingRow } from "./landing-pages.server";
import { listingPath } from "./listing-url";
import {
  retailComparisonKind,
  retailPriceComparisons,
  type RetailComparison,
} from "./retail-comparison";
import { isSeoTestListing } from "./seo-policy";

export const RETAIL_PRODUCT_SCOPES = [
  "Gear/Apparel",
  "Gear/Drinkware",
  "Gear/Hats",
  "Gear/Patches And Stickers",
  "Gear/Shirts",
];

export type RetailProduct = {
  offers: {
    id: string;
    sku: string;
    variants: string;
    priceCents: number;
    buyUrl: string;
  }[];
  alternatives: { path: string; title: string; priceCents: number }[];
  advice: string;
};

type RetailProductOffer = NonNullable<ClassifiedCard["externalMerchandise"]> & {
  productKey: string;
};

export function isOrdinaryRetailProduct<
  T extends Pick<ClassifiedCard, "externalMerchandise" | "title">,
>(card: T): card is T & { externalMerchandise: RetailProductOffer } {
  const offer = card.externalMerchandise;
  return Boolean(
    offer?.productKey &&
    // The current feed does not identify what comes in this bundle.
    offer.productKey !== "/gear/p/guns-com-gear-package" &&
    RETAIL_PRODUCT_SCOPES.includes(`${offer.department}/${offer.category}`) &&
    !isSeoTestListing(card.title),
  );
}

function productKind(card: ClassifiedCard) {
  if (/\bsocks?\b/i.test(card.title)) return "socks";
  if (/\b(?:can cooler|coolie)\b/i.test(card.title)) return "can cooler";
  return retailComparisonKind(card) ?? card.externalMerchandise?.category ?? "";
}

const buyingAdvice: Record<string, string> = {
  hoodies:
    "Compare the garment measurements with a hoodie you own, especially if you plan to layer it.",
  "T-shirts":
    "Compare chest and body length with a T-shirt you already wear. Long-sleeve and fitted cuts can measure differently in the same labeled size.",
  shirts:
    "Check chest width and garment length. For button-front shirts, compare the fit while buttoned.",
  sweaters:
    "Check garment measurements over the layers you plan to wear and review the care instructions before ordering.",
  socks:
    "Check the shoe size range, sock height and whether the listed price is for one pair or a pack.",
  beanies: "Check whether the fit is cuffed or slouchy and whether the lining adds warmth or bulk.",
  hats: "Check whether the closure is adjustable and compare the crown height with a hat you wear comfortably.",
  "water bottles":
    "Check the capacity and lid style. Compare the bottle's diameter with your bag pocket or cup holder.",
  "can cooler":
    "Check the can diameter and height. Slim and standard cans often need different sleeves.",
  Drinkware:
    "Check the dimensions, capacity and care instructions before choosing a drinkware item.",
  "Patches And Stickers":
    "Check the dimensions and backing. Sew-on patches, hook-and-loop patches and adhesive decals attach differently.",
  Apparel:
    "Check the exact contents and available sizes on the retailer's page before ordering an apparel bundle.",
};

export function retailProductCatalog(cards: ClassifiedCard[], localRows: LiveListingRow[]) {
  const ordinary = cards.filter(isOrdinaryRetailProduct);
  const groups = new Map<string, typeof ordinary>();
  // The supplier uses the same product path with distinct SKU query parameters.
  // Group by path so a spelling change in a variant's title cannot split a product.
  for (const card of ordinary.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))) {
    const key = card.externalMerchandise.productKey;
    const group = groups.get(key) ?? [];
    group.push(card);
    groups.set(key, group);
  }
  const primaryCards = [...groups.values()].map(([card]) => card);
  const comparisons = retailPriceComparisons(primaryCards, localRows);
  const variantPaths = new Map<string, string>();
  const products = new Map<
    string,
    { card: ClassifiedCard; product: RetailProduct; comparison?: RetailComparison }
  >();
  for (const group of groups.values()) {
    const [card, ...variants] = group;
    for (const variant of variants) variantPaths.set(variant.id, listingPath(card));
    const kind = productKind(card);
    const alternatives = primaryCards
      .filter((item) => item.id !== card.id && productKind(item) === kind)
      .sort(
        (a, b) =>
          Math.abs(a.priceCents - card.priceCents) - Math.abs(b.priceCents - card.priceCents),
      )
      .slice(0, 4)
      .map((item) => ({ path: listingPath(item), title: item.title, priceCents: item.priceCents }));
    const offers = group.map((item) => ({
      id: item.id,
      sku: item.externalMerchandise.sku,
      variants: item.externalMerchandise.variants,
      priceCents: item.priceCents,
      buyUrl: item.externalMerchandise.buyUrl,
    }));
    products.set(card.id, {
      card,
      product: { offers, alternatives, advice: buyingAdvice[kind] ?? "" },
      comparison: comparisons.get(card.id)?.comparison,
    });
  }
  return { products, variantPaths };
}
