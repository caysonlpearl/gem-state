import assert from "node:assert/strict";
import { test } from "node:test";
import { rankProductBeforeAccessories } from "../src/lib/best-match-product-intent.ts";
import { bestMatchIntent, rankBestMatch, supportsBestMatch } from "../src/lib/best-match.ts";
import { bestMatchStructuredFilter, bestMatchTextFilter } from "../src/lib/best-match.server.ts";
import { matchesLandingCard } from "../src/lib/landing-card-pool.ts";
import { inputFromSearch, parseBrowseSearch } from "../src/lib/browse-search.ts";
import { mobileSearchInput } from "../src/lib/mobile-search.ts";
import { mobileCachedSearch } from "../src/lib/mobile-catalog.ts";

const now = Date.parse("2026-12-21T00:00:00Z");

function listing(id, title, properties = {}) {
  return {
    id,
    title,
    categorySlug: "furniture",
    city: "Boise",
    state: "ID",
    createdAt: "2026-12-18T00:00:00Z",
    priceCents: 10_000,
    imageUrl: "/photo.jpg",
    isFeatured: false,
    vehicle: null,
    ...properties,
  };
}

function motor(id, title, fields = {}, properties = {}) {
  return listing(id, title, {
    categorySlug: "cars-trucks",
    priceCents: 2_000_000,
    vehicle: { make: "Subaru", model: "Outback", year: 2021, mileage: 53_000, ...fields },
    ...properties,
  });
}

function home(id, title, fields = {}, properties = {}) {
  return listing(id, title, {
    categorySlug: "other-real-estate",
    priceCents: 152_500,
    home: { mode: "rent", bedrooms: 2, bathrooms: 1, propertyType: "Apartment", ...fields },
    ...properties,
  });
}

