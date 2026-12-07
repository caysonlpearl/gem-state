import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import {
  canonicalSellerSourceProfile,
  sandhillsListingId,
  importAbsenceCanFlagRemoved,
} from "../src/lib/seller-claims.ts";
import { schowsImportClassification } from "../src/lib/schows-import.ts";
import { isIndustrialVehicleListing } from "../src/config/commercial-trucks.ts";
import { dealerContactPriceLabel } from "../src/lib/vehicle-shopping.ts";
const dieselDepotListingId = (url) =>
  sandhillsListingId(url, "https://www.diesel-depot.com/inventory/");
const source = readFileSync(
  new URL("../tools/fb-import-extension/dealer.js", import.meta.url),
  "utf8",
);
const fixture = (name) =>
  JSON.parse(
    readFileSync(
      new URL(`./fixtures/dealer-import/diesel-depot-${name}.json`, import.meta.url),
      "utf8",
    ),
  );
function reader(data) {
  const scripts = data.structured.map((d) => ({ textContent: JSON.stringify(d) }));
  const context = vm.createContext({
    URL,
    location: new URL(data.url),
    inferCategory: () => "general",
    document: {
      body: { innerText: data.body || "" },
      querySelector(selector) {
        if (selector === "h1" || selector === "h1.detail__title")
          return { textContent: data.heading || "" };
        if (selector === ".detail__category" && data.category)
          return { textContent: data.category };
        if (selector === ".detail__machine-location-address" && data.locationStreet)
          return { textContent: data.locationStreet };
        if (selector === ".detail__machine-location a" && data.locationLabel)
          return { getAttribute: () => data.locationLabel };
        if (selector === ".listing-prices__retail-price" && data.priceText)
          return { textContent: data.priceText };
        return null;
      },
      querySelectorAll(selector) {
        if (selector.startsWith("script")) return scripts;
        if (selector === ".detail__specs-label")
          return (data.specs || []).map(([label, value]) => ({
            textContent: label,
            nextElementSibling: { textContent: value },
          }));
        if (selector === ".mc-item.mc-img img.mc-img-normal")
          return (data.photos || []).map((src, i) => ({
            currentSrc: i ? "" : src,
            src: "",
            getAttribute: () => src,
          }));
        if (selector === ".list-listing-title-link")
          return (data.cards || []).map((a) => ({ href: a.href, textContent: a.text }));
        if (selector.startsWith("a["))
          return (data.links || []).map((a) => ({ href: a.href, textContent: a.text }));
        if (selector === "h2") return (data.headings || []).map((textContent) => ({ textContent }));
        return [];
      },
    },
  });
  vm.runInContext(source, context);
  return (expression) => JSON.parse(vm.runInContext(`JSON.stringify(${expression})`, context));
}
test("dealer URL identity survives category, title and tracking changes but rejects other hosts", () => {
  const u = fixture("truck").url;
  assert.equal(dieselDepotListingId(u), "251818887");
  assert.equal(
    dieselDepotListingId(u.replace("2022-ford-f750-sd-flatbed-dump-trucks", "updated-title")),
    "251818887",
  );
  assert.equal(canonicalSellerSourceProfile(u), "https://www.diesel-depot.com/inventory/");
  for (const bad of [
    u.replace("https:", "http:"),
    u.replace("www.diesel-depot.com", "www.diesel-depot.com.evil.test"),
    u.replace("/inventory/", "/other/"),
    u.replace("https://", "https://user:password@"),
  ])
    assert.equal(dieselDepotListingId(bad), null);
  assert.throws(() =>
    canonicalSellerSourceProfile(
      u.replace("www.diesel-depot.com", "www.diesel-depot.com.evil.test"),
    ),
  );
  assert.equal(importAbsenceCanFlagRemoved(canonicalSellerSourceProfile(u), false), false);
  assert.equal(
    importAbsenceCanFlagRemoved("https://www.facebook.com/marketplace/profile/1/", true),
    false,
  );
  assert.equal(
    importAbsenceCanFlagRemoved("https://www.facebook.com/marketplace/profile/1/", false),
    true,
  );
});
test("real truck detail preserves asking price, machine location, condition, VIN and eight distinct lazy photos", () => {
  const run = reader(fixture("truck"));
  const d = run("dealerExtractListingInPage(true)");
  assert.equal(d.priceCents, 6890000);
  assert.equal(d.city, "Boise");
  assert.equal(d.state, "ID");
  assert.equal(d.vehicle.year, 2022);
  assert.equal(d.vehicle.make, "FORD");
  assert.equal(d.vehicle.vin, "1FDXF7DX6NDF08126");
  assert.equal(d.vehicle.mileage, 10482);
  assert.equal(d.photoUrls.length, 8);
  assert.equal(new Set(d.photoUrls.map((u) => new URL(u).searchParams.get("id"))).size, 8);
  assert.ok(d.photoUrls.every((u) => new URL(u).searchParams.has("checksum")));
  assert.match(d.description, /Stock Number: 7002/);
  const item = run(
    "dealerToImportItem({...dealerExtractListingInPage(true),sourceUrl:location.href})",
  );
  assert.equal(item.categorySlug, "cars-trucks");
  assert.equal(item.condition, "used_good");
});
test("truck bodies, trailers, and construction products import to their appropriate categories", () => {
  for (const [name, category, condition] of [
    ["body", "auto-parts", "new_without_tags"],
    ["trailer", "trailers", "new_without_tags"],
    ["equipment", "industrial", "used_good"],
  ]) {
    const run = reader(fixture(name));
    const d = run("dealerExtractListingInPage(true)");
    assert.ok(d && !d.priceUnknown, name);
    assert.ok(d.photoUrls.length > 0, name);
    const item = run(
      "dealerToImportItem({...dealerExtractListingInPage(true),sourceUrl:location.href})",
    );
    assert.equal(item.categorySlug, category, name);
    assert.equal(item.condition, condition, name);
    assert.equal(item.city, "Aberdeen", name);
  }
});
test("every dealer section is discovered and all 68 visible records are accounted for, including ads absent from JSON-LD", () => {
  const catalogs = fixture("catalogs");
  const ids = new Set();
  for (const data of catalogs) {
    const page = reader(data)("dealerCollectInventoryPage()");
    assert.equal(page.recognized, true, data.section);
    assert.equal(page.sections.length, 8, data.section);
    assert.equal(page.items.length, page.pageCount, data.section);
    for (const item of page.items) {
      const id = dieselDepotListingId(item.sourceUrl);
      assert.ok(id);
      ids.add(id);
    }
  }
  assert.equal(ids.size, 68);
  const trailer = reader(catalogs.find((c) => c.section === "Trailers for Sale"))(
    "dealerCollectInventoryPage()",
  );
  assert.equal(trailer.items.length, 24);
});

