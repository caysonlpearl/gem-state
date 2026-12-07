/** Sandhills catalogs on the two supported dealerships' own sites. */
const DEALER_CATALOGS = {
  "diesel-depot.com": { name: "Diesel Depot", home: "/default.htm" },
  "schows.com": {
    name: "Schow’s Truck & Equipment",
    home: "/",
    sections: ["trucks", "trailers", "construction", "farm", "powersports", "attachments"],
  },
};

function supportedDealerCatalog(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "");
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !Object.hasOwn(DEALER_CATALOGS, host)
    )
      return null;
    const config = DEALER_CATALOGS[host];
    const origin = `https://www.${host}`;
    return {
      ...config,
      sourceProfileUrl: `${origin}/inventory/`,
      homeUrl: origin + config.home,
    };
  } catch {
    return null;
  }
}

function isDealerCatalogHome(value) {
  const catalog = supportedDealerCatalog(value);
  if (!catalog) return false;
  const url = new URL(value);
  return !url.search && ["/", "/default.htm"].includes(url.pathname);
}

function dealerListingId(value, profile) {
  const catalog = supportedDealerCatalog(value);
  if (!catalog || (profile && catalog.sourceProfileUrl !== profile)) return null;
  const url = new URL(value);
  if (url.pathname !== "/inventory/") return null;
  return (url.search.match(/^\?\/listing\/for-sale\/(\d+)(?:[/?&]|$)/) || [])[1] || null;
}

function dealerCatalogKind(value) {
  const search = new URL(value).search.toLowerCase();
  if (/category=(?:601|16063)/.test(search)) return "bodies";
  if (search.includes("/truck-parts-and-components/")) return "parts";
  if (search.includes("/motorsports/")) return "powersports";
  if (search.includes("/attachments/") || search.includes("/construction-attachments/"))
    return "attachments";
  if (search.includes("/construction-equipment/") || /[?&]scopecategoryids=4(?:&|$)/.test(search))
    return "construction";
  if (search.includes("/farm-equipment/")) return "farm";
  if (search.includes("/trailers/")) return "trailers";
  if (search.includes("/trucks/") || /[?&]scopecategoryids=27(?:&|$)/.test(search)) return "trucks";
  if (search.includes("/other-items/")) return "other";
  return null;
}
function dealerCatalogHeadingMatches(kind, heading) {
  const patterns = {
    bodies: /^Truck Bodies Only Trucks For Sale$/i,
    parts: /^Truck Parts and Components For Sale$/i,
    attachments: /^(?:Construction )?Attachments For Sale(?: - \d+ Listings)?$/i,
    construction: /^Construction Equipment For Sale$/i,
    farm: /^(?:Farm )?Equipment For Sale$/i,
    powersports: /^(?:Motorsports|Utility Vehicles) For Sale$/i,
    trailers: /^Trailers For Sale$/i,
    trucks: /^Trucks For Sale$/i,
    other: /^Equipment For Sale$/i,
  };
  return !!patterns[kind]?.test(String(heading || "").trim());
}

