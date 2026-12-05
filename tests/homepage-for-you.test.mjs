import assert from "node:assert/strict";
import test from "node:test";
import {
  clearHomepageActivity,
  contextualHomepageForYou,
  mergeHomepagePicks,
  readHomepageActivity,
  rememberHomepageListing,
  rememberHomepageSearch,
} from "../src/lib/homepage-for-you.ts";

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

test("a submitted search guides Home after navigation, and an active query takes priority", () => {
  const couch = card("Green sofa");
  const chair = card("Oak chair");
  const savedHistoryCard = card("Antique table");
  const publicCards = [couch, chair, ...fallback];
  const base = mergeHomepagePicks([savedHistoryCard], fallback);
  const activity = { search: { term: "green sofa", category: "furniture" }, views: [] };

  assert.deepEqual(
    contextualHomepageForYou(base, publicCards, { term: "", category: "" }, activity).slice(0, 2),
    [couch, savedHistoryCard],
  );
  assert.deepEqual(
    contextualHomepageForYou(base, publicCards, { term: "chair", category: "" }, activity).slice(
      0,
      2,
    ),
    [chair, savedHistoryCard],
  );
});

test("similar listings surface after a detail view and active time affects their order", (t) => {
  t.mock.method(Date, "now", () => 100_000);
  const edge = card("Viewed Ford Edge", {
    categorySlug: "cars-trucks",
    vehicle: { make: "Ford", model: "Edge", bodyStyle: "SUV" },
  });
  const accord = card("Viewed Honda Accord", {
    categorySlug: "cars-trucks",
    vehicle: { make: "Honda", model: "Accord", bodyStyle: "Sedan" },
  });
  const similarEdge = { ...edge, id: "other-edge", title: "Another Ford Edge" };
  const similarAccord = { ...accord, id: "other-accord", title: "Another Honda Accord" };
  const candidates = [edge, accord, similarAccord, similarEdge];
  const controls = { term: "", category: "" };
  const picks = () =>
    contextualHomepageForYou(fallback, candidates, controls, readHomepageActivity());
  globalThis.window = {};
  try {
    rememberHomepageListing(edge);
    assert.equal(picks()[0], similarEdge);
    rememberHomepageListing(accord);
    assert.equal(picks()[0], similarAccord);
    rememberHomepageListing(edge, 45);
    assert.equal(picks()[0], similarEdge);
    assert.ok(!picks().includes(edge));
    rememberHomepageSearch({ term: "Honda", category: "cars-trucks" });
    assert.equal(picks()[0], similarAccord);
    assert.deepEqual(readHomepageActivity(Date.now() + 30 * 60_000), {
      search: undefined,
      views: [],
    });
    clearHomepageActivity();
    rememberHomepageListing(edge, 45);
    assert.equal(picks(), fallback);
  } finally {
    clearHomepageActivity();
    delete globalThis.window;
  }
});

test("a full reload restores recent tab activity and advances discovery once", async () => {
  const values = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  };
  try {
    const before = await import("../src/lib/homepage-for-you.ts?document=before");
    const after = await import("../src/lib/homepage-for-you.ts?document=after");
    const cleared = await import("../src/lib/homepage-for-you.ts?document=cleared");
    assert.equal(before.homepageDiscoveryVisit(), 0);
    assert.equal(before.homepageDiscoveryVisit(), 0);
    before.rememberHomepageSearch({ term: "brown chair", category: "furniture" });
    before.rememberHomepageListing(card("chair"));
    before.rememberHomepageListing(card("chair"), 45);
    assert.equal(after.homepageDiscoveryVisit(), 1);
    assert.equal(after.rotateHomepageDiscovery(fallback, 1)[0], fallback[3]);
    assert.equal(after.readHomepageActivity().search.term, "brown chair");
    assert.equal(after.readHomepageActivity().views[0].seconds, 45);
    after.clearHomepageActivity();
    assert.deepEqual(cleared.readHomepageActivity(), { search: undefined, views: [] });
  } finally {
    delete globalThis.window;
  }
});