const newer = { createdAt: "2026-12-20T00:00:00Z" };
const benchmark = [
  {
    domain: "Vehicles",
    query: { category: "cars-trucks", q: "2021 Subaru Outback", state: "ID", priceMax: 25_000 },
    cards: [
      [motor("v1", "2021 Subaru Outback replacement manual", { year: 2018 }, newer), 1],
      [motor("v2", "Outback Limited wagon - Subaru", {}, { createdAt: "2026-12-15T00:00:00Z" }), 3],
      [motor("v3", "2021 Subaru Outback Premium"), 3],
      [motor("v4", "2021 Subaru Forester", { model: "Forester" }), 0, "Trade your Subaru Outback."],
      [motor("v5", "2021 Subaru Outback", {}, { state: "UT" }), 0],
      [motor("v6", "2021 Subaru Outback", {}, { priceCents: 3_000_000 }), 0],
    ],
  },
  {
    domain: "Vehicles",
    query: { category: "cars-trucks", q: "Toyota RAV4 Hybrid", state: "ID", mileageMax: 65_000 },
    cards: [
      [motor("r1", "Toyota RAV4 Hybrid brochure", { make: "Toyota", model: "Corolla" }, newer), 0],
      [motor("r2", "2022 RAV-4 XSE", { make: "Toyota", model: "RAV4", trim: "Hybrid XSE" }), 3],
      [
        motor("r3", "Toyota RAV4 Hybrid Limited", {
          make: "Toyota",
          model: "RAV4",
          trim: "Hybrid Limited",
        }),
        3,
      ],
      [motor("r4", "Toyota RAV4 Hybrid LE", { make: "Toyota", model: "RAV4", mileage: 91_000 }), 0],
    ],
  },
  {
    domain: "Homes",
    query: {
      category: "other-real-estate",
      q: "2 bedroom",
      homeTab: "rent",
      state: "ID",
      priceMax: 1_800,
    },
    cards: [
      [home("h1", "2 bedroom plans available", { bedrooms: 3 }, newer), 0],
      [home("h2", "1100 Main Street, Apt 2", {}), 3],
      [home("h3", "Updated 2br apartment", {}), 3],
      [home("h4", "2 bedroom home for sale", { mode: "buy" }), 0],
      [home("h5", "2 bedroom upstairs apartment", {}, { priceCents: 195_000 }), 0],
      [home("h6", "2 bedroom lease", {}, { state: "UT" }), 0],
    ],
  },
  {
    domain: "Homes",
    query: {
      category: "other-real-estate",
      q: "3br condo",
      homeTab: "buy",
      state: "ID",
      priceMax: 450_000,
    },
    cards: [
      [
        home(
          "s1",
          "3br condo floorplan next door",
          { mode: "buy", propertyType: "Condo", bedrooms: 1 },
          { ...newer, priceCents: 36_000_000 },
        ),
        0,
      ],
      [
        home(
          "s2",
          "1480 Alder Lane Unit 203",
          { mode: "buy", propertyType: "Condominium", bedrooms: 3 },
          { priceCents: 39_000_000 },
        ),
        3,
      ],
      [
        home(
          "s3",
          "Three levels, 3 bedroom condo",
          { mode: "buy", propertyType: "Condo", bedrooms: 3 },
          { priceCents: 42_000_000 },
        ),
        3,
      ],
      [home("s4", "3br condo rental", { mode: "rent", propertyType: "Condo", bedrooms: 3 }), 0],
    ],
  },
  {
    domain: "General items",
    query: { q: "desk", state: "ID", priceMax: 150 },
    cards: [
      [
        listing("i1", "Lamps, table lamps and desk lamps", {
          ...newer,
          categorySlug: "home-garden",
        }),
        0,
      ],
      [listing("i2", "Compact writing table"), 3],
      [listing("i3", "Modern glass-top computer desk"), 3],
      [listing("i4", "HP desk jet printer", { ...newer, categorySlug: "electronics" }), 0],
      [listing("i5", "Standing desk", { priceCents: 19_000 }), 0],
    ],
  },
  {
    domain: "General items",
    query: { q: "couch", state: "ID", priceMax: 500 },
    cards: [
      [listing("c1", "New couch cover", newer), 0],
      [listing("c2", "Large sectional sofa with washable cover"), 3],
      [listing("c3", "Blue three-seat couch"), 3],
      [listing("c4", "Wood sofa table or entry way table", newer), 0],
      [listing("c5", "Couch", { city: "Spokane", state: "WA" }), 0],
    ],
  },
];

const orders = ["newest", "rules", "best_match"];

function ndcg(results, grades, depth = 5) {
  const discount = (grade, index) => (2 ** grade - 1) / Math.log2(2 + index);
  const dcg = (values) =>
    values.slice(0, depth).reduce((sum, grade, i) => sum + discount(grade, i), 0);
  return (
    dcg(results.map((card) => grades.get(card.id) ?? 0)) /
    dcg([...grades.values()].sort((a, b) => b - a))
  );
}

test("ranking release benchmark beats Newest and rules for each marketplace domain", (t) => {
  const rows = [];
  for (const { domain, query, cards } of benchmark) {
    const grades = new Map(cards.map(([card, grade]) => [card.id, grade]));
    const descriptions = new Map(cards.map(([card, , description]) => [card.id, description]));
    const eligible = cards
      .map(([card]) => card)
      .filter((card) => matchesLandingCard(card, { ...query, q: undefined }));
    const phrase = query.q.toLowerCase();
    const results = {
      newest: eligible
        .filter((card) =>
          `${card.title} ${descriptions.get(card.id) ?? ""}`.toLowerCase().includes(phrase),
        )
        .sort(
          (a, b) =>
            Number(b.isFeatured) - Number(a.isFeatured) ||
            Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
            a.id.localeCompare(b.id),
        ),
      ...Object.fromEntries(
        ["rules", "best_match"].map((order) => [
          order,
          rankBestMatch(eligible, query, { order, now, description: (id) => descriptions.get(id) }),
        ]),
      ),
    };
    assert.ok(results.best_match.every((card) => eligible.includes(card)));
    assert.equal(
      results.best_match.filter((card) => grades.get(card.id) === 3).length,
      [...grades.values()].filter((grade) => grade === 3).length,
    );
    rows.push({
      domain,
      ...Object.fromEntries(orders.map((order) => [order, ndcg(results[order], grades)])),
    });
  }
  for (const domain of new Set(rows.map((row) => row.domain))) {
    const domainRows = rows.filter((row) => row.domain === domain);
    const mean = (order) =>
      domainRows.reduce((sum, row) => sum + row[order], 0) / domainRows.length;
    t.diagnostic(
      `${domain} nDCG@5 ${orders.map((order) => `${order} ${mean(order).toFixed(3)}`).join(", ")}`,
    );
    assert.ok(mean("best_match") > mean("newest"), `${domain} must improve on Newest`);
    assert.ok(mean("best_match") > mean("rules"), `${domain} must improve on the rules baseline`);
  }
});

