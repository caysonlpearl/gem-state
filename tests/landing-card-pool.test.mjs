import { varietyOfPets } from "../src/lib/pet-showcase.ts";
import { mixPetSpecies } from "../src/lib/pet-mix.ts";
import {
  classifiedsShowcase,
  isAllItemsOverview,
  prepareAllItemsOverview,
  varietyOf,
} from "../src/lib/classified-overview.ts";
import { selectDiscoveryCards } from "../src/lib/discovery-ranking.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  landingCards,
  landingPreviewCards,
  matchesLandingCard,
} from "../src/lib/landing-card-pool.ts";

import { LISTING_PREVIEW_LIMIT } from "../src/lib/listing-preview.ts";
import { MAX_CLASSIFIEDS_WEB_PAGE } from "../src/lib/classifieds-pagination.ts";
import { classifiedShowcaseRows } from "../src/config/landing-preview-rows.ts";

const previewComponents = {
  varietyOf,
  classifiedsShowcase,
  LISTING_PREVIEW_LIMIT,
  categoryPreviewAction: "",
  landingPreviewCards,
  MarketplaceListingSection: ({ title, action, children }) =>
    React.createElement("section", null, React.createElement("h2", null, title), action, children),
  ListingPreviewRail: ({ label, items, renderCard }) =>
    React.createElement("div", { "aria-label": label }, ...items.map(renderCard)),
};

const card = (id, extra = {}) => ({
  id,
  title: id,
  categorySlug: "cars-trucks",
  city: "Boise",
  state: "ID",
  priceCents: 1000000,
  createdAt: "2026-10-31T00:00:00Z",
  isFeatured: false,
  vehicle: null,
  ...extra,
});
const source = readFileSync(new URL("../src/routes/browse.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile(
  "browse.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
function declaration(name) {
  const node = ast.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === name);
  assert.ok(node, name);
  return node.getText(ast);
}
const compile = (text) =>
  ts.transpile(text, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });

