import {
  classifiedCategories,
  classifiedCoordinatesForCity,
  classifiedDistanceMiles,
} from "../config/classifieds.ts";
import type { ClassifiedBrowseInput } from "./classified-browse-contract.ts";
import type { ListingCardSummary } from "./listing-card-summary";
import { mobileListingAllowed } from "./mobile-contract.ts";

export const BEST_MATCH_MODEL = "best-match-v1";
const excludedCategories = new Set(["firearms", "pets", "jobs", "services"]);
export const bestMatchCategories = classifiedCategories
  .filter((category) => !excludedCategories.has(category.slug))
  .map((category) => category.slug);
const eligibleCategories = new Set<string>(bestMatchCategories);
const excludedIntent =
  /\b(?:guns?|firearms?|ammunition|ammo|rifles?|pistols?|revolvers?|shotguns?|glock|ar[ -]?15|ak[ -]?47|silencers?|suppressors?|explosives?)\b/i;

type SearchScope = Pick<
  ClassifiedBrowseInput,
  "category" | "group" | "q" | "sellerSlug" | "dealerSlug" | "includeAllMocks"
>;
export function supportsBestMatch(input: SearchScope) {
  return (
    !input.sellerSlug &&
    !input.dealerSlug &&
    !input.includeAllMocks &&
    !excludedIntent.test(input.q ?? "") &&
    (!input.q?.trim() || /[\p{L}\p{N}]/u.test(input.q)) &&
    (input.category ? eligibleCategories.has(input.category) : true) &&
    (!input.group || ["motors", "recreational", "classifieds"].includes(input.group))
  );
}

type Candidate = Pick<
  ListingCardSummary,
  | "id"
  | "title"
  | "categorySlug"
  | "createdAt"
  | "priceCents"
  | "priceOnRequest"
  | "isFeatured"
  | "isMock"
  | "city"
  | "state"
  | "postalCode"
  | "vehicle"
  | "home"
  | "itemDetails"
  | "externalMerchandise"
  | "imageUrl"
> & {
  externalHome?: Pick<NonNullable<ListingCardSummary["externalHome"]>, "address"> | null;
};

const conceptGroups = [
  ["desk", "desks", "writing table"],
  ["dresser", "dressers", "chest of drawers"],
  ["couch", "couches", "sofa", "sofas", "loveseat", "love seat"],
  ["fridge", "fridges", "refrigerator", "refrigerators"],
  ["tv", "television"],
  ["chair", "chairs", "armchair", "armchairs"],
  ["bicycle", "bicycles", "bike", "bikes"],
  ["sofabed", "sleeper sofa", "pullout couch"],
  ["condo", "condos", "condominium"],
  ["bedroom", "bedrooms", "bed", "beds", "br", "bdrm"],
  ["bathroom", "bathrooms", "bath", "baths", "ba"],
  ["awd", "all wheel drive"],
  ["4wd", "4x4", "four wheel drive"],
  ["pickup", "pickup truck", "pick up truck"],
  ["f150", "f 150"],
  ["crv", "cr v"],
  ["rav4", "rav 4"],
  ["ev", "electric vehicle"],
] as const;

type Concept = (typeof conceptGroups)[number];
const concepts = new Map<string, Concept>(
  conceptGroups.flatMap((group) => group.map((word) => [word, group] as const)),
);
const stopWords = new Set(["a", "an", "the", "for", "in", "of", "to", "with", "and"]);
const accessories =
  /\b(?:cases?|covers?|chargers?|cables?|mounts?|adapters?|manuals?|mats?|parts|shells?|lamps?|bulbs?|straps?|stands?|headboards?|racks?|pillows?|cushions?|printers?|tables?)\b/g;

function normalize(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\b(\d+)(br|ba|bdrm)\b/g, "$1 $2")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function contains(text: string, phrase: string) {
  return phrase !== "" && ` ${text} `.includes(` ${phrase} `);
}

export function bestMatchIntent(query = "") {
  const phrase = normalize(query);
  const words = phrase.split(" ").filter(Boolean);
  const terms: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const compound = [4, 3, 2]
      .map((length) => words.slice(i, i + length).join(" "))
      .find((word) => word.includes(" ") && concepts.has(word));
    const rooms =
      /^(?:[1-9]|1[0-9])$/.test(words[i] ?? "") &&
      ["bedroom", "bathroom"].includes(concepts.get(words[i + 1] ?? "")?.[0] ?? "");
    const word = compound ?? (rooms ? `${words[i]} ${words[i + 1]}` : words[i]!);
    if (!stopWords.has(word)) terms.push(word);
    if (compound) i += compound.split(" ").length - 1;
    else if (rooms) i++;
  }
  const distinct = [...new Set(terms.length ? terms : words)];
  return {
    phrase,
    terms: distinct,
    // Limit expansion before constructing the database filter.
    alternatives: distinct.map((term) => {
      const room = /^(\d+) (\w+)$/.exec(term);
      const group = room ? concepts.get(room[2]!) : concepts.get(term);
      return [
        ...new Set([term, ...(group ?? []).map((word) => (room ? `${room[1]} ${word}` : word))]),
      ];
    }),
  };
}