test("dealer's own complete-trailer URL disambiguates a shortened structured category", () => {
  const catalog = fixture("catalogs").find((c) => c.section === "Trailers for Sale");
  const run = reader(catalog);
  const item = run(
    "dealerCollectInventoryPage().items.find(item => dealerListingId(item.sourceUrl) === '260985591')",
  );
  assert.equal(item.dealerCategory, "Bottom");
  assert.match(item.sourceUrl, /bottom-dump-trailers-semi-trailers/);
  const mapped = run(`dealerToImportItem(${JSON.stringify(item)})`);
  assert.equal(mapped.categorySlug, "trailers");
  assert.equal(mapped.sourceUrl, item.sourceUrl);
  assert.equal(mapped.subcategory, "Bottom");
  for (const bad of [
    item.sourceUrl.replace("www.diesel-depot.com", "other.example"),
    item.sourceUrl.replace("https:", "http:"),
    item.sourceUrl.replace("/inventory/", "/other/"),
    item.sourceUrl.replace("/listing/for-sale/", "/listings/for-sale/"),
    item.sourceUrl.replace("260985591", "not-an-id"),
    item.sourceUrl.replace("https://", "https://user:password@"),
    item.sourceUrl.replace("-semi-trailers", "-trailer-parts"),
    item.sourceUrl.replace("-semi-trailers", "-other") + "&category=-semi-trailers",
  ]) {
    assert.equal(
      run(`dealerToImportItem(${JSON.stringify({ ...item, sourceUrl: bad })}).categorySlug`),
      "general",
      bad,
    );
  }
  assert.equal(
    run(
      `dealerToImportItem(${JSON.stringify({ ...item, dealerCategory: "Truck Parts and Components" })}).categorySlug`,
    ),
    "auto-parts",
  );
  assert.equal(
    run(
      `dealerToImportItem(${JSON.stringify({ ...item, dealerCategory: "Construction Equipment" })}).categorySlug`,
    ),
    "industrial",
  );
});
test("wrong listing, verification, missing price, and explicit unavailability remain distinct", () => {
  const f = fixture("truck");
  assert.equal(
    reader({ ...f, url: f.url.replace("251818887", "999") })("dealerExtractListingInPage(true)"),
    null,
  );
  assert.equal(
    reader({ ...f, structured: [], body: "Verify that you are human" })(
      "dealerExtractListingInPage(false)",
    ),
    null,
  );
  assert.deepEqual(
    reader({ ...f, structured: [], body: "This listing has been sold" })(
      "dealerExtractListingInPage(false)",
    ),
    { unavailable: true, sold: true },
  );
  const unpriced = structuredClone(f);
  for (const d of unpriced.structured) if (d.offers) delete d.offers.price;
  const value = reader(unpriced)("dealerExtractListingInPage(false)");
  assert.equal(value.priceUnknown, true);
  assert.equal(value.priceCents, null);
  assert.equal("photoUrls" in value, false);
});

