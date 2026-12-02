import assert from "node:assert/strict";
import test from "node:test";
import { contextualHomepageForYou } from "../src/lib/homepage-for-you.ts";

const card = (id, attributes = {}) => ({
  id,
  title: id,
  city: "Boise",
  state: "ID",
  categorySlug: "furniture",
  ...attributes,
});
const fallback = Array.from({ length: 15 }, (_, index) => card(`Default listing ${index}`));

const boise = (listing) => listing.city === "Boise" && listing.state === "ID";

test("For You prioritizes current search and category matches in the chosen area", () => {
  const cards = [
    card("Brown chair", { city: "Idaho Falls" }),
    card("White chair"),
    card("Brown armchair"),
    card("Brown chair repair", { categorySlug: "services" }),
    card("Brown chair assembly", { job: {} }),
    card("Brown chair out of state", { city: "Portland", state: "OR" }),
    fallback[0],
    card("Chair, brown"),
  ];
  const result = contextualHomepageForYou(fallback, cards, {
    term: "CHAIR brown",
    category: "furniture",
    matchesArea: boise,
  });
  assert.deepEqual(
    result.slice(0, 3).map(({ id }) => id),
    ["Brown armchair", "Chair, brown", "Brown chair"],
  );
  assert.equal(result.length, 15);
  assert.equal(new Set(result.map(({ id }) => id)).size, 15);
  assert.ok(result.slice(3).every((listing) => fallback.includes(listing)));
});

test("a selected area alone makes room for nearby picks and keeps discovery slots", () => {
  const nearby = Array.from({ length: 20 }, (_, index) => card(`Nearby listing ${index}`));
  const result = contextualHomepageForYou(fallback, [...nearby, ...nearby], {
    term: "",
    category: "",
    matchesArea: boise,
  });
  assert.equal(result.length, 15);
  assert.equal(result.filter((listing) => nearby.includes(listing)).length, 10);
  assert.equal(new Set(result.map(({ id }) => id)).size, 15);
});

test("clearing the active controls or providing no matching context keeps the public row", () => {
  const cards = [card("chair"), card("job", { categorySlug: "jobs" })];
  for (const context of [
    { term: "", category: "" },
    { term: "q", category: "" },
    { term: "dining table", category: "" },
    { term: "", category: "jobs" },
    { term: "", category: "", matchesArea: () => false },
  ])
    assert.equal(contextualHomepageForYou(fallback, cards, context), fallback);
});

test("structured vehicle types match even when absent from the listing title", () => {
  const atv = card("Honda TRX250X", {
    categorySlug: "powersports",
    itemDetails: { itemType: "ATV" },
  });
  assert.equal(
    contextualHomepageForYou(fallback, [atv], { term: "Honda ATV", category: "" })[0],
    atv,
  );
});
