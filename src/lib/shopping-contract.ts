import { savedSearchBrowseInput } from "./saved-search-contract.ts";
import { mobileListingAllowed } from "./mobile-contract.ts";
import { matchesLandingCard } from "./landing-card-pool.ts";
import type { ListingCardSummary } from "./listing-card-summary";
/** Public listing facts and private shopping intent only; never payment or message bodies. */
export const SHOPPING_POLICY_VERSION = "2026-11-12";
export const SHOPPING_PRIVACY_STORAGE_KEY = "bb.shopping.privacy.v1";
export const SHOPPING_RANKING_SCHEMA = "engagement-v1";
export const shoppingRankingVersion = (version: string) =>
  `${version}:category-seeds-v2:search-intents-v1:balanced-feed-v1:${SHOPPING_RANKING_SCHEMA}`;
export const SHOPPING_MODEL = "siglip2-base-patch16-224-v1";
export const SHOPPING_WEIGHTS = {
  purchase: 20,
  inquiry: 12,
  save: 10,
  repeat: 3,
  search: 2,
  view: 1,
};
export const SHOPPING_KINDS = [
  "impression",
  "view",
  "active",
  "photo",
  "search",
  "save",
  "unsave",
  "follow",
  "unfollow",
  "contact_open",
  "contact",
  "inquiry",
  "cart",
  "offer",
  "purchase",
  "dismiss",
  "recommendation_click",
  "notification_click",
] as const;
export type ShoppingKind = (typeof SHOPPING_KINDS)[number];
export type ShoppingEvent = {
  id: string;
  kind: ShoppingKind;
  listingId?: string;
  session: string;
  search?: Record<string, string | number>;
  context?: Record<string, string | number | boolean>;
  at?: string;
};
export type ShoppingCard = {
  id: string;
  title: string;
  categorySlug: string;
  priceCents: number;
  imageUrl?: string | null;
  city?: string | null;
  state?: string | null;
  createdAt: string;
  [key: string]: unknown;
};
export type Interest = {
  listingId: string;
  score: number;
  favorite: boolean;
  lastAt: number;
  sessions: Set<string>;
  recentSessions: Set<string>;
  contactAt: number;
  purchased: boolean;
  dismissed: boolean;
};
export type ShoppingPrivacy = { personalization: boolean; advertising: boolean; version: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const validShoppingId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-z0-9][a-z0-9._:-]{0,199}$/i.test(id);
const searchKeys = new Set([
  "q",
  "category",
  "group",
  "city",
  "state",
  "region",
  "postalCode",
  "radiusMiles",
  "priceMin",
  "priceMax",
  "make",
  "model",
  "yearMin",
  "yearMax",
  "bodyStyle",
  "fuelType",
  "mileageMax",
  "transmission",
  "drivetrain",
  "exteriorColor",
  "titleStatus",
  "homeTab",
  "bedrooms",
  "bathrooms",
  "propertyType",
  "homeSquareFeet",
  "leaseLength",
  "homePetsPolicy",
  "petsCats",
  "petsDogs",
  "condition",
  "sort",
  "itemDetailKey",
  "itemDetailValue",
  "fulfillment",
  "postedWithin",
  "petSpecies",
  "petBreed",
  "petAge",
  "petSex",
  "serviceSubcategory",
  "employmentType",
  "jobEmployer",
  "jobSalaryMin",
]);
const contextKeys = new Set([
  "os",
  "device",
  "memory",
  "cores",
  "rtt",
  "downlink",
  "country",
  "region",
  "rank_visual",
  "rank_budget",
  "rank_location",
  "rank_freshness",
  "rank_engagement",
  "rank_intent",
  "rank_batch",
  "rank_retrieval",
  "placement",
  "position",
  "model",
  "source",
  "method",
  "seconds",
  "photo",
  "visible",
  "language",
  "timezone",
  "viewport",
  "platform",
  "connection",
  "referrer",
  "campaign",
  "fingerprint",
  "city",
  "state",
]);
export function safeShoppingText(value: unknown, max = 160): string {
  if (typeof value !== "string") return "";
  // Free text may accidentally contain contact data, tokens or credentials.
  if (/@|https?:|bearer\s|password|secret|token=|\b\d[\d ()+.-]{8,}\d\b/i.test(value)) return "";
  return (
    value
      // eslint-disable-next-line no-control-regex -- strip nonprinting search input
      .replace(/[\u0000-\u001f<>]/g, " ")
      .trim()
      .slice(0, max)
  );
}
export function shoppingFields(
  input: unknown,
  context = false,
): Record<string, string | number | boolean> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const output: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!(context ? contextKeys : searchKeys).has(key)) continue;
    if (context && key === "rank_retrieval") {
      if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 15)
        output[key] = value;
      continue;
    }
    if (context && key === "rank_batch") {
      if (typeof value === "string" && uuid.test(value)) output[key] = value;
      continue;
    }
    if (typeof value === "number" && Number.isFinite(value))
      output[key] = Math.max(-1e10, Math.min(1e10, value));
    else if (typeof value === "boolean" && context) output[key] = value;
    else {
      const text = safeShoppingText(value);
      if (text) output[key] = text;
    }
  }
  return output;
}
export function shoppingEvent(input: unknown, trusted = false): ShoppingEvent | null {
  if (!input || typeof input !== "object") return null;
  const e = input as ShoppingEvent;
  if (!uuid.test(e.id) || !uuid.test(e.session) || !SHOPPING_KINDS.includes(e.kind)) return null;
  if (!trusted && ["purchase", "inquiry", "offer"].includes(e.kind)) return null;
  if (e.kind !== "search" && !validShoppingId(e.listingId)) return null;
  return {
    id: e.id,
    kind: e.kind,
    session: e.session,
    at: new Date(
      Math.min(
        Date.now(),
        Number.isFinite(Date.parse(e.at ?? "")) ? Date.parse(e.at!) : Date.now(),
      ),
    ).toISOString(),
    ...(e.listingId ? { listingId: e.listingId } : {}),
    search: shoppingFields(e.search) as ShoppingEvent["search"],
    context: shoppingFields(e.context, true),
  };
}
export function interests(events: ShoppingEvent[], now = Date.now()): Map<string, Interest> {
  const result = new Map<string, Interest>();
  const seen = new Set<string>();
  for (const e of [...events].sort((a, b) => Date.parse(a.at ?? "") - Date.parse(b.at ?? ""))) {
    if (!e.listingId || seen.has(e.id)) continue;
    seen.add(e.id);
    const at = Date.parse(e.at ?? "");
    if (!Number.isFinite(at) || at > now + 60_000) continue;
    const row = result.get(e.listingId) ?? {
      listingId: e.listingId,
      score: 0,
      favorite: false,
      lastAt: 0,
      sessions: new Set<string>(),
      recentSessions: new Set<string>(),
      contactAt: 0,
      purchased: false,
      dismissed: false,
    };
    const age = now - at,
      decay = 2 ** (-age / (14 * 86400000));
    if (e.kind === "save") {
      row.favorite = true;
      row.dismissed = false;
      row.lastAt = at;
    }
    if (e.kind === "unsave") row.favorite = false;
    if (e.kind === "dismiss") row.dismissed = true;
    if (["contact", "inquiry"].includes(e.kind)) row.contactAt = Math.max(at, row.contactAt);
    if (e.kind === "purchase") row.purchased = true;
    if (
      age <= 30 * 86400000 &&
      ["view", "save", "inquiry", "purchase", "recommendation_click"].includes(e.kind)
    ) {
      if (e.kind !== "view" || !row.sessions.has(e.session)) {
        row.score +=
          (e.kind === "purchase"
            ? SHOPPING_WEIGHTS.purchase
            : e.kind === "inquiry"
              ? SHOPPING_WEIGHTS.inquiry
              : e.kind === "save"
                ? 0
                : e.kind === "view" && row.sessions.size
                  ? SHOPPING_WEIGHTS.repeat
                  : SHOPPING_WEIGHTS.view) * decay;
      }
      if (e.kind === "view") {
        row.sessions.add(e.session);
        if (age <= 7 * 86400000) row.recentSessions.add(e.session);
      }
      row.lastAt = Math.max(at, row.lastAt);
    }
    result.set(e.listingId, row);
  }
  for (const row of result.values()) {
    row.score += row.favorite ? SHOPPING_WEIGHTS.save : 0;
    row.recentSessions = new Set(
      events
        .filter(
          (e) =>
            e.listingId === row.listingId &&
            e.kind === "view" &&
            Date.parse(e.at ?? "") >= row.lastAt - 7 * 86400000 &&
            Date.parse(e.at ?? "") <= row.lastAt,
        )
        .map((e) => e.session),
    );
  }
  return result;
}
/** Existing foreground events only. A view must precede engagement in the same
 * session/listing. Per-session caps and distinct photos bound noisy/replayed input. */
