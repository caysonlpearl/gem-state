import test from "node:test";
import assert from "node:assert/strict";
import {
  createHomepageSnapshotCache,
  readHomepageSnapshot,
} from "../src/lib/homepage-snapshot.server.ts";
import {
  buildHomepageSnapshot,
  loadHomepageVehicles,
} from "../src/lib/homepage-snapshot-build.server.ts";
import {
  HOME_MAX_STALE_MS,
  HOME_CACHE_LAYOUT_VERSION,
  HOME_REFRESH_MS,
  HOME_SOURCE_KEYS,
  homepagePayload,
  homepageForYou,
  homepageCard,
} from "../src/lib/homepage-snapshot-contract.ts";

const card = (id, extra = {}) => ({
  id,
  title: id,
  productId: id,
  productSlug: id,
  priceCents: 1000,
  currency: "USD",
  city: "Boise",
  state: "ID",
  region: "Treasure Valley",
  categorySlug: "general",
  categoryName: "General",
  condition: "used_good",
  fulfillmentMode: "local_pickup",
  createdAt: "2026-10-30T12:00:00Z",
  isFeatured: false,
  imageUrl: null,
  vehicle: null,
  ...extra,
});
const snapshot = (now, cards = [card("saved")]) => ({
  version: 1,
  layoutVersion: HOME_CACHE_LAYOUT_VERSION,
  generatedAt: now,
  sections: {
    native: {
      updatedAt: now,
      cards,
      total: cards.length,
      categoryCounts: { general: cards.length },
    },
  },
});
function store(initial) {
  const leases = new Set();
  return {
    value: initial,
    reads: 0,
    writes: 0,
    async read() {
      this.reads++;
      return this.value;
    },
    async readForRefresh() {
      return this.value;
    },
    async write(value) {
      this.writes++;
      this.value = value;
    },
    async acquire(slot) {
      if (leases.has(slot)) return false;
      leases.add(slot);
      return true;
    },
  };
}

test("cold homepage reads reuse the shared CDN URL instead of bypassing its cache every minute", async (t) => {
  const before = process.env.GEM_STATE_SUPABASE_URL;
  process.env.GEM_STATE_SUPABASE_URL = "https://homepage-cache.example";
  t.after(() => {
    if (before === undefined) delete process.env.GEM_STATE_SUPABASE_URL;
    else process.env.GEM_STATE_SUPABASE_URL = before;
  });
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(String(url));
    return new Response(JSON.stringify(snapshot(Date.now())), { status: 200 });
  });
  await readHomepageSnapshot();
  assert.deepEqual(requests, [
    "https://homepage-cache.example/storage/v1/object/public/homepage-snapshots/v1/home.json",
  ]);
});

test("a cold server reads shared saved data without building, signing or requesting providers", async () => {
  const saved = snapshot(1000);
  const storage = store(saved);
  let builds = 0;
  const cache = createHomepageSnapshotCache(
    storage,
    () => {
      builds++;
      throw Error("must not build during page reads");
    },
    () => 1001,
  );
  const [a, b] = await Promise.all([cache.read(), cache.read()]);
  assert.deepEqual(a, saved);
  assert.equal(a, b);
  assert.equal(storage.reads, 1);
  assert.equal(builds, 0);
  assert.equal((await cache.refresh()).reason, "fresh");
  assert.equal(builds, 0);
});

test("an older cache layout stays readable while the background refresh upgrades it", async () => {
  const old = snapshot(1000);
  delete old.layoutVersion;
  const storage = store(old);
  let builds = 0;
  const cache = createHomepageSnapshotCache(
    storage,
    async () => {
      builds++;
      return snapshot(1001);
    },
    () => 1001,
  );
  assert.equal((await cache.read()).sections.native.cards[0].id, "saved");
  assert.equal(builds, 0, "a page read never builds inventory");
  assert.equal((await cache.refresh()).refreshed, true);
  assert.equal(builds, 1);
  assert.equal((await cache.refresh()).reason, "fresh");
});

