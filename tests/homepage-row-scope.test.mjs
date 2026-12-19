import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import {
  classifiedCategories,
  idahoRegions,
  marketplaceCities,
  usStates,
  isWithinClassifiedRadius,
} from "../src/config/classifieds.ts";
import { contextualHomepageForYou } from "../src/lib/homepage-for-you.ts";
import { allocateHomepageRows } from "../src/lib/homepage-initial-payload.ts";
import { HOMEPAGE_ROW_SIZE } from "../src/lib/homepage-initial-payload.ts";
import { homepageDistanceRow } from "../src/lib/homepage-distance-row.ts";
import { homepageOnlineRows, isGeneralHomepageListing } from "../src/lib/homepage-listing-rows.ts";
import { seasonalThemes } from "../src/lib/seasonal-listings.ts";
import { PUBLIC_PAGE_STALE_MS } from "../src/lib/query-freshness.ts";

const source =
  readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8") +
  readFileSync(new URL("../src/lib/location-search.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile(
  "index.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const nodes = (node) =>
  !node || typeof node !== "object"
    ? []
    : [node, ...React.Children.toArray(node.props?.children).flatMap(nodes)];
function context(extra = {}) {
  const c = vm.createContext({
    React,
    suggestLocations: () => [],
    classifiedCategories,
    idahoRegions,
    marketplaceCities,
    usStates,
    isWithinClassifiedRadius,
    isGeneralHomepageListing,
    homepageDistanceRow,
    homepageOnlineRows,
    seasonalThemes,
    allocateHomepageRows,
    contextualHomepageForYou,
    HOMEPAGE_ROW_SIZE,
    PUBLIC_PAGE_STALE_MS,
    homepageCategoryHighlights: [],
    homeQuery: {},
    homeLeadQuery: {},
    HomeFeed: "HomeFeed",
    HomepageForYouRow: "HomepageForYouRow",
    HomepageListingRow: "HomepageListingRow",
    MarketplaceListingSection: "MarketplaceListingSection",
    ListingPreviewRail: "ListingPreviewRail",
    HomepageInfoBand: "HomepageInfoBand",
    CategoryArtwork: "CategoryArtwork",
    Link: "Link",
    seeAll: "",
    ArrowRight: "ArrowRight",
    ...extra,
  });
  const functions = ["parseLocationSearch", "homeLocation", "Home", "HomeSections"]
    .map((name) =>
      ast.statements
        .find((n) => ts.isFunctionDeclaration(n) && n.name?.text === name)
        .getText(ast)
        .replace(/^export\s+/, ""),
    )
    .join("\n");
  vm.runInContext(
    ts.transpile(functions, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }),
    c,
  );
  return c;
}
const card = (id, categorySlug, details = {}) => ({
  id,
  title: id,
  categorySlug,
  city: "Boise",
  state: "ID",
  priceCents: 5000,
  ...details,
});

test("Fresh local finds accepts general merchandise and rejects every dedicated vertical, even without details", () => {
  for (const category of classifiedCategories.filter(
    (c) =>
      c.group === "classifieds" &&
      !["jobs", "services", "pets", "other-real-estate"].includes(c.slug),
  ))
    assert.equal(isGeneralHomepageListing(card(category.slug, category.slug)), true);
  for (const slug of [
    "jobs",
    "services",
    "pets",
    "other-real-estate",
    ...classifiedCategories.filter((c) => c.group === "motors").map((c) => c.slug),
  ])
    assert.equal(isGeneralHomepageListing(card(slug, slug)), false, slug);
  for (const field of ["vehicle", "home", "job", "service", "pet", "externalMerchandise"])
    assert.equal(isGeneralHomepageListing(card(field, "general", { [field]: {} })), false, field);
});

test("legacy Industrial trucks and tractors stay out of general finds while shop tools remain eligible", () => {
  assert.equal(
    isGeneralHomepageListing(
      card("2009 FREIGHTLINER COLUMBIA 112", "industrial", {
        itemDetails: { itemType: "Heavy Equipment/Tractors" },
        vehicle: null,
      }),
    ),
    false,
  );
  assert.equal(
    isGeneralHomepageListing(
      card("Shop cabinet", "industrial", {
        itemDetails: { itemType: "Shop Tools" },
        vehicle: null,
      }),
    ),
    true,
  );
});

test("dedicated rows fill from statewide saved inventory without jobs displacing Fresh local finds", () => {
  const motors = Array.from({ length: 75 }, (_, i) =>
    card(`vehicle-${i}`, "cars-trucks", {
      city: i % 2 ? "Twin Falls" : "Boise",
      vehicle: { bodyStyle: "SUV" },
    }),
  );
  const jobs = Array.from({ length: 35 }, (_, i) =>
    card(`job-${i}`, "jobs", { job: { employmentType: "Part-time" } }),
  );
  const services = Array.from({ length: 35 }, (_, i) =>
    card(`service-${i}`, "services", {
      city: i % 2 ? "Boise" : "Pocatello",
      service: { subcategory: "Home repair" },
    }),
  );
  const goods = Array.from({ length: 40 }, (_, i) => card(`toy-${i}`, "collectibles"));
  const home = {
    recent: [...jobs, ...services, ...goods],
    motors,
    totalActive: 100,
    onlineMerchandise: [],
  };
  const c = context({
    useSuspenseQuery: () => ({ data: home }),
    useQuery: () => ({ data: { motors: motors.slice(0, HOMEPAGE_ROW_SIZE) } }),
  });
  const rows = nodes(c.HomeSections({ where: c.homeLocation("", undefined, 25) })).filter(
    (n) => n.type === "HomepageListingRow",
  );
  for (const title of [
    "Fresh local finds",
    "New vehicle arrivals",
    "Trucks, SUVs & pickups",
    "Affordable vehicles",
    "Jobs hiring now",
    "Flexible and part-time work",
    "Services for your next project",
    "Home services and repairs",
  ])
    assert.equal(
      rows.find((r) => r.props.title === title).props.listings.length,
      HOMEPAGE_ROW_SIZE,
      title,
    );
  const fresh = rows.find((r) => r.props.title === "Fresh local finds").props;
  assert.ok(fresh.listings.every(isGeneralHomepageListing));
  const around = rows.find((r) => r.props.title === "Around Idaho").props.listings;
  assert.equal(around.length, HOMEPAGE_ROW_SIZE);
  assert.ok(around.every((listing) => !["jobs", "services"].includes(listing.categorySlug)));
  const allIds = rows.flatMap((r) => r.props.listings.map((c) => c.id));
  assert.equal(new Set(allIds).size, allIds.length, "rows keep deduplication");
});

test("homepage omits empty sections and shows available online inventory without the retailer eyebrow", () => {
  const apparel = card("online-shirt", "apparel-accessories", { externalMerchandise: {} });
  const home = { recent: [], motors: [], totalActive: 0, onlineMerchandise: [apparel] };
  const c = context({
    useSuspenseQuery: () => ({ data: home }),
    useQuery: () => ({ data: undefined }),
  });
  const fn = ast.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.name?.text === "HomepageListingRow",
  );
  vm.runInContext(
    ts.transpile(fn.getText(ast).replace("function HomepageListingRow", "function renderRow"), {
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
    }),
    c,
  );
  const visible = nodes(c.HomeSections({ where: c.homeLocation("", undefined, 25) }))
    .filter((n) => n.type === "HomepageListingRow")
    .map((n) => c.renderRow(n.props))
    .filter(Boolean);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].props.title, "Apparel available online");
  assert.equal(visible[0].props.eyebrow, "");
  assert.equal(visible[0].props.children.props.items[0], apparel);
});