test("the toolbar imports a complete official catalog under the existing source identity", async () => {
  const catalogs = fixture("catalogs");
  const items = catalogs.flatMap((data) => reader(data)("dealerCollectInventoryPage()").items);
  const rows = [
    ...new Map(items.map((item) => [dieselDepotListingId(item.sourceUrl), item])).values(),
  ];
  const profile = "https://www.diesel-depot.com/inventory/";
  let complete = true;
  let delivered;
  const context = vm.createContext({
    URL,
    overlay: async () => {},
    profileScanConfig: (sourceProfile) => ({ sourceProfile }),
    async collectSellerScan(sourceProfile, config) {
      assert.equal(sourceProfile, profile);
      assert.equal(config.sourceProfile, profile);
      return { items: rows, scan: { complete } };
    },
    async readListingsPaced(listings) {
      for (const item of listings) item.priceCents = 100;
    },
    async deliverImport(_id, _say, _seller, payload) {
      delivered = payload;
    },
  });
  vm.runInContext(source, context);
  await context.runDealer(1, { name: "Diesel Depot", sourceProfileUrl: profile });
  assert.equal(delivered.sourceProfileUrl, profile);
  assert.equal(delivered.items.length, 68);
  assert.equal(
    reader(catalogs[0])('dealerCatalogHeadingMatches("bodies","Trucks For Sale")'),
    false,
  );
  complete = false;
  delivered = undefined;
  await assert.rejects(
    context.runDealer(1, { name: "Diesel Depot", sourceProfileUrl: profile }),
    /No batch was created/,
  );
  assert.equal(delivered, undefined);
});

test("the official homepage links and explicit zero-result headings parse correctly", () => {
  const p = "https://www.diesel-depot.com";
  const home = p + "/default.htm";
  const trucks = p + "/inventory/?/listings/for-sale/trucks/27?dlr=1";
  const attachment = p + "/inventory/?/listings/for-sale/construction-attachments/81?dlr=1";
  const links = [
    { href: trucks, text: "Trucks" },
    { href: attachment, text: "Construction Attachments" },
  ];
  const evaluate = reader({ url: home, structured: [], links });
  assert.deepEqual(evaluate("dealerCollectInventoryPage()").sections, [trucks, attachment]);
  assert.equal(evaluate("isDealerCatalogHome(location.href)"), true);
  assert.equal(evaluate('isDealerCatalogHome("https://www.diesel-depot.com.evil.test/")'), false);
  const emptySection = reader({
    url: attachment,
    structured: [],
    headings: ["0 - 0 of 0 Listings"],
  })("dealerCollectInventoryPage()");
  assert.equal(emptySection.explicitEnd, true);
  assert.equal(emptySection.recognized, true);
  assert.equal(emptySection.pageCount, 0);
});

test("Schow’s links belong to its own canonical source and keep a stable listing identity", async () => {
  const home = "https://www.schows.com/";
  const profile = home + "inventory/";
  const listing = profile + "?/listing/for-sale/227557197/1995-ford-ln8000?bgn=Schows";
  const { canonicalImportSource } = await import("../src/lib/import-refresh.ts");
  assert.equal(canonicalSellerSourceProfile(home), profile);
  assert.equal(canonicalSellerSourceProfile(listing), profile);
  assert.equal(canonicalImportSource(profile, listing), profile + "?/listing/for-sale/227557197");
  assert.equal(sandhillsListingId(listing, profile), "227557197");
  assert.throws(() => canonicalImportSource("https://www.diesel-depot.com/inventory/", listing));
  assert.throws(() =>
    canonicalImportSource(profile, listing.replace("schows.com", "schows.com.example")),
  );
  assert.equal(importAbsenceCanFlagRemoved(profile, false), false);

  const run = reader({
    url: home,
    structured: [],
    links: [
      { text: "ALL TRUCKS", href: profile + "?/listings/search?bgn=Schows&ScopeCategoryIDs=27" },
      { text: "ALL MACHINERY", href: profile + "?/listings/search?bgn=Schows&ScopeCategoryIDs=4" },
      { text: "Motorsports", href: profile + "?/listings/for-sale/motorsports/151000?bgn=Schows" },
      { text: "Mahindra", href: profile + "?/listings/search?IsShowroom=1" },
    ],
  });
  assert.deepEqual(run("dealerCollectInventoryPage().sections.map(dealerCatalogKind)"), [
    "trucks",
    "construction",
    "powersports",
  ]);
  assert.equal(
    run('dealerCatalogHeadingMatches("powersports", "Utility Vehicles For Sale")'),
    true,
  );
  assert.equal(run('dealerCatalogHeadingMatches("farm", "Farm Equipment For Sale")'), true);
  assert.equal(
    run(
      'dealerToImportItem({title:"2026 MAHINDRA ROXOR HD", dealerCategory:"Utility Vehicles"}).categorySlug',
    ),
    "powersports",
  );
});