test("the saved services pool retains all landing trades instead of stopping after 24 businesses", async () => {
  const now = Date.now();
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [key, async () => ({ cards: [] })]),
  );
  sources.services = async () => ({
    cards: Array.from({ length: 112 }, (_, index) =>
      card(`service-${index}`, {
        categorySlug: "services",
        service: { subcategory: `trade-${Math.floor(index / 8)}` },
      }),
    ),
  });
  const saved = await buildHomepageSnapshot(null, { sources, removed: async () => new Set(), now });
  assert.equal(saved.sections.services.cards.length, 112);
  assert.equal(new Set(saved.sections.services.cards.map((c) => c.service.subcategory)).size, 14);
});

test("stale data survives database/build failures and failed refreshes never overwrite it", async () => {
  let now = 1000;
  const storage = store(snapshot(now));
  const cache = createHomepageSnapshotCache(
    storage,
    async () => {
      throw Error("database down");
    },
    () => now,
  );
  await cache.read();
  now += 600000;
  await assert.rejects(cache.refresh(), /database down/);
  storage.read = async () => {
    throw Error("storage temporary failure");
  };
  assert.equal((await cache.read()).sections.native.cards[0].id, "saved");
  assert.equal(storage.writes, 0);
  now += HOME_MAX_STALE_MS;
  await assert.rejects(cache.read(), /temporarily unavailable/);
});

test("separate server instances share a distributed refresh lease", async () => {
  const storage = store(snapshot(1000));
  let builds = 0;
  let finish;
  const build = () => {
    builds++;
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  const a = createHomepageSnapshotCache(storage, build, () => 601000);
  const b = createHomepageSnapshotCache(storage, build, () => 601000);
  const first = a.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await b.refresh()).reason, "in_progress");
  assert.equal(builds, 1);
  assert.equal((await b.read()).sections.native.cards[0].id, "saved");
  finish(snapshot(601000, [card("new")]));
  await first;
  const cold = createHomepageSnapshotCache(storage, build, () => 601001);
  assert.equal((await cold.read()).sections.native.cards[0].id, "new");
  assert.equal(storage.writes, 1);
});

test("missing storage is an error, never cached empty inventory or a paid-provider fallback", async () => {
  let builds = 0;
  const cache = createHomepageSnapshotCache(
    store(null),
    async () => {
      builds++;
      return snapshot(10);
    },
    () => 11,
  );
  await assert.rejects(cache.read(), /temporarily unavailable/);
  assert.equal(builds, 0);
  await cache.refresh();
  assert.equal(builds, 1);
  assert.equal((await cache.read()).sections.native.cards.length, 1);
});

test("a failed public read and several source timeouts cannot erase the stored homepage rows", async () => {
  const now = HOME_REFRESH_MS + 1_000;
  const previous = snapshot(1_000, [card("native")]);
  for (const key of HOME_SOURCE_KEYS)
    previous.sections[key] ??= { updatedAt: 1_000, cards: [card(key)] };
  const storage = store(previous);
  storage.read = async () => {
    throw Error("CDN read unavailable");
  };
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [
      key,
      async () => {
        if (key === "jobs" || key === "pets") return { cards: [card(`new-${key}`)] };
        throw Error("timeout");
      },
    ]),
  );
  const cache = createHomepageSnapshotCache(
    storage,
    (stored) => buildHomepageSnapshot(stored, { sources, removed: async () => new Set(), now }),
    () => now,
  );
  assert.equal((await cache.refresh()).refreshed, true);
  assert.equal(storage.writes, 1);
  for (const key of ["native", "vehicles", "homes", "services", "merchandise"])
    assert.deepEqual(storage.value.sections[key], previous.sections[key]);
  assert.equal(storage.value.sections.jobs.cards[0].id, "new-jobs");
  assert.equal(storage.value.sections.pets.cards[0].id, "new-pets");
  assert.equal(storage.value.sourceFailures.native.reason, "timeout");
});

test("an unverified prior snapshot aborts refresh before a new snapshot can be built", async () => {
  const prior = snapshot(1_000);
  const storage = store(prior);
  storage.readForRefresh = async () => {
    throw Error("Storage unavailable");
  };
  const cache = createHomepageSnapshotCache(
    storage,
    () => assert.fail("a refresh must not build without its stored predecessor"),
    () => HOME_REFRESH_MS + 1_000,
  );
  await assert.rejects(cache.refresh(), /Storage unavailable/);
  assert.equal(storage.writes, 0);
  assert.equal(storage.value, prior);
});