test("native and web use the same sort and protect title-only, geographic and housing filters", () => {
  const input = mobileSearchInput(
    new URLSearchParams(
      "q=2br&category=other-real-estate&homeTab=rent&state=ID&bedrooms=2&priceMax=1800&sort=best_match",
    ),
  );
  assert.equal(input.sort, "best_match");
  assert.equal(input.homeBedroomsMin, 2);
  assert.equal(input.priceMax, 1800);
  const matches = mobileCachedSearch(
    {
      sections: {
        homes: {
          updatedAt: now,
          cards: [
            home("a", "129 Oak Street"),
            home("b", "Two bedroom lease", {}, { state: "UT" }),
            home("c", "1-bedroom apartment with 2 baths", { bedrooms: 1, bathrooms: 2 }),
            home("d", "New 2-bedroom home for sale", { mode: "buy" }),
          ],
        },
      },
    },
    input,
    now,
  );
  assert.deepEqual(
    matches.listings.map(({ id }) => id),
    ["a"],
  );
  assert.deepEqual(rankBestMatch(matches.listings, { ...input, searchDescriptions: false }), []);
});

test("home thresholds from numeric website URLs survive sorting", () => {
  const url = {
    category: "other-real-estate",
    homeTab: "rent",
    bedrooms: 2,
    bathrooms: 1.5,
    homeSquareFeet: 800,
    homeAcres: 0.5,
  };
  for (const sort of ["best_match", "newest"]) {
    const input = inputFromSearch(parseBrowseSearch({ ...url, sort }));
    assert.equal(input.sort, sort);
    assert.equal(input.homeBedroomsMin, 2);
    assert.equal(input.homeBathroomsMin, 1.5);
    assert.equal(input.homeSquareFeetMin, 800);
    assert.equal(input.homeAcresMin, 0.5);
  }
});