function dealerCollectInventoryPage() {
  const structured = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap(
    (script) => {
      try {
        const data = JSON.parse(script.textContent);
        return Array.isArray(data) ? data : [data];
      } catch {
        return [];
      }
    },
  );
  const catalog = structured.find((data) => data?.offers?.["@type"] === "AggregateOffer");
  const offers = catalog?.offers?.offers || [];
  const byUrl = new Map(
    offers
      .filter((offer) => offer.url && (offer.itemOffered?.productID || offer.itemOffered?.["@id"]))
      .map((offer) => [
        offer.url,
        {
          sourceUrl: offer.url,
          title: offer.itemOffered.name || "",
          dealerCategory: offer.itemOffered.category || "",
        },
      ]),
  );
  // AggregateOffer omits Call for price and rental-only ads. Discover those
  // from the actual result cards too, never from recommendations or showrooms.
  for (const anchor of document.querySelectorAll(".list-listing-title-link")) {
    if (!byUrl.has(anchor.href))
      byUrl.set(anchor.href, { sourceUrl: anchor.href, title: anchor.textContent.trim() });
  }
  const names = new Set([
    "trucks",
    "trucks for sale",
    "trailers",
    "trailers for sale",
    "construction attachments",
    "truck bodies",
    "other",
    "attachments",
    "truck attachments",
    "construction",
    "farm equipment",
    "machinery",
    "all machinery",
    "ag equipment",
    "all ag equipment",
    "motorsports",
    "all trucks",
    "all trailers",
  ]);
  const sections = [...document.querySelectorAll('a[href*="/inventory/?/listings/"]')]
    .filter((a) => names.has(a.textContent.trim().toLowerCase()))
    .map((a) => a.href);
  const next = document.querySelector(
    'a[rel="next"], a[aria-label="Next Page"], a[aria-label="Next page"]',
  );
  const range = [...document.querySelectorAll("h2")]
    .map((h) => h.textContent.match(/([\d,]+)\s*-\s*([\d,]+)\s*of\s*([\d,]+)\s*listings/i))
    .find(Boolean);
  const counts = range ? range.slice(1).map((n) => Number(n.replaceAll(",", ""))) : null;
  return {
    heading: document.querySelector("h1")?.textContent.trim() || "",
    items: [...byUrl.values()],
    sections: [...new Set(sections)],
    expected: counts ? counts[2] : Number(catalog?.offers?.offerCount) || 0,
    pageCount: counts ? (counts[2] ? counts[1] - counts[0] + 1 : 0) : null,
    recognized: !!catalog || !!counts,
    explicitEnd: !!counts && counts.every((count) => count === 0),
    nextUrl: next?.href || null,
    nextButton: !!document.querySelector('button[aria-label="Next Page"]:not([disabled])'),
  };
}

function dealerClickNextPage() {
  const next = document.querySelector('button[aria-label="Next Page"]:not([disabled])');
  if (!next) return false;
  next.click();
  return true;
}