test("Schow’s detail uses the displayed machine city when structured location omits it", () => {
  const url = "https://www.schows.com/inventory/?/listing/for-sale/260876649";
  const row = reader({
    url,
    locationLabel: "6754 W Overland Drive Idaho Falls, Idaho 83402 (Opens in a new tab)",
    structured: [
      {
        "@type": "Product",
        productID: "260876649",
        name: "2024 BOSS SNOWRATOR",
        offers: {
          price: 24500,
          availableAtOrFrom: {
            address: {
              addressRegion: "Idaho",
              streetAddress: "6754 W Overland Drive",
            },
          },
        },
      },
    ],
  })("dealerExtractListingInPage(false)");
  assert.equal(row.city, "Idaho Falls");
  assert.equal(row.state, "ID");
  assert.equal(row.priceCents, 2450000);
  assert.deepEqual(
    reader({ url, priceText: "Call for price", structured: [] })(
      "dealerExtractListingInPage(false)",
    ),
    null,
  );
});

test("Schow’s explicitly unpriced inventory keeps the buyer label without a numeric offer", () => {
  const data = {
    url: "https://www.schows.com/inventory/?/listing/for-sale/254361797",
    heading: "2025 SEGWAY UT10 P CREW",
    category: "Utility Utility Vehicles",
    priceText: "Call for price",
    structured: [{ "@type": "WebPage" }],
  };
  const run = reader(data);
  const item = run(
    "dealerToImportItem({...dealerExtractListingInPage(true),sourceUrl:location.href,dealerSection:'powersports'})",
  );
  assert.equal(item.priceOnRequest, true);
  assert.equal(item.priceCents, 0);
  assert.equal(item.categorySlug, "powersports");
  assert.deepEqual(item.photoUrls, []);
  assert.equal(dealerContactPriceLabel(item), "Call for price");
  assert.equal(dealerContactPriceLabel({ priceCents: 0 }), null);
  assert.equal(dealerContactPriceLabel({ ...item, priceCents: 1000 }), null);
  assert.equal(
    reader({ ...data, priceText: "", structured: [] })("dealerExtractListingInPage(true)"),
    null,
  );
});

test("Schow’s heavy inventory lands in Industrial Vehicles while farm and recreation stay selectable", () => {
  for (const [category, raw, expected] of [
    ["cars-trucks", "Water Tank Trucks", "Commercial Trucks"],
    ["trailers", "Dry Van Trailers Semi-Trailers", "Trailers"],
    ["industrial", "Bucket Trucks / Service Trucks Cranes", "Commercial Trucks"],
    ["industrial", "Bale Spear", "Parts - Heavy Equipment/Industrial/Semi Truck"],
    ["industrial", "Mini Excavators", "Excavators"],
    ["industrial", "Loader Backhoes", "Backhoe Loaders"],
    ["industrial", "Wheel Loaders", "Wheel Loaders"],
    ["industrial", "Telehandlers Lifts", "Telehandlers"],
  ]) {
    const mapping = schowsImportClassification(category, raw);
    assert.deepEqual(mapping, { category: "industrial", subcategory: expected });
    assert.ok(isIndustrialVehicleListing({
      categorySlug: mapping.category,
      itemDetails: { itemType: mapping.subcategory },
    }));
  }
  assert.deepEqual(schowsImportClassification("powersports", "Sport / Recreation Utility Vehicles"), {
    category: "powersports", subcategory: "Side-by-side", subtype: "Sport",
  });
  assert.deepEqual(schowsImportClassification("farm-garden", "Less than 40 HP Tractors"), {
    category: "farm-garden", subcategory: "Less than 40 HP Tractors",
  });
});

test("Schow’s equipment with visible retail data imports when the page has no product schema", () => {
  const url = "https://www.schows.com/inventory/?/listing/for-sale/255029679";
  const run = reader({
    url,
    heading: "2023 JCB TM320S AGRI",
    category: "Telehandlers",
    locationStreet: "6754 W Overland Drive",
    locationLabel: "6754 W Overland Drive Idaho Falls, Idaho 83402 (Opens in a new tab)",
    priceText: "$175,000",
    structured: [{ "@type": "WebPage" }],
    specs: [
      ["Condition", "Used"],
      ["Hours", "1,400"],
    ],
  });
  const row = run("dealerExtractListingInPage(true)");
  assert.equal(row.city, "Idaho Falls");
  assert.equal(row.state, "ID");
  assert.equal(row.priceCents, 17500000);
  assert.equal(row.dealerCategory, "Telehandlers");
  assert.deepEqual(row.photoUrls, []);
});