test("every landing page awaits its shared saved pool; results never add a landing request", async () => {
  let loader;
  function visit(node) {
    if (ts.isPropertyAssignment(node) && node.name.getText(ast) === "loader")
      loader = node.initializer.getText(ast);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  const context = vm.createContext({
    varietyOfPets,
    mixPetSpecies,
    isMotorsCategory: (category) => ["cars-trucks", "motorcycles"].includes(category),
    classifiedQuery: (input) => ({ queryKey: ["browse"], input }),
    latestListingsInput: (input) => input,
    landingHomeQuery: { queryKey: ["classifieds-landing-cache"] },
    allItemsOverviewQuery: { queryKey: ["classifieds-all-items-overview"] },
    isAllItemsOverview,
    petLandingQuery: { queryKey: ["pet-landing-inventory"] },
    isOutOfRangePage: () => false,
    MAX_CLASSIFIEDS_WEB_PAGE,
  });

  test("a failed optional cache read falls back without poisoning the main homepage cache", async () => {
    const declaration = ast.statements
      .filter(ts.isVariableStatement)
      .flatMap((s) => s.declarationList.declarations)
      .find((d) => d.name.getText(ast) === "landingHomeQuery");
    const context = vm.createContext({
      mixPetSpecies,
      queryOptions: (options) => options,
      getClassifiedsLandingHome: async () => {
        throw new Error("Temporary CDN failure");
      },
    });
    vm.runInContext(compile(`const options = ${declaration.initializer.getText(ast)};`), context);
    assert.equal(await vm.runInContext("options.queryFn()", context), null);
    assert.equal(vm.runInContext("options.queryKey[0]", context), "classifieds-landing-cache");
    assert.equal(vm.runInContext("options.staleTime({ state: { data: null } })", context), 5000);
  });
  vm.runInContext(compile(`${declaration("isLandingPage")}\nconst load = ${loader};`), context);
  const overviewCalls = [];
  context.args = {
    deps: { allCategories: true },
    context: {
      queryClient: {
        ensureQueryData: async (options) => {
          overviewCalls.push(options.queryKey[0]);
          return { total: 24 };
        },
      },
    },
  };
  assert.deepEqual(JSON.parse(JSON.stringify(await vm.runInContext("load(args)", context))), {
    total: 24,
    overview: true,
  });
  assert.deepEqual(overviewCalls, ["classifieds-all-items-overview"]);
  for (const search of [
    { group: "motors" },
    ...["other-real-estate", "jobs", "services", "pets", "firearms"].map((category) => ({
      category,
    })),
  ]) {
    const calls = [];
    let release;
    let ready = false;
    context.args = {
      deps: search,
      context: {
        queryClient: {
          ensureQueryData: (options) => {
            calls.push(options.queryKey[0]);
            return options.queryKey[0] === "classifieds-landing-cache"
              ? new Promise((resolve) => {
                  release = resolve;
                })
              : Promise.resolve({ total: 3, pageSize: 24 });
          },
        },
      },
    };
    const pending = vm.runInContext("load(args)", context).then(() => {
      ready = true;
    });
    await new Promise(setImmediate);
    assert.equal(ready, false, JSON.stringify(search));
    assert.deepEqual(calls, [
      "browse",
      "classifieds-landing-cache",
      ...(search.category === "pets" ? ["pet-landing-inventory"] : []),
    ]);
    release({ recent: [] });
    await pending;
    assert.equal(ready, true);
  }
  for (const search of [
    { group: "motors", vehicleMode: "results" },
    { category: "jobs", jobMode: "results" },
    { category: "services", serviceMode: "results" },
    { category: "other-real-estate", homeMode: "results" },
    { category: "pets", petMode: "results" },
    { category: "firearms", firearmMode: "results" },
    { category: "jobs", page: 2 },
  ]) {
    context.search = search;
    assert.equal(vm.runInContext("isLandingPage(search)", context), false);
  }
});

test("vehicle rows keep geographic, body, fuel, age, price, and strict unknown-value filters", () => {
  const truck = card("truck", {
    vehicle: { bodyStyle: "Pickup", year: 2024, drivetrain: "4WD", fuelType: "Hybrid" },
  });
  assert.equal(
    matchesLandingCard(truck, {
      group: "motors",
      state: "ID",
      bodyStyle: "SUV||Truck",
      yearMin: 2022,
      priceMax: 20000,
      drivetrain: "AWD||4WD",
      fuelType: "Hybrid||Electric",
    }),
    true,
  );
  assert.equal(matchesLandingCard(truck, { state: "UT" }), false);
  assert.equal(matchesLandingCard(truck, { bodyStyle: "Minivan" }), false);
  assert.equal(matchesLandingCard(card("unknown"), { yearMax: 1995 }), false);
  assert.equal(matchesLandingCard(truck, { fulfillment: "shipping" }), false);
});

test("jobs, services, pets, homes and item-detail rows use their own normalized fields", () => {
  assert.equal(
    matchesLandingCard(
      card("job", {
        categorySlug: "jobs",
        job: {
          category: "Healthcare",
          employmentType: "Part-time",
          employerName: "Clinic",
          jobSummary: "Remote",
        },
      }),
      { category: "jobs", jobCategory: "Healthcare", jobEmploymentType: "Part-time", q: "remote" },
    ),
    true,
  );
  const service = card("service", {
    categorySlug: "services",
    service: { subcategory: "General Contractors" },
    directory: { trades: ["Plumbers", "Handyman"] },
  });
  assert.equal(
    matchesLandingCard(service, { category: "services", serviceSubcategory: "Plumbers" }),
    true,
  );
  assert.equal(matchesLandingCard(service, { serviceSubcategory: "Electricians" }), false);
  const pet = card("pet", {
    categorySlug: "pets",
    pet: { subcategory: "cats", placementType: "adoption" },
  });
  assert.equal(
    matchesLandingCard(pet, {
      category: "pets",
      petSubcategory: "cats",
      petPlacementType: "adoption",
    }),
    true,
  );
  assert.equal(matchesLandingCard(pet, { petSubcategory: "dogs" }), false);
  const home = card("home", {
    categorySlug: "other-real-estate",
    home: { mode: "rent", propertyType: "Apartment", bedrooms: 3, pets: "Cats allowed" },
  });
  assert.equal(
    matchesLandingCard(home, {
      category: "other-real-estate",
      homeTab: "rent",
      homePropertyType: "Apartment",
      homeBedroomsMin: 3,
      homePetsPolicy: "Cats",
    }),
    true,
  );
  assert.equal(matchesLandingCard(home, { homeTab: "buy", category: "other-real-estate" }), false);
  assert.equal(
    matchesLandingCard(card("item", { itemDetails: { itemType: "Example" } }), {
      itemDetailKey: "itemType",
      itemDetailValue: "Example",
    }),
    true,
  );
});

test("saved pools deduplicate, prefer fresh primary cards, and sort prices without treating unknown prices as free", () => {
  const first = card("old", { priceCents: 20000 });
  const updated = { ...first, priceCents: 10000 };
  const result = landingCards(
    [
      first,
      card("unknown", { externalVehicle: { sourceKind: "dealer" }, priceCents: 0 }),
      card("free", { priceCents: 0 }),
      updated,
    ],
    { sort: "price_low" },
  );
  assert.deepEqual(
    result.map((c) => c.id),
    ["free", "old", "unknown"],
  );
  assert.equal(result[1].priceCents, 10000);
});

test("landing rows render real cards on the server without scroll observers or per-row searches", () => {
  const pool = Array.from({ length: 24 }, (_, index) =>
    card(`car-${index}`, { vehicle: { bodyStyle: "SUV", year: 2024 } }),
  );
  const context = vm.createContext({
    varietyOfPets,
    mixPetSpecies,
    React,
    selectDiscoveryCards,
    URL,
    useSuspenseQuery: () => ({ data: { recent: [], motors: pool } }),
    landingHomeQuery: {},
    landingCards,
    inputFromSearch: (s) => s,
    ListingCard: ({ listing }) =>
      React.createElement("article", { "data-id": listing.id }, listing.title),
    ...previewComponents,
    ArrowRight: () => null,
  });
  vm.runInContext(
    compile(
      `${declaration("CategoryListingPreview")}\n${declaration("BrowseShowcaseView")}\n${declaration("HomepageShowcaseRows")}`,
    ),
    context,
  );
  const html = renderToStaticMarkup(
    React.createElement(context.HomepageShowcaseRows, {
      baseSearch: { group: "motors" },
      topListings: pool.slice(0, 4),
      rows: [
        {
          title: "Adventure-ready rides",
          href: "/browse?group=motors&bodyStyle=SUV",
          action: "Browse",
        },
        { title: "Lowest prices", href: "/browse?group=motors&sort=price_low", action: "Browse" },
        {
          title: "No electric stock",
          href: "/browse?group=motors&fuelType=Electric",
          action: "Browse",
        },
      ],
    }),
  );
  assert.equal((html.match(/<article/g) ?? []).length, 30);
  assert.doesNotMatch(html, /Loading|No electric stock/);
  assert.doesNotMatch(
    declaration("HomepageShowcaseRows"),
    /IntersectionObserver|browseClassifieds|enabled: visible|useQuery\(/,
  );
});

test("mixed previews omit jobs and services and use the actual category for clothing", () => {
  const cards = [
    card("job", { categorySlug: "jobs" }),
    card("service", { categorySlug: "services" }),
    card("Boots", { categorySlug: "apparel-accessories" }),
    card("Garden Cart", { categorySlug: "farm-garden" }),
  ];
  const matchedIds = (search) => landingPreviewCards(cards, search).map((listing) => listing.id);
  assert.deepEqual(matchedIds({}), ["Boots", "Garden Cart"]);
  assert.deepEqual(matchedIds({ category: "jobs" }), ["job"]);
  assert.deepEqual(matchedIds({ category: "services" }), ["service"]);
  for (const [title, expected] of [
    ["Clothing & accessories", "Boots"],
    ["Farm & garden finds", "Garden Cart"],
  ]) {
    const row = classifiedShowcaseRows.find((row) => row.title === title);
    const search = Object.fromEntries(new URL(row.href, "https://onbluebird.com").searchParams);
    assert.deepEqual(matchedIds(search), [expected]);
  }
});

test("navigation retains the current page instead of replacing it with a loading skeleton", () => {
  const router = readFileSync(new URL("../src/router.tsx", import.meta.url), "utf8");
  const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(router, /defaultPendingComponent|Loading page/);
  assert.match(root, /role="progressbar"/);
});

test("category lead previews can select older Idaho sellers beyond a refreshed first page without mixing categories", () => {
  const firstPage = Array.from({ length: 48 }, (_, i) =>
    card(`batch-${i}`, { discoverySellerKey: "dealer-a" }),
  );
  const older = [
    card("older-b", { discoverySellerKey: "dealer-b" }),
    card("older-c", { discoverySellerKey: "dealer-c" }),
    card("older-d", { discoverySellerKey: "dealer-d" }),
  ];
  const foreign = card("foreign", { state: "UT", discoverySellerKey: "ut" });
  const wrong = card("wrong-category", {
    categorySlug: "jobs",
    job: { employerName: "Other" },
    discoverySellerKey: "other",
  });
  const context = vm.createContext({
    varietyOfPets,
    mixPetSpecies,
    React,
    URL,
    selectDiscoveryCards,
    landingCards,
    inputFromSearch: (s) => s,
    useSuspenseQuery: () => ({ data: { recent: [wrong], motors: [...older, foreign] } }),
    landingHomeQuery: {},
    ListingCard: ({ listing }) =>
      React.createElement("article", { "data-id": listing.id }, listing.title),
    Link: ({ children }) => React.createElement("a", null, children),
    ArrowRight: () => null,
    ...previewComponents,
  });
  vm.runInContext(
    compile(
      `${declaration("CategoryListingPreview")}\n${declaration("LandingListingsShowcase")}`,
    ),
    context,
  );
  const html = renderToStaticMarkup(
    React.createElement(context.LandingListingsShowcase, {
      title: "Latest",
      action: "Browse",
      browseSearch: { category: "cars-trucks" },
      listings: firstPage,
    }),
  );
  for (const item of older) assert.ok(html.includes(`data-id="${item.id}"`));
  assert.ok(!html.includes('data-id="foreign"') && !html.includes('data-id="wrong-category"'));
});

test("generic vehicle discovery excludes parts while the dedicated Auto Parts category retains them", () => {
  const part = card("Truck toolbox", { categorySlug: "auto-parts", priceCents: 10000 });
  const car = card("Whole car", {
    categorySlug: "cars-trucks",
    priceCents: 1000000,
    vehicle: { make: "Ford" },
  });
  assert.deepEqual(
    landingCards([part, car], { group: "motors", sort: "price_low" }).map((c) => c.id),
    [car.id],
  );
  assert.deepEqual(
    landingCards([part, car], { category: "auto-parts" }).map((c) => c.id),
    [part.id],
  );
});

test("new query cards take precedence over older copies in the saved discovery pool", () => {
  const current = card("same-listing", {
    title: "Current listing details",
    discoverySellerKey: "seller",
  });
  const stale = { ...current, title: "Old cached details" };
  const context = vm.createContext({
    varietyOfPets,
    mixPetSpecies,
    React,
    URL,
    selectDiscoveryCards,
    landingCards,
    inputFromSearch: (s) => s,
    useSuspenseQuery: () => ({ data: { recent: [], motors: [stale] } }),
    landingHomeQuery: {},
    ListingCard: ({ listing }) => React.createElement("article", null, listing.title),
    Link: ({ children }) => React.createElement("a", null, children),
    ArrowRight: () => null,
    ...previewComponents,
  });
  vm.runInContext(
    compile(
      `${declaration("CategoryListingPreview")}\n${declaration("LandingListingsShowcase")}`,
    ),
    context,
  );
  const html = renderToStaticMarkup(
    React.createElement(context.LandingListingsShowcase, {
      title: "Latest",
      action: "Browse",
      browseSearch: { category: "cars-trucks" },
      listings: [current],
    }),
  );
  assert.ok(html.includes("Current listing details"));
  assert.ok(!html.includes("Old cached details"));
});

test("the All Items overview returns rendered rails without sending the whole saved pool", () => {
  const recent = Array.from({ length: 300 }, (_, i) =>
    card(`Furniture ${i}`, {
      categorySlug: "general",
      createdAt: new Date(Date.UTC(2026, 11, 20, 0, i)).toISOString(),
      state: "ID",
    }),
  );
  const overview = prepareAllItemsOverview({ recent, motors: [], totalActive: 400, categoryCounts: {} });
  assert.equal(overview.total, 400);
  assert.equal("recent" in overview, false);
  const rows = [...overview.generalRows, ...overview.showcaseRows];
  assert(rows.some((row) => row.listings.length));
  assert(rows.every((row) => row.listings.length <= LISTING_PREVIEW_LIMIT));
  assert.equal(isAllItemsOverview({ allCategories: true, sort: "price_low" }), false);
  assert.equal(isAllItemsOverview({ allCategories: true, q: "chair" }), false);
  assert.equal(prepareAllItemsOverview({ recent: [], motors: [], totalActive: 0, categoryCounts: {} }), null);
});