export function shoppingEngagement(events: ShoppingEvent[], now = Date.now()): Map<string, number> {
  const sessions = new Map<
    string,
    { listing: string; seconds: number; photos: Set<number>; lastAt: number }
  >();
  const seen = new Set<string>();
  for (const event of [...events].sort((a, b) => Date.parse(a.at ?? "") - Date.parse(b.at ?? ""))) {
    const at = Date.parse(event.at ?? "");
    if (
      !event.listingId ||
      !event.session ||
      seen.has(event.id) ||
      !Number.isFinite(at) ||
      at > now ||
      now - at > 30 * 86400000
    )
      continue;
    seen.add(event.id);
    const key = JSON.stringify([event.listingId, event.session]);
    if (event.kind === "view" && !sessions.has(key)) {
      sessions.set(key, { listing: event.listingId, seconds: 0, photos: new Set(), lastAt: at });
      continue;
    }
    const session = sessions.get(key);
    if (!session) continue;
    if (event.kind === "active") {
      const seconds = event.context?.seconds;
      if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) continue;
      session.seconds = Math.min(300, session.seconds + Math.min(300, seconds));
      session.lastAt = at;
    } else if (event.kind === "photo") {
      const photo = event.context?.photo;
      if (typeof photo !== "number" || !Number.isSafeInteger(photo) || photo <= 0 || photo > 100)
        continue;
      if (session.photos.size >= 8 || session.photos.has(photo)) continue;
      session.photos.add(photo);
      session.lastAt = at;
    }
  }
  const result = new Map<string, number>();
  for (const session of sessions.values()) {
    const value =
      ((session.seconds / 300 + session.photos.size / 8) / 2) *
      2 ** (-(now - session.lastAt) / (14 * 86400000));
    // Strongest bounded session, not a reward for manufacturing more sessions.
    result.set(session.listing, Math.max(result.get(session.listing) ?? 0, value));
  }
  return result;
}
export function reminderStep(interest: Interest, now = Date.now()): number | null {
  if (
    interest.dismissed ||
    interest.purchased ||
    (!interest.favorite && interest.recentSessions.size < 2) ||
    now - interest.contactAt < 7 * 86400000
  )
    return null;
  const age = now - interest.lastAt;
  return age >= 7 * 86400000 ? 7 : age >= 72 * 3600000 ? 3 : age >= 24 * 3600000 ? 1 : null;
}
/** A queued price change still needs current positive interest at handoff. */
export function shoppingPriceInterest(interest: Interest | undefined): boolean {
  return Boolean(
    interest &&
    !interest.dismissed &&
    !interest.purchased &&
    interest.lastAt > 0 &&
    Number.isFinite(interest.score) &&
    interest.score > 0,
  );
}
export function cosine(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] ** 2;
    bb += b[i] ** 2;
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}
export function matchesShoppingSearch(
  card: ShoppingCard,
  search: Record<string, unknown>,
): boolean {
  if (search.mobileCatalog === true && !mobileListingAllowed(card)) return false;
  const { input: filters, unsupported } = savedSearchBrowseInput(search);
  if (unsupported.length) return false;
  if (
    (filters.priceMin != null || filters.priceMax != null) &&
    typeof card.currency === "string" &&
    card.currency !== "USD"
  )
    return false;
  if (
    search.location &&
    !`${card.city ?? ""} ${card.state ?? ""} ${card.region ?? ""}`
      .toLowerCase()
      .includes(String(search.location).toLowerCase())
  )
    return false;
  if (
    filters.homeTab &&
    (card.home as Record<string, unknown> | undefined)?.mode !== filters.homeTab
  )
    return false;
  return matchesLandingCard(
    { ...card, city: card.city ?? "" } as unknown as ListingCardSummary,
    filters,
  );
}
/** Compose a feed, rather than treating the strongest matching category as the
 * entire feed. A first view is weak evidence; saves and repeated visits earn
 * more personalized slots. Signal weights and model scores stay unchanged. */
