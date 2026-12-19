import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vehicleLandingReferences } from "../src/lib/vehicle-sitemap.ts";
import { isIndexablePlaceInventory } from "../src/lib/seo-policy.ts";

const card = (id, createdAt = "2026-10-30T00:00:00Z") => ({
  id, createdAt, city: "Boise", state: "ID", region: "Treasure Valley",
  vehicle: { make: "Toyota", model: "Tacoma" },
});
test("cached vehicles preserve geography and taxonomy without generating seller records", () => {
  assert.deepEqual(vehicleLandingReferences([card("marketcheck-dealer-1")]), [{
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
  assert.match(source, /dealerFeedCards\(\{\}\)/);
  assert.match(source, /marketplaceStateCodes\s*\.slice\(offset, offset \+ 2\)/);
  assert.match(source, /marketCheckCards\(\s*\{ category: "cars-trucks", state \},\s*\{ cacheOnly: true, cacheReadTimeoutMs: 8000 \},?\s*\)/);
  assert.match(source, /cachedRescueGroupsCards\(\)/);
  assert.match(source, /landingPathsFor\(\s*reference\.categorySlug,\s*reference\.details,?\s*\)/);
  assert.match(source, /\[\.\.\.cachedVehicles, \.\.\.cachedHomes, \.\.\.cachedPets\]\.map\(/);
  assert.doesNotMatch(source, /\.\.\.directVehicles\.cards\.map\(/);
});

test("inventory-only sitemap excludes directory and other non-inventory paths", () => {
  const source = readFileSync(new URL("../src/routes/sitemap[.]xml.ts", import.meta.url), "utf8");
  assert.match(source, /searchParams\.get\("scope"\) === "listings"/);
  assert.match(source, /if \(listingsOnly\) return xmlResponse\(listingEntries\)/);
  assert.ok(source.indexOf("return xmlResponse(listingEntries)") < source.indexOf("await directorySeoReferences()"));
  assert.match(source, /uniqueEntries\.set\(path, xml\)/);
});