function dealerExtractListingInPage(withPhotos) {
  const text = document.body?.innerText || "";
  const structured = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap(
    (script) => {
      try {
        const data = JSON.parse(script.textContent);
        return Array.isArray(data) ? data : [data];
      } catch {
        return [];
      }
    },
  );
  const expected = (location.search.match(/^\?\/listing\/for-sale\/(\d+)/) || [])[1];
  const schows = ["schows.com", "www.schows.com"].includes(location.hostname);
  const priceText = document.querySelector(".listing-prices__retail-price")?.textContent.trim() || "";
  const requestsPrice = /^(?:call (?:for|about) price|price (?:on|upon) request)$/i.test(priceText);
  // Only a top-level product for this ID: never a Recommended For You card.
  let product = structured.find(
    (d) =>
      /^(Vehicle|Product)$/.test(d?.["@type"]) &&
      String(
        d.offers?.itemOffered?.productID ||
          d.offers?.itemOffered?.["@id"] ||
          d.productID ||
          d["@id"],
      ) === expected,
  );
  if (!product) {
    if (
      /listing (?:is )?(?:no longer available|has been removed)|listing not found|this listing has been sold/i.test(
        text.slice(0, 1500),
      )
    )
      return { unavailable: true, sold: /has been sold/i.test(text.slice(0, 1500)) };
    if (requestsPrice && !schows) return { priceUnknown: true };

    // Some Schow's equipment pages have no product schema. Require the
    // dealer's detail layout, a listing ID, and its displayed asking price.
    const title = document.querySelector("h1.detail__title")?.textContent.trim();
    const asking = priceText.trim().match(/^\$\s*([\d,]+(?:\.\d{2})?)$/)?.[1];
    if (!schows || !expected || !title || (!asking && !requestsPrice)) return null;
    product = {
      name: title,
      category: document.querySelector(".detail__category")?.textContent.trim() || "",
      offers: { price: asking },
    };
  }
  const offer = product.offers || {};
  if (/soldout|outofstock|discontinued/i.test(offer.availability || ""))
    return { unavailable: true, sold: true };
  const specs = Object.fromEntries(
    [...document.querySelectorAll(".detail__specs-label")].map((label) => [
      label.textContent.trim(),
      label.nextElementSibling?.textContent.trim() || "",
    ]),
  );
  const offered = offer.itemOffered || product;
  const price =
    typeof offer.price === "number" || typeof offer.price === "string"
      ? Number(String(offer.price).trim().replaceAll(",", ""))
      : NaN;
  const address = offer.availableAtOrFrom?.address || {};
  const area = String(offer.areaServed || "");
  const locationLink = document.querySelector(".detail__machine-location a");
  const locationLabel = locationLink?.getAttribute("aria-label") || "";
  const street = String(
    address.streetAddress ||
      document.querySelector(".detail__machine-location-address")?.textContent ||
      "",
  ).trim();
  const displayed = locationLabel
    .slice(street.length)
    .trim()
    .match(/^([^,]+),\s*(Idaho|Utah|Oregon|Washington|ID|UT|OR|WA)\s+\d{5}\b/i);
  const region = address.addressRegion || displayed?.[2] || "";
  // Area text repeats the state for cities such as Idaho Falls.
  const regionAt = region ? area.lastIndexOf(region) : -1;
  const city =
    address.addressLocality ||
    (regionAt > 0 ? area.slice(0, regionAt).replace(/,\s*$/, "").trim() : "") ||
    displayed?.[1]?.trim() ||
    "";
  const category = offered.category || "";
  const description = String(product.description || specs.Description || "");
  const specText = Object.entries(specs)
    .filter(([key]) => key !== "Description")
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
  const priceOnRequest = schows && requestsPrice;
  const result = {
    title: product.name || document.querySelector("h1")?.textContent.trim() || "",
    description: [description, specText].filter(Boolean).join("\n\n").slice(0, 5000),
    priceCents:
      priceOnRequest ? 0 : Number.isFinite(price) && price > 0 ? Math.round(price * 100) : null,
    priceOnRequest,
    priceUnknown: !priceOnRequest && (!Number.isFinite(price) || price <= 0),
    dealerCondition: offered.itemCondition || specs.Condition || "",
    dealerCategory: category,
    city,
    state:
      { IDAHO: "ID", UTAH: "UT", OREGON: "OR", WASHINGTON: "WA" }[region.toUpperCase()] ||
      region.toUpperCase(),
    vehicle: {
      year: Number(offered.vehicleModelDate || specs.Year) || null,
      make: offered.manufacturer || product.brand?.name || specs.Manufacturer || "",
      model: offered.model || specs.Model || "",
      mileage: specs.Mileage ? Number(specs.Mileage.replace(/[^\d.]/g, "")) : null,
      vin: specs.VIN || product.mpn || "",
      transmission: product.vehicleTransmission || specs.Transmission || "",
      fuelType: specs["Fuel Type"] || "",
      color: product.color || specs.Color || "",
      stockNumber: product.sku || specs["Stock Number"] || "",
    },
  };
  if (withPhotos) {
    // Preserve Sandhills' id/checksum query string and read lazy gallery
    // attributes. Dropping the query would turn every photo into one URL.
    const gallery = [...document.querySelectorAll(".mc-item.mc-img img.mc-img-normal")].map(
      (img) => img.currentSrc || img.src || img.getAttribute("data-src"),
    );
    const images = (gallery.length ? gallery : [].concat(product.image || [])).flatMap((src) => {
      try {
        return [new URL(typeof src === "string" ? src : src?.url, location.href).href];
      } catch {
        return [];
      }
    });
    const seen = new Set();
    result.photoUrls = images
      .filter((src) => {
        if (!src) return false;
        const url = new URL(typeof src === "string" ? src : src.url, location.href);
        if (url.protocol !== "https:" || url.hostname !== "media.sandhills.com") return false;
        const key = url.searchParams.get("id") || url.href;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 8);
  }
  return result;
}

function dealerCategorySlug(category = "", title = "", sourceUrl = "") {
  const text = `${category} ${title}`;
  if (/truck bod(?:y|ies)|truck (?:parts|attachments)|parts and components|bodies only/i.test(text))
    return "auto-parts";
  if (/^(?:utility vehicles?|side[ -]by[ -]side|atvs?|utvs?)$/i.test(String(category || "").trim()))
    return "powersports";
  if (/trailers?/i.test(text)) return "trailers";
  if (/farm equipment|tractor|combine|baler|plow|harrow/i.test(text)) return "farm-garden";
  if (/construction attachments|cranes?|excavator|loader|forklift|equipment|machinery/i.test(text))
    return "industrial";
  if (/trucks?|chassis|ford f\d|kenworth|peterbilt|freightliner/i.test(text)) return "cars-trucks";
  // Sandhills sometimes shortens the structured category to "Bottom".
  // Its own detail URL retains the complete semi-trailer category. Only
  // trust a validated listing URL, never query parameters or another host.
  // Recognized source categories above remain authoritative.
  if (dealerListingId(sourceUrl)) {
    const path = new URL(sourceUrl).search.slice(1).split(/[?&#]/)[0];
    if (/-semi-trailers$/i.test(path)) return "trailers";
  }
  return typeof inferCategory === "function" ? inferCategory(title, "") : "general";
}
function dealerToImportItem(item) {
  const catalogCategory = {
    trucks: "cars-trucks",
    trailers: "trailers",
    construction: "industrial",
    farm: "farm-garden",
    powersports: "powersports",
    attachments: "industrial",
  }[item.dealerSection];
  return {
    sourceUrl: item.sourceUrl,
    title: String(item.title || "").slice(0, 120),
    description: item.description || "",
    priceCents: item.priceCents ?? 0,
    ...(item.priceOnRequest ? { priceOnRequest: true } : {}),
    condition:
      /new/i.test(item.dealerCondition || "") && !/used/i.test(item.dealerCondition || "")
        ? "new_without_tags"
        : "used_good",
    categorySlug:
      catalogCategory ?? dealerCategorySlug(item.dealerCategory, item.title, item.sourceUrl),
    subcategory: /^utility vehicles?$/i.test(String(item.dealerCategory || "").trim())
      ? "Side-by-side"
      : item.dealerCategory || "",
    city: item.city || "",
    state: item.state || "ID",
    photoUrls: item.photoUrls || [],
  };
}
async function runDealer(tabId, catalog) {
  const { name, sourceProfileUrl } = catalog;
  const say = (body) =>
    overlay(
      tabId,
      `<strong>Bluebird import · ${name}</strong><div style="margin-top:6px">${body}</div>`,
    );
  await say("Finding all inventory sections…");
  const { items, scan } = await collectSellerScan(
    sourceProfileUrl,
    profileScanConfig(sourceProfileUrl),
    say,
  );
  if (!scan.complete)
    throw new Error("Could not finish reading the dealer's catalog. No batch was created.");
  let done = 0;
  await readListingsPaced(items, {
    siteName: name,
    extract: dealerExtractListingInPage,
    idOf: (value) => dealerListingId(value, sourceProfileUrl),
    withPhotos: true,
    onItemDone: () => say(`Reading listings in two windows… ${++done}/${items.length}`),
    notify: say,
  });
  const usable = items.filter((i) => !i.unreadable && !i.unavailable && !i.priceUnknown);
  const skipped = items.length - usable.length;
  if (!usable.length)
    throw new Error("No complete listings could be read. Nothing was staged.");
  await deliverImport(
    tabId,
    say,
    "",
    {
      sourceProfileUrl,
      sellerName: name,
      items: usable.map(dealerToImportItem),
    },
    skipped
      ? [
          `${skipped} unavailable, rental-only or unreadable listing(s) skipped; check these on the dealer site`,
        ]
      : [],
  );
}
