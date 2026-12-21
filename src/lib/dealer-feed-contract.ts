import { dealerRvSubtype } from "./dealer-rv-types.ts";
import { normalizeRvSpecs } from "../config/recreational-vehicles.ts";
import { normalizeMarketCheckListing, type MarketCheckListing } from "./marketcheck-contract.ts";
import { bestMatchIntent } from "./best-match.ts";

/** Necessary ASCII fragments only. Browse still applies the exact matching rules. */
export function dealerBrowseSearchGroups(query: string | undefined, bestMatch: boolean) {
  if (!query) return [];
  const alternatives = bestMatch ? bestMatchIntent(query).alternatives : [[query.toLowerCase()]];
  return alternatives
    .flatMap((group) => {
      const fragments = group.map((term) =>
        term.match(/[a-z0-9]{2,}/g)?.sort((a, b) => b.length - a.length)[0] ?? "",
      );
      if (fragments.some((fragment) => !fragment)) return [];
      return [[...new Set(fragments)]];
    })
    .slice(0, 8);
}

export const DEALER_FEED_ID =
  /^dealerfeed-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type PublishedFeedDealer = {
  slug: string;
  display_name: string;
  website: string;
  phone: string | null;
  address_line1: string | null;
  city: string;
  state: string;
  postal_code: string | null;
  dealer_id?: string | null;
  owner_user_id?: string | null;
  email?: string | null;
  logo_url?: string | null;
  inbox_enabled?: boolean;
};
export type PublishedFeedVehicle = Record<string, unknown> & { id: string; dealer_slug: string };

export function dealerFeedClassification(row: PublishedFeedVehicle) {
  const slug = row.category_slug;
  // Older publication RPCs return cars-trucks for RVs while preserving the source body style.
  const rvSubtype = dealerRvSubtype(row.vehicle_body_style);
  const categorySlug =
    slug === "motorcycles" ||
    slug === "powersports" ||
    slug === "trailers" ||
    slug === "boats" ||
    slug === "rvs-campers"
      ? slug
      : rvSubtype
        ? "rvs-campers"
        : "cars-trucks";
  const categoryName = {
    motorcycles: "Motorcycles",
    powersports: "Powersports",
    trailers: "Trailers",
    boats: "Boats & Marine",
    "rvs-campers": "RVs & Campers",
    "cars-trucks": "Cars & Trucks",
  }[categorySlug];
  const facts = row.item_details;
  const itemDetails: Record<string, string> = {};
  if (categorySlug !== "cars-trucks" && facts && typeof facts === "object") {
    if ("listingMode" in facts && facts.listingMode === "rent") itemDetails.listingMode = "rent";
    for (const key of ["itemType", "powersportsSubtype", "engineCc", "engineHours", "seats"]) {
      const fact = (facts as Record<string, unknown>)[key];
      if (typeof fact === "string" && fact.trim()) itemDetails[key] = fact.trim().slice(0, 80);
    }
  }
  if (categorySlug === "rvs-campers") {
    if (rvSubtype) itemDetails.itemType = rvSubtype;
    Object.assign(itemDetails, normalizeRvSpecs(facts as Record<string, unknown> | undefined));
  }
  return { categorySlug, categoryName, itemDetails };
}

/** Shared vehicle presentation, with explicit direct-dealer provenance. */
export function publishedFeedVehicle(
  row: PublishedFeedVehicle,
  dealer: PublishedFeedDealer,
): MarketCheckListing | null {
  if (!DEALER_FEED_ID.test(`dealerfeed-${row.id}`)) return null;
  const price = Number(row.price_cents);
  const hasPrice = Number.isFinite(price) && price > 0;
  const photos = Array.isArray(row.photos)
    ? row.photos.filter(
        (url): url is string =>
          typeof url === "string" &&
          /^https:\/\//.test(url) &&
          !/[?&](api_?key|key|token|access_token)=/i.test(url),
      )
    : [];
  const listing = normalizeMarketCheckListing(
    {
      id: row.id,
      heading: row.title,
      description: row.description,
      price: hasPrice ? price / 100 : null,
      msrp: row.msrp,
      vin: row.vin,
      stock_no: row.stock_number,
      miles: row.vehicle_mileage ?? undefined,
      inventory_type: String(row.condition ?? "").toLowerCase(),
      is_certified: /^(true|1|yes)$/i.test(String(row.certified ?? "")),
      first_seen_at: row.first_seen_at,
      last_seen_at: row.last_seen_at,
      vdp_url: row.source_url,
      source: dealer.website,
      data_source: "Authorized dealer feed",
      exterior_color: row.vehicle_exterior_color,
      build: {
        year: row.vehicle_year ?? undefined,
        make: row.vehicle_make,
        model: row.vehicle_model,
        trim: row.vehicle_trim,
        body_type: row.vehicle_body_style,
        transmission: row.vehicle_transmission,
        drivetrain: row.vehicle_drivetrain,
        fuel_type: row.vehicle_fuel_type,
      },
      dealer: {
        name: dealer.display_name,
        website: dealer.website,
        phone: dealer.phone,
        street: dealer.address_line1,
        city: row.city || dealer.city,
        state: row.state || dealer.state,
        zip: row.postal_code || dealer.postal_code,
      },
      media: { photo_links: photos },
    },
    "dealer",
  );
  return listing && (hasPrice || listing.media.photoLinks.length > 0)
    ? { ...listing, id: `dealerfeed-${row.id}` }
    : null;
}

/** A directly authorized dealer feed wins over older aggregator inventory. */
export function mergeDealerFeedVehicles<
  T extends {
    id: string;
    vehicle?: { vin?: string | null } | null;
    externalVehicle?: Partial<Pick<MarketCheckListing, "sourceKind" | "sourceUrl">>;
    dealer?: { website?: string | null } | null;
  },
>(direct: T[], aggregated: T[], dealers: PublishedFeedDealer[]): T[] {
  const vins = new Set(direct.map((v) => v.vehicle?.vin).filter(Boolean));
  const hosts = new Set(dealers.map((d) => new URL(d.website).hostname.replace(/^www\./, "")));
  return [
    ...direct,
    ...aggregated.filter((card) => {
      if (card.vehicle?.vin && vins.has(card.vehicle.vin)) return false;
      const url = card.externalVehicle?.sourceUrl ?? card.dealer?.website;
      if (url) {
        try {
          if (hosts.has(new URL(url).hostname.replace(/^www\./, ""))) return false;
        } catch {
          /* ignore invalid aggregator links */
        }
      }
      return true;
    }),
  ];
}