export function balancedShoppingFeed(
  ranked: ReturnType<typeof rankShopping>,
  activity: ShoppingEvent[],
  now = Date.now(),
  limit = 8,
) {
  const strength =
    [...interests(activity, now).values()]
      .filter((interest) => !interest.dismissed && !interest.purchased)
      .reduce((sum, interest) => sum + interest.score, 0) +
    activity
      .filter(
        (event) => event.kind === "search" && now - Date.parse(event.at ?? "") <= 30 * 86400000,
      )
      .reduce(
        (sum, event) =>
          sum +
          SHOPPING_WEIGHTS.search *
            2 ** (-Math.max(0, now - Date.parse(event.at!)) / (14 * 86400000)),
        0,
      );
  const personalLimit = Math.min(limit, strength >= 10 ? 6 : strength >= 3 ? 4 : 2);
  const group = (row: (typeof ranked)[number]) =>
    JSON.stringify([
      row.card.categorySlug,
      (row.card.home as { mode?: string } | null)?.mode ?? null,
    ]);
  const weights = new Map<string, number>();
  for (const row of ranked)
    weights.set(group(row), Math.max(weights.get(group(row)) ?? 0, row.features.rank_intent));
  const result: typeof ranked = [],
    used = new Set<string>();
  const categoryCounts = new Map<string, number>(),
    sellerCounts = new Map<string, number>();
  const seller = (row: (typeof ranked)[number]) =>
    String(row.card.discoverySellerKey ?? row.card.id);
  const append = (personal: boolean, target: number) => {
    while (result.length < target) {
      const candidates = ranked.filter(
        (row) =>
          !used.has(row.card.id) &&
          (sellerCounts.get(seller(row)) ?? 0) < 2 &&
          (!personal || row.features.rank_intent > 0),
      );
      candidates.sort((a, b) => {
        const load = (row: (typeof ranked)[number]) =>
          (categoryCounts.get(group(row)) ?? 0) /
          (personal ? Math.sqrt(Math.max(0.0001, weights.get(group(row)) ?? 0)) : 1);
        return (
          load(a) - load(b) ||
          (personal ? b.score - a.score : b.features.rank_freshness - a.features.rank_freshness) ||
          b.score - a.score ||
          a.card.id.localeCompare(b.card.id)
        );
      });
      const next = candidates[0];
      if (!next) break;
      result.push(next);
      used.add(next.card.id);
      categoryCounts.set(group(next), (categoryCounts.get(group(next)) ?? 0) + 1);
      sellerCounts.set(seller(next), (sellerCounts.get(seller(next)) ?? 0) + 1);
    }
  };
  append(true, personalLimit);
  append(false, limit);
  // Put variety in the first visible cards too, rather than hiding discovery
  // after a long block of same-category matches in a horizontal rail.
  const remaining = [...result],
    display: typeof ranked = [];
  const positions = new Map(result.map((row, index) => [row.card.id, index]));
  const shown = new Map<string, number>();
  while (remaining.length) {
    remaining.sort(
      (a, b) =>
        (shown.get(group(a)) ?? 0) - (shown.get(group(b)) ?? 0) ||
        positions.get(a.card.id)! - positions.get(b.card.id)!,
    );
    const next = remaining.shift()!;
    display.push(next);
    shown.set(group(next), (shown.get(group(next)) ?? 0) + 1);
  }
  return display;
}