test("a refresh cannot publish into the next worker's lease window", async () => {
  let now = HOME_REFRESH_MS + 1_000;
  const original = snapshot(1_000);
  const storage = store(original);
  const cache = createHomepageSnapshotCache(
    storage,
    async () => {
      now = 2 * HOME_REFRESH_MS - 1;
      return snapshot(now);
    },
    () => now,
  );
  assert.equal((await cache.refresh()).reason, "lease_elapsed");
  assert.equal(storage.writes, 0);
  assert.equal(storage.value, original);
});

test("homepage publication runs moderation first and keeps concurrent source reads bounded", async () => {
  let moderated = false;
  let active = 0;
  let peak = 0;
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [
      key,
      async () => {
        assert.ok(moderated, "moderation reads must finish before inventory reads");
        active++;
        peak = Math.max(peak, active);
        await new Promise(setImmediate);
        active--;
        return { cards: [] };
      },
    ]),
  );
  const result = await buildHomepageSnapshot(null, {
    sources,
    removed: async () => {
      await new Promise(setImmediate);
      moderated = true;
      return new Set();
    },
  });
  assert.equal(peak, 2);
  assert.equal(Object.keys(result.sections).length, HOME_SOURCE_KEYS.length);
  assert.deepEqual(result.sourceFailures, {});
});

test("source failures retain only that source's last-good age; other sources update and moderation still applies", async () => {
  const now = 100000000;
  const previous = snapshot(now - 3600000, [card("old-native")]);
  previous.sections.vehicles = {
    updatedAt: now - 3600000,
    cards: [card("old-car"), card("removed-car")],
  };
  previous.sections.homes = {
    updatedAt: now - HOME_MAX_STALE_MS - 1,
    cards: [card("too-old-home")],
  };
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [key, async () => ({ cards: [] })]),
  );
  sources.native = async () => ({ cards: [card("new-native")], total: 1 });
  sources.vehicles = sources.homes = async () => {
    throw Error("timeout");
  };
  const next = await buildHomepageSnapshot(previous, {
    sources,
    now,
    removed: async () => new Set(["removed-car"]),
  });
  assert.equal(next.sections.native.cards[0].id, "new-native");
  assert.equal(next.sections.vehicles.updatedAt, previous.sections.vehicles.updatedAt);
  assert.deepEqual(
    next.sections.vehicles.cards.map((c) => c.id),
    ["old-car"],
  );
  assert.equal(next.sections.homes, undefined);
  assert.deepEqual(next.sections.jobs.cards, []);
});

test("the cached payload keeps Idaho cars in the first row and the wider motors categories below", () => {
  const now = Date.now();
  const s = snapshot(now, [
    card("native-car", { categorySlug: "cars-trucks", vehicle: { make: "Toyota" } }),
    card("trailer", { categorySlug: "trailers", vehicle: null }),
  ]);
  s.sections.vehicles = {
    updatedAt: now,
    cards: [
      ...s.sections.native.cards,
      card("ut-car", { state: "UT", categorySlug: "cars-trucks", vehicle: { make: "Ford" } }),
    ],
  };
  const { lead, home } = homepagePayload(s, now);
  assert.deepEqual(
    lead.motors.map((c) => c.id),
    ["native-car"],
  );
  assert.deepEqual(home.motors.map((c) => c.id).sort(), ["native-car", "trailer"]);
});

test("public snapshot cards never retain raw payloads, private account data or detail galleries", () => {
  const output = homepageCard(
    card("public", {
      raw: { secret: "x" },
      seller: { userId: "private" },
      sellerNote: "private",
      images: ["private"],
      description: "long detail",
      externalVehicle: { sourceKind: "dealer", raw: { secret: "x" }, media: ["large"] },
    }),
  );
  for (const key of ["raw", "seller", "sellerNote", "images", "description"])
    assert.equal(key in output, false);
  assert.deepEqual(output.externalVehicle, { sourceKind: "dealer" });
});

test("regional category previews keep nearby-state matches while the main homepage stays Idaho-focused", () => {
  const now = Date.now();
  const saved = snapshot(now, []);
  saved.sections.pets = {
    updatedAt: now,
    cards: [
      card("idaho-cat", { categorySlug: "pets", pet: { subcategory: "cats" } }),
      card("nearby-rabbit", {
        categorySlug: "pets",
        state: "MT",
        pet: { subcategory: "other-pets" },
      }),
    ],
  };
  const main = homepagePayload(saved, now).home;
  const category = homepagePayload(saved, now, true).home;
  assert.deepEqual(
    main.recent.map((c) => c.id),
    ["idaho-cat"],
  );
  assert.equal(category.recent.length, 2);
  assert.ok(category.recent.some((c) => c.id === "nearby-rabbit"));
});