test("query planner emits bounded token logic and structured room and vehicle reads", () => {
  assert.deepEqual(bestMatchIntent("2br & 1 bathroom").terms, ["2 br", "1 bathroom"]);
  assert.equal(
    bestMatchStructuredFilter({ category: "other-real-estate", q: "2br" }),
    "home_bedrooms.eq.2",
  );
  assert.match(
    bestMatchStructuredFilter({ category: "cars-trucks", q: "Subaru 2021 Outback" }),
    /vehicle_year\.eq\.2021/,
  );
  assert.match(bestMatchTextFilter("solid wood desk", true), /^and\(/);
  assert.doesNotMatch(bestMatchTextFilter("desk", false), /description/);
  assert.equal(bestMatchTextFilter("...%_", true), undefined);
  assert.equal(supportsBestMatch({ category: "jobs" }), false);
  assert.equal(supportsBestMatch({ sellerSlug: "a-shop" }), false);
});

test("ranks nearby results, deduplicates stable identities and keeps different units", () => {
  const boise = motor("a", "Subaru Outback", { vin: "4S4BTACC0M3123456" });
  const duplicate = motor(
    "b",
    "Subaru Outback",
    { vin: "4S4BTACC0M3123456" },
    { city: "Meridian" },
  );
  const farther = motor("c", "Subaru Outback", {}, { ...newer, city: "Idaho Falls" });
  const search = {
    category: "cars-trucks",
    q: "Subaru Outback",
    city: "Boise",
    state: "ID",
    radiusMiles: 500,
  };
  assert.deepEqual(
    rankBestMatch([farther, duplicate, boise, boise], search, { now }).map((card) => card.id),
    ["a", "c"],
  );
  assert.deepEqual(
    rankBestMatch([boise, farther, duplicate], search, { now }).map((card) => card.id),
    ["a", "c"],
  );

  const first = home("h1", "789 Oak Apt 1", {}, { externalHome: { address: "789 Oak Apt 1" } });
  const second = home("h2", "789 Oak Apt 2", {}, { externalHome: { address: "789 Oak Apt 2" } });
  const copy = home("h3", "789 Oak, Apt 1", {}, { externalHome: { address: "789 Oak, Apt 1" } });
  assert.equal(rankBestMatch([first, second, copy], { homeTab: "rent" }, { now }).length, 2);
  const redacted = ["h4", "h5"].map((id) =>
    home(id, "(undisclosed Address)", {}, { externalHome: { address: "(undisclosed Address)" } }),
  );
  assert.equal(rankBestMatch(redacted, { homeTab: "rent" }, { now }).length, 2);
});

test("Best Match puts computers before their bags while retaining accessory search results", () => {
  const bag = listing("bag", "Laptop Backpack Canvas Bag", {
    ...newer,
    categorySlug: "apparel-accessories",
  });
  const computer = listing("computer", "Dell laptop with a charger and laptop bag", {
    categorySlug: "electronics",
  });
  const other = listing("other", "Dell notebook PC", { categorySlug: "electronics" });
  const sleeve = listing("sleeve", "Deluxe laptop sleeve", newer);
  const noPriceMatch = listing("outside-budget", "Laptop", { priceCents: 50_000 });
  const input = { q: "laptop", state: "ID", priceMax: 400 };
  const inScope = [bag, computer, other, sleeve, noPriceMatch].filter((card) =>
    matchesLandingCard(card, { ...input, q: undefined }),
  );
  const match = rankBestMatch(inScope, input, {
    now,
    description: (id) => (id === "other" ? "Windows laptop, recently serviced." : undefined),
  });
  assert.deepEqual(
    match.map(({ id }) => id),
    ["computer", "other", "bag", "sleeve"],
  );
  assert.deepEqual(rankProductBeforeAccessories([bag, computer], "laptop bag"), [bag, computer]);
  assert.deepEqual(rankProductBeforeAccessories([computer, bag], "bag for laptop"), [
    computer,
    bag,
  ]);
  assert.deepEqual(
    rankBestMatch([bag, sleeve], input, { now }).map(({ id }) => id),
    ["bag", "sleeve"],
  );
});

test("product and accessory phrases work across electronics, tools and local items", () => {
  const examples = [
    ["iPhone", "iPhone 15 Plus Case", "iPhone 13 + Cases & Apple Charger"],
    ["camera", "Amvona XL backpack camera bag", "Digital Camera with waterproof housing"],
    ["Xbox", "Xbox games", "Xbox 360 Kinect Bundle"],
    ["printer", "High quality photo paper for printer", "Epson printer/scanner"],
    ["stroller", "Stroller travel bag", "Graco Modes Stroller"],
    ["drill", "Dewalt drill bits", "Dewalt drill, with new battery"],
    ["guitar", "Guitar straps", "Acoustic guitar with padded gig bag"],
  ];
  for (const [q, relatedTitle, productTitle] of examples) {
    const match = rankBestMatch(
      [listing("accessory", relatedTitle, newer), listing("product", productTitle)],
      { q },
      { now },
    );
    assert.equal(match.length, 2, q);
    assert.equal(match[0].id, "product", q);
  }
});