export function rankShopping(
  cards: ShoppingCard[],
  activity: ShoppingEvent[],
  vectors: Map<string, number[]> = new Map(),
  now = Date.now(),
  weights: {
    visual: number;
    budget: number;
    location: number;
    freshness: number;
    engagement?: number;
  } = { visual: 3, budget: 1, location: 0.5, freshness: 1 },
  similarities = new Map<string, number>(),
  structuredIntent = false,
) {
  const profile = interests(activity, now);
  const seeds = [...profile.values()].filter((x) => !x.dismissed && x.score > 0);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const searches = activity.filter(
    (e) => e.kind === "search" && now - Date.parse(e.at ?? "") < 30 * 86400000,
  );
  const engagement = shoppingEngagement(activity, now);
  const batch = crypto.randomUUID();
  // One common divisor across the response preserves score differences, including
  // category/search intent. Recorded features reconstruct the actual ranking.
  const scale = Math.max(
    1,
    seeds.reduce((sum, seed) => sum + seed.score, 0) +
      searches.reduce(
        (sum, search) =>
          sum +
          SHOPPING_WEIGHTS.search *
            2 ** (-Math.max(0, now - Date.parse(search.at!)) / (14 * 86400000)),
        0,
      ) +
      1,
  );
  return cards
    .filter((c) => !profile.get(c.id)?.dismissed && !profile.get(c.id)?.purchased)
    .map((card) => {
      let score = 0,
        intent = 0,
        attention = 0,
        visual = 0,
        budget = 0,
        location = 0;
      let reason: string | undefined;
      let explanationWeight = 0;
      for (const seed of seeds) {
        const reference = byId.get(seed.listingId);
        if (
          !reference ||
          reference.categorySlug !== card.categorySlug ||
          (reference.home as { mode?: string } | undefined)?.mode !==
            (card.home as { mode?: string } | undefined)?.mode
        )
          continue;
        const ratio =
          Math.min(reference.priceCents, card.priceCents) /
          Math.max(1, reference.priceCents, card.priceCents);
        const similar =
          similarities.get(`${reference.id}:${card.id}`) ??
          cosine(vectors.get(reference.id) ?? [], vectors.get(card.id) ?? []);
        const attributeFit = structuredIntent ? shoppingAttributeFit(reference, card) : 0;
        intent += seed.score * (1 + attributeFit);
        const affinity = (ratio + Math.max(0, Math.min(1, similar))) / 2;
        attention += (engagement.get(seed.listingId) ?? 0) * affinity * seed.score;
        visual += Math.max(0, similar) * seed.score;
        budget += ratio * seed.score;
        location += (reference.city && reference.city === card.city ? 1 : 0) * seed.score;
        score +=
          seed.score *
          (1 +
            ratio * weights.budget +
            (reference.city && reference.city === card.city ? weights.location : 0) +
            Math.max(0, similar) * weights.visual +
            attributeFit);
        const explanation = seed.score * (1 + attributeFit);
        if (explanation > explanationWeight) {
          explanationWeight = explanation;
          reason = seed.favorite
            ? "Similar to a listing you saved"
            : "Similar to a listing you viewed";
        }
      }
      for (const search of searches)
        if (matchesShoppingSearch(card, search.search ?? {})) {
          const points =
            SHOPPING_WEIGHTS.search * 2 ** (-(now - Date.parse(search.at!)) / (14 * 86400000));
          score += points;
          intent += points;
          if (points > explanationWeight) {
            explanationWeight = points;
            reason = "Matches a recent search";
          }
        }
      const freshness = Math.max(
        0,
        Math.min(1, 1 - (now - Date.parse(card.createdAt)) / (30 * 86400000)),
      );
      score += weights.freshness * freshness + (weights.engagement ?? 0) * attention;
      return {
        card,
        score,
        features: {
          rank_visual: visual / scale,
          rank_budget: budget / scale,
          rank_location: location / scale,
          rank_freshness: freshness / scale,
          rank_engagement: attention / scale,
          rank_intent: intent / scale,
          rank_batch: batch,
        },
        reason,
      };
    })
    .sort((a, b) => b.score - a.score || a.card.id.localeCompare(b.card.id));
}