function renderedHome(location, point) {
  const headline = ["Cars", "Toys", "Appliances", "Fishing Lures"];
  // Drive the production component's local search inputs without browser APIs.
  const values = [false, headline, false, "chair", "furniture", location, 25, point, false, false];
  let index = 0,
    navigation;
  const c = context({
    useQuery: () => ({ data: { forYouFallback: [card("for-you", "general")] } }),
    useState: (initial) => [values[index++] ?? initial, () => {}],
    useCallback: (fn) => fn,
    useMemo: (compute) => compute(),
    useRef: () => ({ current: null }),
    useEffect: () => {},
    useNavigate: () => (value) => {
      navigation = value;
    },
    headlineOptions: [headline],
    MagnifyingGlass: "MagnifyingGlass",
    Crosshair: "Crosshair",
    MapPin: "MapPin",
    HomeCategoryShortcuts: "HomeCategoryShortcuts",
    HomeLocationSheet: "HomeLocationSheet",
    locationActionClass: "",
    HomeSearchDropdown: "HomeSearchDropdown",
    WebsiteSearch: "WebsiteSearch",
    MarketplaceHero: "MarketplaceHero",
    HomepageFeaturedCategories: "HomepageFeaturedCategories",
    QueryErrorResetBoundary: "QueryErrorResetBoundary",
    HomepageLeadErrorBoundary: "HomepageLeadErrorBoundary",
    HomepageLeadLoading: "HomepageLeadLoading",
    HomepageLeadVehicles: "HomepageLeadVehicles",
    HomepageSections: "HomepageSections",
    Suspense: "Suspense",
    LocationRadiusPicker: "LocationRadiusPicker",
  });
  const tree = c.Home();
  const order = nodes(tree).filter((node) =>
    ["HomepageForYouRow", "QueryErrorResetBoundary", "HomepageSections"].includes(node.type),
  );
  assert.deepEqual(
    order.map((node) => node.type),
    ["HomepageForYouRow", "QueryErrorResetBoundary", "HomepageSections"],
  );
  assert.equal(order[0].props.fallback[0].id, "for-you");
  const vehicleSection = order[1].props.children({ reset() {} });
  assert.ok(nodes(vehicleSection).some((node) => node.type === "HomepageLeadVehicles"));
  const where = nodes(tree).find((n) => n.type === "HomepageSections").props.where;
  nodes(tree)
    .find((n) => n.type === "form")
    .props.onSubmit({ preventDefault() {} });
  return { where, navigation: JSON.parse(JSON.stringify(navigation)) };
}

