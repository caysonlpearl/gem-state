type MarketplaceProduct = {
  title: string;
  categorySlug?: string | null;
  vehicle?: unknown;
  home?: unknown;
};

const carryingGear = String.raw`bags?|backpacks?|sleeves?|pouches?|cases?|covers?|skins?|straps?`;
const chargingGear = String.raw`chargers?|charging (?:cables?|stands?|docks?)|power adapters?|cables?`;
const devices = [
  {
    product: String.raw`laptops?|notebooks?|chromebooks?|macbook(?:s| air| pro)?|thinkpads?`,
    accessories: String.raw`${carryingGear}|${chargingGear}|lap desks?|docking stations?|screen protectors?|replacement batteries?`,
  },
  {
    product: String.raw`smartphones?|cell phones?|phones?|i ?phones?|google pixel|galaxy s\d+|galaxy z`,
    accessories: String.raw`${carryingGear}|${chargingGear}|screen protectors?|charms?|holders?|mounts?|rings?|grips?`,
  },
  {
    product: String.raw`i ?pads?|tablets?`,
    accessories: String.raw`${carryingGear}|${chargingGear}|screen protectors?|stylus|styluses|keyboard covers?|mounts?|holders?`,
  },
  {
    product: String.raw`(?:digital |security |action )?cameras?|digi ?cams?|dslrs?`,
    accessories: String.raw`${carryingGear}|${chargingGear}|lenses?|lens caps?|tripods?|flashes|waterproof housings?`,
  },
  {
    product: String.raw`playstations?(?: \d)?|ps[345]|xbox(?: 360| one| series [xs])?|nintendo switch|gaming consoles?|game consoles?`,
    accessories: String.raw`video games?|game discs?|games?|controllers?|joy cons?|steelbooks?|headsets?|docks?|${carryingGear}|${chargingGear}`,
    softwareCategory: "books-media",
  },
  {
    product: String.raw`printers?`,
    accessories: String.raw`ink(?: cartridges?)?|toner(?: cartridges?)?|cartridges?|photo paper|printer paper|printheads?|ink tanks?|refills?|drums?|bulk ink`,
  },
  {
    product: String.raw`tvs?|televisions?|flat screen tvs?|smart tvs?`,
    accessories: String.raw`stands?|mounts?|remotes?|entertainment centers?|lamps?|replacement screens?|${chargingGear}`,
  },
  {
    product: String.raw`head ?phones?|ear ?buds?|airpods?`,
    accessories: String.raw`earpads?|ear pads?|ear cushions?|ear tips?|replacement bands?|${carryingGear}|${chargingGear}`,
  },
  {
    product: String.raw`guitars?`,
    accessories: String.raw`straps?|stands?|cases?|gig bags?|tuners?|picks?|strings?|capos?|pedals?|songbooks?`,
  },
  {
    product: String.raw`drills?`,
    accessories: String.raw`drill bits?|bits?|chucks?|chuck keys?|replacement batteries?|${chargingGear}`,
  },
  {
    product: String.raw`vacuums?|roombas?`,
    accessories: String.raw`filters?|bags?|attachments?|belts?|hoses?|brush rolls?|replacement batteries?|${chargingGear}`,
  },
  {
    product: String.raw`strollers?`,
    accessories: String.raw`${carryingGear}|rain shields?|rain covers?|cup holders?|adapters?|replacement wheels?`,
  },
  {
    product: String.raw`tires?|tyres?`,
    accessories: String.raw`snow chains?|tire chains?|chains?|valve stems?|pressure gauges?|repair kits?|coasters?|playing cards`,
  },
].map((group) => ({
  product: new RegExp(String.raw`\b(?:${group.product})\b`, "i"),
  accessories: new RegExp(String.raw`\b(?:${group.accessories})\b`, "i"),
  softwareCategory: group.softwareCategory,
}));

function words(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Keep the primary listing separate from the accessories included with it. */
function mainOffer(value: string) {
  return words(
    value.split(
      /\s+(?:with|includes?|including|featuring|plus (?:a|an|the)|w\/)\s+|\s+\+\s+|,\s+/i,
      1,
    )[0] ?? value,
  );
}

/** Keep V1 order within the result groups. Only an accessory that was above
 * an identifiable product is moved, and only for an unambiguous product query. */
export function rankProductBeforeAccessories<T extends MarketplaceProduct>(
  listings: T[],
  query: string | undefined,
): T[] {
  if (!query || listings.length < 2) return listings;
  const requested = mainOffer(query);
  const groups = devices.filter((group) => group.product.test(requested));
  if (groups.length !== 1) return listings;
  const [group] = groups;
  if (!group || group.accessories.test(requested)) return listings;

  const roles = listings.map((listing) => {
    if (listing.home || listing.vehicle) return "other";
    const title = mainOffer(listing.title);
    if (group.softwareCategory && group.softwareCategory === listing.categorySlug)
      return "accessory";
    if (!group.product.test(title)) return "other";
    return group.accessories.test(title) ? "accessory" : "product";
  });
  const lastProduct = roles.lastIndexOf("product");
  if (lastProduct < 1 || !roles.slice(0, lastProduct).includes("accessory")) return listings;

  const before = listings.slice(0, lastProduct + 1);
  return [
    ...before.filter((_, i) => roles[i] !== "accessory"),
    ...before.filter((_, i) => roles[i] === "accessory"),
    ...listings.slice(lastProduct + 1),
  ];
}
