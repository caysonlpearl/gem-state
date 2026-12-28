import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { browseSitemapPaths } from "../src/lib/browse-sitemap.ts";
import { vehicleLandingReferences } from "../src/lib/vehicle-sitemap.ts";
import { parseBrowseSearch } from "../src/lib/browse-search.ts";
import { isIndexablePlaceInventory, canonicalPagePath } from "../src/lib/seo-policy.ts";

const card = (id, createdAt = "2026-10-30T00:00:00Z") => ({
  id, createdAt, city: "Boise", state: "ID", region: "Treasure Valley",
  vehicle: { make: "Toyota", model: "Tacoma" },
});
test("cached vehicles preserve geography and taxonomy without generating seller records", () => {
  assert.deepEqual(vehicleLandingReferences([card("marketcheck-dealer-1")]), [{
    id: "marketcheck-dealer-1",
    createdAt: "2026-10-30T00:00:00Z",
    categorySlug: "cars-trucks",
    details: { city: "Boise", state: "ID", region: "Treasure Valley", vehicle_make: "Toyota", vehicle_model: "Tacoma" },
  }]);
});
test("duplicates and undated inventory cannot inflate landing eligibility", () => {
  assert.equal(vehicleLandingReferences([card("one"), card("one"), card("bad", "invalid")]).length, 1);
});
test("provider inventory keeps the five-listing and thirty-day gates", () => {
  const now = Date.parse("2026-11-01T00:00:00Z");
  const refs = vehicleLandingReferences(Array.from({length:5}, (_,i) => card(String(i))));
  assert.equal(isIndexablePlaceInventory(refs.length, refs[0].createdAt, now), true);
  assert.equal(isIndexablePlaceInventory(refs.length - 1, refs[0].createdAt, now), false);
  assert.equal(isIndexablePlaceInventory(refs.length, "2026-09-01T00:00:00Z", now), false);
});
test("direct inventory categories are retained rather than counted as cars and trucks", () => {
  const categories = ["cars-trucks", "rvs-campers", "trailers", "motorcycles", "powersports"];
  const refs = vehicleLandingReferences(categories.map((categorySlug, i) => ({
    ...card(String(i)), categorySlug,
  })));
  assert.deepEqual(refs.map((ref) => ref.categorySlug), categories);
});
test("sitemap includes regional cached vehicles, all published direct categories, and fresh rescue profiles", () => {
  const source = readFileSync(new URL("../src/routes/sitemap[.]xml.ts", import.meta.url), "utf8");
  assert.match(source, /isUncategorizedPlaceHub/);
  assert.match(source, /Directory businesses are not part of uncategorized city\/region hubs/);
  assert.match(source, /dealerFeedCards\(\{\}\)/);
  assert.match(source, /cachedRegionalMarketCheckCards\(\)/);
  const cache = readFileSync(new URL("../src/lib/marketcheck.server.ts", import.meta.url), "utf8");
  assert.match(cache, /marketplaceStateCodes\s*\.slice\(offset, offset \+ 2\)/);
  assert.match(cache, /marketCheckCards\(\s*\{ category: "cars-trucks", state \},\s*\{ cacheOnly: true, cacheReadTimeoutMs: 8000 \},?\s*\)/);
  assert.match(source, /cachedRescueGroupsCards\(\)/);
  assert.match(source, /landingPathsFor\(\s*reference\.categorySlug,\s*reference\.details,?\s*\)/);
  assert.match(source, /\[\.\.\.cachedVehicles, \.\.\.cachedHomes, \.\.\.cachedPets\]\.map\(/);
  assert.doesNotMatch(source, /\.\.\.directVehicles\.cards\.map\(/);
});

test("inventory-only sitemap excludes directory and other non-inventory paths", () => {
  const source = readFileSync(new URL("../src/routes/sitemap[.]xml.ts", import.meta.url), "utf8");
  assert.match(source, /searchParams\.get\("scope"\) === "listings"/);
  assert.match(source, /if \(listingsOnly\) return xmlResponse\(listingEntries\)/);
  assert.ok(source.indexOf("return xmlResponse(listingEntries)") < source.indexOf("module.directorySeoReferences"));
  assert.match(source, /uniqueEntries\.set\(path, xml\)/);
});

test("browse sitemap covers every page of a public collection, including directory inventory", () => {
  const native = Array.from({ length: 25 }, () => ({ categorySlug: "general" }));
  const paths = browseSitemapPaths({
    native,
    vehicles: [],
    directVehicles: [],
    homes: [],
    adoptions: [],
    retailer: [],
    jobs: 0,
    directory: 49,
  });
  for (const path of [
    "/browse",
    "/browse?page=2",
    "/browse?allCategories=true",
    "/browse?category=general",
    "/browse?category=general&page=2",
    "/browse?category=services",
    "/browse?category=services&page=3",
    "/browse?category=services&serviceMode=results&page=3",
  ]) assert.ok(paths.includes(path), path);
  for (const path of [
    "/browse?page=3",
    "/browse?category=general&page=3",
    "/browse?category=services&page=4",
    "/browse?category=jobs",
  ]) assert.ok(!paths.includes(path), path);
  assert.equal(paths.length, new Set(paths).size);
});

test("Homes sitemap uses the default buy tab and keeps rental page counts independent", () => {
  const rental = { categorySlug: "other-real-estate", home: { mode: "rent" } };
  const sale = { categorySlug: "other-real-estate", home: { mode: "buy" } };
  const paths = browseSitemapPaths({
    native: Array.from({ length: 25 }, () => sale),
    homes: Array.from({ length: 50 }, () => rental),
    vehicles: [],
    directVehicles: [],
    adoptions: [],
    retailer: [],
    jobs: 0,
    directory: 0,
  });
  assert.ok(paths.includes("/browse?category=other-real-estate&homeTab=buy&page=2"));
  assert.ok(!paths.includes("/browse?category=other-real-estate&homeTab=buy&page=3"));
  assert.ok(paths.includes("/browse?category=other-real-estate&homeTab=rent&page=3"));
});

test("vehicle Browse sitemap URLs survive the route's search normalization", () => {
  const vehicles = Array.from({ length: 25 }, (_, index) => ({
    categorySlug: index < 15 ? "motorcycles" : "cars-trucks",
  }));
  const paths = browseSitemapPaths({
    native: [],
    homes: [],
    vehicles,
    directVehicles: vehicles,
    adoptions: [],
    retailer: [],
    jobs: 0,
    directory: 0,
  });
  assert.ok(paths.includes("/browse?category=motorcycles&vehicleMode=results"));
  assert.ok(paths.includes("/browse?category=cars-trucks&vehicleSection=cars"));
  assert.ok(!paths.some((path) => path.includes("group=motors&vehicleSection=")));
  for (const path of paths) {
    const url = new URL(path, "https://onbluebird.com");
    const search = parseBrowseSearch(Object.fromEntries(url.searchParams));
    assert.equal(path, canonicalPagePath(url.pathname, search));
  }
});
