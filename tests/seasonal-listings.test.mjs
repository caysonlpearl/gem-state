import assert from "node:assert/strict";
import test from "node:test";
import {
  allocateHomepageRows,
  initialHomepagePayload,
} from "../src/lib/homepage-initial-payload.ts";
import { selectLandingCoverage } from "../src/lib/landing-coverage.ts";
import {
  activeSeasonalThemes,
  matchesSeasonalTheme,
  seasonalListingRow,
} from "../src/lib/seasonal-listings.ts";

const card = (title, fields = {}) => ({
  id: title,
  title,
  categorySlug: "general",
  city: "Boise",
  state: "ID",
  priceCents: 1000,
  createdAt: "2026-01-01T00:00:00Z",
  ...fields,
});

test("Boise calendar switches seasons and gives holidays a bounded shopping window", () => {
  for (const [date, expected] of [
    ["2026-01-05T18:00:00Z", ["winter"]],
    ["2026-03-14T18:00:00Z", ["spring"]],
    ["2026-03-15T18:00:00Z", ["easter", "spring"]],
    ["2026-04-05T18:00:00Z", ["easter", "spring"]],
    ["2026-04-06T18:00:00Z", ["spring"]],
    ["2027-03-07T18:00:00Z", ["easter", "spring"]],
    ["2027-03-29T18:00:00Z", ["spring"]],
    ["2026-06-01T06:00:00Z", ["summer"]],
    ["2026-09-20T18:00:00Z", ["fall"]],
    ["2026-10-31T18:00:00Z", ["halloween", "fall"]],
    ["2026-11-01T18:00:00Z", ["fall"]],
    ["2026-11-15T18:00:00Z", ["christmas", "fall"]],
    ["2026-12-26T06:59:59Z", ["christmas", "winter"]],
    ["2026-12-26T07:00:00Z", ["winter"]],
  ]) {
    assert.deepEqual(activeSeasonalThemes(Date.parse(date)), expected, date);
  }
});

test("seasonal previews use specific terms and exclude job, service and unrelated cards", () => {
  for (const [theme, matching, unrelated] of [
    ["winter", "Women's ski boots", "Winterberry serving plate"],
    ["spring", "Cedar raised beds", "Heavy duty coil spring"],
    ["summer", "Two-person camping tent", "Engine oil cooler"],
    ["fall", "Electric leaf blower", "Harvest Grape Milk Glass Cup"],
    ["christmas", "Glass Christmas ornament", "Decorative glass vase"],
    ["halloween", "Light-up jack-o'-lantern", "Vintage costume jewelry"],
    ["easter", "Easter egg hunt kit", "Ceramic breakfast plate"],
  ]) {
    assert.ok(matchesSeasonalTheme(card(matching), theme), matching);
    assert.equal(matchesSeasonalTheme(card(unrelated), theme), false, unrelated);
    for (const categorySlug of ["jobs", "services", "other-real-estate", "pets", "firearms"])
      assert.equal(matchesSeasonalTheme(card(matching, { categorySlug }), theme), false);
  }
});

test("a sparse holiday falls back to its season only when it has no matches", () => {
  const skis = card("Nordic skis");
  const ornament = card("Christmas ornament");
  const phone = card("Unlocked smartphone");
  const themes = ["christmas", "winter"];
  assert.equal(seasonalListingRow([skis, ornament, phone], themes).theme, "christmas");
  assert.deepEqual(seasonalListingRow([skis, phone], themes).listings, [skis]);
  assert.equal(seasonalListingRow([phone], themes), undefined);
});

test("the homepage projects seasonal winners before trimming and preserves the regular empty fallback", () => {
  const holiday = card("Vintage Christmas tree", { createdAt: "2026-03-14T18:00:00Z" });
  const regular = card("Bluetooth headphones");
  const home = {
    recent: [regular, holiday],
    motors: [],
    totalActive: 2,
    categoryCounts: {},
    seasonalThemes: ["christmas", "winter"],
  };
  const lead = { motors: [] };
  const projected = initialHomepagePayload(home, lead);
  const row = allocateHomepageRows(projected, lead);
  assert.equal(row.seasonalTheme, "christmas");
  assert.deepEqual(row.freshListings, [holiday]);
  const fallback = allocateHomepageRows({ ...home, seasonalThemes: ["summer"] }, lead);
  assert.equal(fallback.seasonalTheme, undefined);
  assert.deepEqual(fallback.freshListings, [regular, holiday]);
});

test("the shared snapshot reserves older seasonal stock outside the broad preview cap", () => {
  const newer = Array.from({ length: 150 }, (_, index) =>
    card(`Headset ${index}`, { createdAt: "2026-12-01T00:00:00Z" }),
  );
  const seasonal = card("Christmas nutcracker");
  assert.ok(
    selectLandingCoverage([...newer, seasonal], 120).some((listing) => listing.id === seasonal.id),
  );
});