type Intent = ReturnType<typeof bestMatchIntent>;

export function bestMatchCandidateAllowed(card: Candidate, description?: string) {
  return (
    Boolean(card.categorySlug && eligibleCategories.has(card.categorySlug)) &&
    mobileListingAllowed({ ...card, description }) &&
    !excludedIntent.test(card.title)
  );
}

function structuredText(card: Pick<Candidate, "vehicle" | "home" | "city" | "itemDetails">) {
  if (card.vehicle) {
    const { make, model, year, trim, bodyStyle, drivetrain, fuelType, vin } = card.vehicle;
    return normalize([make, model, year, trim, bodyStyle, drivetrain, fuelType, vin].join(" "));
  }
  if (card.home) {
    const { bedrooms, bathrooms, propertyType } = card.home;
    return normalize(
      `${card.city} ${propertyType ?? ""} ${bedrooms == null ? "" : `${bedrooms} bedroom`} ${bathrooms == null ? "" : `${bathrooms} bathroom`}`,
    );
  }
  return normalize(
    Object.values(card.itemDetails ?? {})
      .join(" ")
      .slice(0, 800),
  );
}

function newest<T extends Candidate>(a: T, b: T) {
  return (
    Number(b.isFeatured) - Number(a.isFeatured) ||
    (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) ||
    a.id.localeCompare(b.id)
  );
}

export const BEST_MATCH_JUDGMENT_FEATURES = [
  "phrase",
  "titleCoverage",
  "titleConcept",
  "factCoverage",
  "factConcept",
  "distance",
  "freshness",
  "listedPrice",
  "accessoryMatch",
  "baselinePosition",
] as const;
export const BEST_MATCH_JUDGMENT_WINDOW = 10;
export const BEST_MATCH_RATING_DOMAINS = ["vehicles", "homes", "items"] as const;
export type BestMatchRatingDomain = (typeof BEST_MATCH_RATING_DOMAINS)[number];
export type BestMatchJudgmentCard = Pick<
  Candidate,
  "title" | "categorySlug" | "city" | "state" | "createdAt" | "priceCents" | "vehicle" | "home"
>;

export function bestMatchRatingDomain(category: string | null): BestMatchRatingDomain | null {
  if (!category || !eligibleCategories.has(category)) return null;
  if (category === "other-real-estate") return "homes";
  if (category === "auto-parts") return "items";
  return classifiedCategories.some((row) => row.slug === category && row.group === "motors")
    ? "vehicles"
    : "items";
}

/** Only fields available in both public search snapshots and the live catalog.
 * Seller IDs, raw descriptions, contact details and viewer data are excluded. */
export function bestMatchJudgmentFeatures(
  card: BestMatchJudgmentCard,
  input: ClassifiedBrowseInput,
  position: number,
  asOf: number,
): number[] {
  const intent = bestMatchIntent(input.q);
  const title = normalize(card.title);
  const facts = structuredText({
    ...card,
    // The public feature contract excludes VIN and arbitrary item detail text.
    vehicle: card.vehicle && { ...card.vehicle, vin: null },
  });
  const evidenceFields = input.searchDescriptions === false ? "" : facts;
  const signals = evidence(title, evidenceFields, "", intent);
  const terms = Math.max(1, intent.terms.length);
  const hasQuery = intent.terms.length > 0;
  const center =
    input.latitude != null && input.longitude != null
      ? [input.latitude, input.longitude]
      : classifiedCoordinatesForCity(input.city, input.state);
  const point = center ? classifiedCoordinatesForCity(card.city, card.state) : undefined;
  const distance =
    center && point ? classifiedDistanceMiles(center[0]!, center[1]!, point[0], point[1]) : null;
  const age = Math.max(
    0,
    (Math.floor(asOf / dayMs) * dayMs - (Date.parse(card.createdAt) || 0)) / dayMs,
  );
  const accessoryMatch =
    hasQuery &&
    !card.vehicle &&
    !card.home &&
    ![...intent.phrase.matchAll(accessories)].length &&
    signals.titleMatch &&
    [...title.split(/ with | includes? | featuring /, 1)[0]!.matchAll(accessories)].some(
      ([word]) => !contains(intent.phrase, word),
    );
  return [
    Number(signals.phraseMatch),
    signals.titleHits / terms,
    Number(hasQuery && signals.titleMatch),
    signals.structuredHits / terms,
    Number(hasQuery && signals.structuredMatch),
    distance == null ? 0 : 1 / (1 + distance / 20),
    Math.exp(-age / 21),
    Number(card.priceCents > 0),
    Number(accessoryMatch),
    Math.max(0, 1 - position / (BEST_MATCH_JUDGMENT_WINDOW - 1)),
  ];
}