test("a homes-source outage cannot restore previews from a snapshot before the completeness gate", async () => {
  const now = Date.now();
  const previous = snapshot(now - 1000);
  previous.layoutVersion = HOME_CACHE_LAYOUT_VERSION - 1;
  previous.sections.homes = { updatedAt: now - 1000, cards: [card("preview-only-home")] };
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [key, async () => ({ cards: [] })]),
  );
  sources.homes = async () => {
    throw new Error("timeout");
  };
  const next = await buildHomepageSnapshot(previous, {
    sources,
    now,
    removed: async () => new Set(),
  });
  assert.equal(next.sections.homes, undefined);
  previous.layoutVersion = HOME_CACHE_LAYOUT_VERSION;
  const current = await buildHomepageSnapshot(previous, {
    sources,
    now,
    removed: async () => new Set(),
  });
  assert.equal(current.sections.homes.cards[0].id, "preview-only-home");
});

test("the homepage keeps fresh authorized dealership stock when the aggregator cache fails", async () => {
  const now = Date.now();
  const dealerCar = (id) =>
    card(id, { categorySlug: "cars-trucks", externalVehicle: { sourceKind: "dealer" } });
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [key, async () => ({ cards: [] })]),
  );
  sources.vehicles = () =>
    loadHomepageVehicles(
      async () => ({
        cards: [dealerCar("dealerfeed-available"), dealerCar("dealerfeed-removed")],
        dealers: [],
      }),
      async () => {
        throw Error("Vehicle cache timeout");
      },
    );

  const next = await buildHomepageSnapshot(null, {
    sources,
    removed: async () => new Set(["dealerfeed-removed"]),
    now,
  });
  assert.equal(next.sourceFailures.vehicles.reason, "timeout");
  assert.deepEqual(
    homepagePayload(next, now).lead.motors.map((car) => car.id),
    ["dealerfeed-available"],
  );
});

test("an unavailable dealership authority retains the saved vehicle section and skips an unchecked merge", async () => {
  const now = Date.now();
  const previous = snapshot(now - 1000);
  previous.sections.vehicles = {
    updatedAt: now - 1000,
    cards: [card("prior-vehicle", { categorySlug: "cars-trucks" })],
  };
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [key, async () => ({ cards: [] })]),
  );
  let aggregatedRead = false;
  sources.vehicles = () =>
    loadHomepageVehicles(
      async () => {
        throw Error("Dealer feed unavailable");
      },
      async () => {
        aggregatedRead = true;
        return [];
      },
    );

  const next = await buildHomepageSnapshot(previous, {
    sources,
    removed: async () => new Set(),
    now,
  });
  assert.equal(aggregatedRead, false);
  assert.deepEqual(next.sections.vehicles, previous.sections.vehicles);
  assert.equal(next.sourceFailures.vehicles.reason, "unavailable");

  const empty = await buildHomepageSnapshot(null, { sources, removed: async () => new Set(), now });
  assert.equal(homepagePayload(empty, now).lead.inventoryUnavailable, true);
  assert.equal(homepagePayload(empty, now).lead.motors.length, 0);
  assert.equal(homepagePayload(snapshot(now, []), now).lead.inventoryUnavailable, undefined);
});