function shoppingAttributeFit(reference: ShoppingCard, card: ShoppingCard) {
  const left = reference as unknown as ListingCardSummary;
  const right = card as unknown as ListingCardSummary;
  const same = (a?: string | null, b?: string | null) =>
    Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
  if (left.vehicle && right.vehicle) {
    const makeMatches = same(left.vehicle.make, right.vehicle.make);
    return makeMatches ? (same(left.vehicle.model, right.vehicle.model) ? 1.25 : 0.35) : 0;
  }
  if (left.home && right.home)
    return left.home.bedrooms != null && left.home.bedrooms === right.home.bedrooms ? 0.65 : 0;
  return (
    0.5 * Number(same(left.itemDetails?.itemType, right.itemDetails?.itemType)) +
    0.25 * Number(same(left.condition, right.condition))
  );
}

/** A worker-fetchable public image and its content identity. Signed query
 * parameters expire without changing the picture; an owned cover revision
 * changes only when its selected object changes. The worker still validates
 * public DNS/redirects, byte bounds and image decoding before inference. */
export function shoppingImageInput(value: unknown): { url: string | null; identity: string } {
  if (typeof value !== "string" || !(value.startsWith("/") || value.startsWith("https://")))
    return { url: null, identity: "" };
  try {
    const url = new URL(value, "https://onbluebird.com");
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      (url.port && url.port !== "443")
    )
      return { url: null, identity: "" };
    url.hash = "";
    const revision =
      url.hostname === "onbluebird.com" &&
      /^\/media\/listings\/[0-9a-f-]{36}\/0$/i.test(url.pathname)
        ? url.searchParams.get("rev")
        : null;
    const identity =
      url.origin +
      url.pathname +
      (revision && /^[0-9a-f]{64}$/.test(revision) ? `?rev=${revision}` : "");
    return { url: url.href, identity };
  } catch {
    return { url: null, identity: "" };
  }
}