test("city, ZIP, region and state hero selections stay out of homepage cards and category links", () => {
  for (const selection of ["Twin Falls", "83301", "Magic Valley", "Utah"]) {
    const { where, navigation } = renderedHome(selection);
    assert.equal(where.matchesLocation(card("boise", "general")), true, selection);
    assert.equal(
      where.matchesLocation(card("pocatello", "general", { city: "Pocatello" })),
      true,
      selection,
    );
    assert.equal(where.matchesLocation(card("utah", "general", { state: "UT" })), false);
    assert.deepEqual(JSON.parse(JSON.stringify(where.withLocation({ category: "services" }))), {
      category: "services",
      state: "ID",
    });
    assert.equal(navigation.to, "/browse");
    assert.equal(navigation.search.q, "chair");
    assert.equal(navigation.search.category, "furniture");
  }
  const { navigation } = renderedHome("Twin Falls");
  assert.equal(navigation.search.city, "Twin Falls");
  assert.equal(navigation.search.radiusMiles, 25);
  assert.equal(renderedHome("83301").navigation.search.postalCode, "83301");
  assert.equal(renderedHome("Magic Valley").navigation.search.region, "Magic Valley");
  assert.equal(renderedHome("Utah").navigation.search.state, "UT");
});

test("GPS and map points affect the submitted search, while homepage rows remain statewide", () => {
  const point = { latitude: 42.56, longitude: -114.46, city: "Twin Falls" };
  const { where, navigation } = renderedHome("Twin Falls", point);
  assert.equal(where.matchesLocation(card("boise", "general")), true);
  assert.equal(where.hasLocalArea, false);
  assert.equal(where.feedLocation.latitude, undefined);
  assert.equal(navigation.search.latitude, point.latitude);
  assert.equal(navigation.search.longitude, point.longitude);
  assert.equal(navigation.search.radiusMiles, 25);
});

test("vehicle rows reject cheap parts and unknown prices without removing parts from the general feed", () => {
  const parts = [
    card("3 Hose Reel Cabinets", "auto-parts", { priceCents: 30000 }),
    card("Frame Mounted Storage Box", "auto-parts", { priceCents: 30000 }),
    card("2 Thermaflow Oil Reservoir and Coolers", "auto-parts", { priceCents: 50000 }),
    card("Cable Winch", "auto-parts", { priceCents: 70000 }),
    card("Truck toolbox", "auto-parts", { priceCents: 10000, vehicle: { bodyStyle: "Truck" } }),
  ];
  const mistagged = [
    "Thule Roof Box",
    "Nordic Trac Elite900",
    "Tool box for Truck Bed",
    "New 22.5 TRUCK TIRES",
  ].map((title) => card(title, "cars-trucks", { priceCents: 45000 }));
  const cars = Array.from({ length: 24 }, (_, i) =>
    card(`car-${i}`, "cars-trucks", {
      priceCents: (i + 1) * 100000,
      vehicle: { bodyStyle: "SUV" },
    }),
  );
  const unpriced = card("dealerfeed-unpriced", "cars-trucks", { priceCents: 0 });
  const home = {
    motors: [...mistagged, ...parts, ...cars, unpriced],
    recent: parts,
    onlineMerchandise: [],
    totalActive: 30,
  };
  const rows = allocateHomepageRows(
    home,
    { motors: [...mistagged, ...cars.slice(0, 4)] },
    { rowSize: 4 },
  );
  for (const row of [rows.vehicleListings, rows.truckListings, rows.valueVehicleListings]) {
    assert.equal(row.length, 4);
    assert.ok(row.every((c) => c.categorySlug !== "auto-parts" && !mistagged.includes(c)));
  }
  assert.ok(rows.valueVehicleListings.every((c) => c.priceCents > 0));
  const alreadyShown = new Set(
    [
      ...cars.slice(0, 4),
      ...rows.fartherAwayListings,
      ...rows.vehicleListings,
      ...rows.truckListings,
    ].map((c) => c.id),
  );
  assert.deepEqual(
    rows.valueVehicleListings.map((c) => c.id),
    cars
      .filter((c) => !alreadyShown.has(c.id))
      .slice(0, 4)
      .map((c) => c.id),
  );
  for (const part of parts)
    assert.ok(
      [...rows.localSellerPicks, ...rows.fartherAwayListings, ...rows.feedStart].some(
        (c) => c.id === part.id,
      ),
    );
});