type RankContext = {
  description?: (id: string) => string | undefined;
  hasPhoto?: (id: string) => boolean | undefined;
  now?: number;
  order?: "best_match" | "rules";
};
function listingIdentity(card: Candidate) {
  const vin = card.vehicle?.vin?.trim().toUpperCase();
  if (vin && /^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return `vin:${vin}`;
  const address = card.externalHome?.address
    ?.trim()
    .toLowerCase()
    .replace(/[.,]/g, "")
    .replace(/\s+/g, " ");
  // Redacted addresses can describe several homes in the same city.
  return address && /^\d+\s/.test(address) && card.city && card.state && card.home?.mode
    ? `home:${address}:${card.city.toLowerCase()}:${card.state}:${card.home.mode}`
    : `id:${card.id}`;
}

function evidence(title: string, structured: string, description: string, intent: Intent) {
  const count = (text: string, terms: readonly string[]) =>
    terms.reduce((hits, term) => hits + Number(contains(text, term)), 0);
  const titleHits = count(title, intent.terms);
  const structuredHits = count(structured, intent.terms);
  const descriptionHits = count(description, intent.terms);
  const matched = (fields: string[]) =>
    intent.alternatives.every((terms) =>
      terms.some((term) => fields.some((field) => contains(field, term))),
    );
  return {
    titleHits,
    structuredHits,
    descriptionHits,
    phraseMatch: contains(title, intent.phrase),
    titleMatch: matched([title]),
    structuredMatch: matched([structured]),
    primaryMatch: matched([title, structured]),
    match: matched([title, structured, description]),
  };
}

const dayMs = 86_400_000;
export function rankBestMatch<T extends Candidate>(
  cards: readonly T[],
  input: ClassifiedBrowseInput,
  context: RankContext = {},
): T[] {
  const intent = bestMatchIntent(input.q);
  const hasQuery = intent.terms.length > 0;
  const center =
    input.latitude != null && input.longitude != null
      ? [input.latitude, input.longitude]
      : classifiedCoordinatesForCity(input.city, input.state);
  const now = Math.floor((context.now ?? Date.now()) / dayMs) * dayMs;
  const queryAsksForAccessory = [...intent.phrase.matchAll(accessories)].length > 0;
  const scored = cards.flatMap((card) => {
    const rawDescription = context.description?.(card.id);
    if (!bestMatchCandidateAllowed(card, rawDescription)) return [];
    const title = normalize(card.title);
    const description =
      input.searchDescriptions !== false ? normalize(rawDescription?.slice(0, 4_000) ?? "") : "";
    // Title-only remains title-only even if an adapter returned a structured match.
    const facts = input.searchDescriptions !== false ? structuredText(card) : "";
    const signals = evidence(title, facts, description, intent);
    if (hasQuery && !signals.match) return [];
    const point = center ? classifiedCoordinatesForCity(card.city, card.state) : undefined;
    const distance =
      center && point ? classifiedDistanceMiles(center[0]!, center[1]!, point[0], point[1]) : null;
    const nearby = distance == null ? 0 : 1 / (1 + distance / 20);
    const age = Math.max(0, (now - (Date.parse(card.createdAt) || 0)) / dayMs);
    const freshness = Math.exp(-age / 21);
    const complete =
      Number(card.priceCents > 0 && !card.priceOnRequest) +
      Number(context.hasPhoto?.(card.id) ?? Boolean(card.imageUrl)) +
      Number(Boolean(card.vehicle?.mileage != null || card.home?.bedrooms != null));
    const accessory =
      hasQuery &&
      !queryAsksForAccessory &&
      !card.vehicle &&
      !card.home &&
      [...title.matchAll(accessories)].length > 0 &&
      signals.titleMatch &&
      [...title.split(/ with | includes? | featuring /, 1)[0]!.matchAll(accessories)].some(
        (word) => !contains(intent.phrase, word[0]),
      );
    const count = Math.max(1, intent.terms.length);
    // Direct item matches lead, then related wording, structured evidence and
    // description mentions. Location and freshness resolve similarly relevant items.
    const rank =
      (hasQuery
        ? 35 * Number(signals.titleMatch) +
          14 * Number(signals.primaryMatch) +
          12 * Number(signals.phraseMatch) +
          (card.home ? 50 : card.vehicle ? 26 : 0) * Number(signals.structuredMatch) +
          (8 * signals.titleHits + 9 * signals.structuredHits + 2 * signals.descriptionHits) /
            count -
          48 * Number(accessory)
        : 0) +
      12 * nearby +
      5 * freshness +
      3 * complete;
    const rules =
      (hasQuery
        ? 16 * Number(signals.phraseMatch) +
          (14 * signals.titleHits + 7 * signals.structuredHits + 3 * signals.descriptionHits) /
            count
        : 0) +
      4 * nearby +
      3 * freshness +
      complete;
    return [{ card, rank, rules }];
  });
  scored.sort((a, b) => {
    const key = context.order === "rules" ? "rules" : "rank";
    return b[key] - a[key] || newest(a.card, b.card);
  });
  const ids = new Set<string>();
  const identities = new Set<string>();
  return scored.flatMap(({ card }) => {
    const identity = listingIdentity(card);
    if (ids.has(card.id) || identities.has(identity)) return [];
    ids.add(card.id);
    identities.add(identity);
    return [card];
  });
}