test("a successful dealership read keeps eligible saved aggregator cars through a timeout", async () => {
  const now = Date.now();
  const savedAt = now - 1000;
  const previous = snapshot(savedAt);
  const vehicle = (id, extra = {}) => card(id, { categorySlug: "cars-trucks", ...extra });
  previous.sections.vehicles = {
    updatedAt: savedAt,
    cards: [
      vehicle("dealerfeed-no-longer-published"),
      vehicle("marketcheck-fsbo-saved"),
      vehicle("marketcheck-fsbo-reported"),
      vehicle("marketcheck-dealer-duplicate", { dealer: { website: "https://www.example.com" } }),
      vehicle("marketcheck-dealer-duplicate-vin", { vehicle: { vin: "TESTVIN" } }),
      vehicle("marketcheck-dealer-other", { dealer: { website: "https://others.example" } }),
    ],
  };
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [key, async () => ({ cards: [] })]),
  );
  const removed = async () => new Set(["marketcheck-fsbo-reported"]);
  const unavailable = async () => {
    throw Error("Vehicle cache timeout");
  };
  sources.vehicles = () =>
    loadHomepageVehicles(
      async () => ({
        cards: [vehicle("dealerfeed-published", { vehicle: { vin: "TESTVIN" } })],
        dealers: [{ website: "https://example.com" }],
      }),
      unavailable,
    );

  const next = await buildHomepageSnapshot(previous, { sources, removed, now });
  assert.equal(next.sourceFailures.vehicles.reason, "timeout");
  assert.equal(next.sections.vehicles.updatedAt, savedAt);
  assert.deepEqual(next.sections.vehicles.cards.map((card) => card.id).sort(), [
    "dealerfeed-published",
    "marketcheck-dealer-other",
    "marketcheck-fsbo-saved",
  ]);

  const later = savedAt + HOME_MAX_STALE_MS + 1;
  const expired = await buildHomepageSnapshot(next, { sources, removed, now: later });
  assert.equal(expired.sections.vehicles.updatedAt, later);
  assert.deepEqual(
    expired.sections.vehicles.cards.map((card) => card.id),
    ["dealerfeed-published"],
  );

  sources.vehicles = () =>
    loadHomepageVehicles(async () => ({ cards: [], dealers: [] }), unavailable);
  const emptyDealer = await buildHomepageSnapshot(next, { sources, removed, now });
  assert.equal(emptyDealer.sections.vehicles.updatedAt, savedAt);
  assert.deepEqual(emptyDealer.sections.vehicles.cards.map((card) => card.id).sort(), [
    "marketcheck-dealer-other",
    "marketcheck-fsbo-saved",
  ]);
});

test("full shopping coverage bounds concurrent source reads and preserves a failed source without extending its freshness", async () => {
  let active = 0,
    peak = 0;
  const now = Date.now();
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [
      key,
      async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 2));
        active--;
        if (key === "homes") throw Error("Cache read timeout");
        return { cards: [card(`capacity-${key}`)] };
      },
    ]),
  );
  const previous = snapshot(now - 1000);
  previous.sections.homes = { ...previous.sections.native };
  const next = await buildHomepageSnapshot(
    previous,
    { sources, removed: async () => new Set(), now },
    true,
  );
  assert.equal(peak, 1);
  assert.equal(next.sections.homes.updatedAt, previous.sections.homes.updatedAt);
  assert.equal(next.sourceFailures.homes.reason, "timeout");
  assert.equal(next.sections.vehicles.cards.length, 1);
});

test("public For You uses aggregate popularity on eligible Idaho inventory and retains fresh discoveries", async () => {
  const now = Date.now();
  const sources = Object.fromEntries(
    HOME_SOURCE_KEYS.map((key) => [key, async () => ({ cards: [] })]),
  );
  sources.native = async () => ({
    cards: [
      card("new-chair", { categorySlug: "furniture", createdAt: new Date(now).toISOString() }),
      card("popular-chair", { categorySlug: "furniture" }),
      card("bike", { categorySlug: "bicycles" }),
      card("tools", { categorySlug: "tools-equipment" }),
      card("job", { categorySlug: "jobs", job: {} }),
      card("utah", { categorySlug: "furniture", state: "UT" }),
      card("removed", { categorySlug: "furniture" }),
    ],
  });
  const saved = await buildHomepageSnapshot(null, {
    sources,
    removed: async () => new Set(["removed"]),
    popularity: async () => ["removed", "utah", "job", "not-in-stock", "popular-chair"],
    now,
  });
  assert.deepEqual(saved.popularListingIds, ["popular-chair"]);
  const { home } = homepagePayload(saved, now);
  const withoutPopularity = homepageForYou(home);
  assert.equal(withoutPopularity[0].id, "new-chair");
  const ranked = homepageForYou(home, saved.popularListingIds);
  assert.equal(ranked[0].id, "popular-chair");
  assert.ok(ranked.some((entry) => entry.id === "new-chair"));
  assert.ok(ranked.some((entry) => entry.id === "tools"));
  assert.ok(ranked.every((entry) => entry.state === "ID" && entry.categorySlug !== "jobs"));
});
