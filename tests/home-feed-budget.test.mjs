import * as homeRegions from "../src/lib/home-feed-regions.ts";
import * as redfin from "../src/lib/redfin-contract.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as contract from "../src/lib/openwebninja-contract.ts";
import { hasCompleteHomeDetails } from "../src/lib/openwebninja-cache.ts";
function fixture({
  age = 1,
  complete = [],
  recent = [],
  fail = false,
  limitedProvider = null,
  due = [],
  searchError = false,
  requestsError = false,
  backup = false,
  extraHomes = [],
  missingArea = null,
  missingPage = null,
} = {}) {
  const calls = [],
    searchAreas = [],
    saved = new Set(complete);
  const areaSearchKey = (state, area, mode, provider, page = 1) =>
    JSON.stringify({ v: 3, kind: "area-search", state, area, mode, provider, page });
  const searchSlots = homeRegions.HOME_FEED_REGIONS.flatMap((area) =>
    ["buy", "rent"].flatMap((mode) =>
      Array.from({ length: mode === "buy" ? area.salePages : area.rentPages }, (_, index) => ({
        area,
        page: index + 1,
        cache_key: areaSearchKey("ID", area.key, mode, area.provider, index + 1),
      })),
    ),
  );
  const primedSlots = searchSlots.filter(({ area }) => area.provider === "realestate");
  const recentWithSearches = [
    ...recent,
    ...primedSlots.map(({ cache_key }) => ({ provider: "realestate", account: "backup", cache_key })),
    ...primedSlots.map(({ cache_key }) => ({
      provider: "realestate",
      account: "backup",
      cache_key,
      created_at: new Date(Date.now() - 8 * 86400000).toISOString(),
    })),
  ];
  const provider = {
    cacheDb: () => ({
      from(table) {
        return {
          select() {
            return this;
          },
          gte() {
            return this;
          },
          limit() {
            return this;
          },
          like() {
            return this;
          },
          then(resolve) {
            if (table === "openwebninja_api_requests")
              return Promise.resolve(resolve({ data: recentWithSearches, error: requestsError ? {} : null }));
            return Promise.resolve(
              resolve({
                data: searchSlots
                  .filter(({ area, page }) =>
                    area.key !== missingArea || (missingPage != null && page !== missingPage),
                  )
                  .map(({ area, cache_key }) => ({
                    cache_key,
                    expires_at: new Date(
                      Date.now() + provider.REGIONAL_SEARCH_CACHE_MS - age * 86400000,
                    ).toISOString(),
                    payload: { homes: [{ id: area.key === "treasure-valley" ? "1" : "2" }] },
                  })),
                error: searchError ? {} : null,
              }),
            );
          },
        };
      },
    }),
    openWebNinjaConfigured: (provider) => provider !== "redfin",
    homeProviderAccounts: () => (backup ? ["primary", "backup"] : ["primary"]),
    CACHE_MS: 30 * 86400000,
    REGIONAL_SEARCH_CACHE_MS: 8 * 86400000,
    areaSearchKey,
    completeHomeDetailIds: async () => saved,
    propertyDetailRefreshIds: async () => new Set(due),
    cachedHomes: async () => [
      ...extraHomes,
      { id: "1", address: "1 Main St", city: "Boise", state: "ID", mode: "buy" },
      { id: "2", address: "2 Main St", city: "Idaho Falls", state: "ID", mode: "buy" },
      { id: "3", address: "3 Main St", city: "Boise", state: "ID", mode: "buy" },
    ],
    searchHomesArea: async (...args) => {
      searchAreas.push([args[1].key, args[2], args[3].page]);
      calls.push({
        type: "search",
        provider: args[3].provider,
        ...(args[3].account === "backup" ? { account: "backup" } : {}),
      });
      return { homes: [] };
    },
    propertyDetails: async (id, _url, options) => {
      calls.push({
        type: "detail",
        id,
        provider: options.provider,
        ...(options.account === "backup" ? { account: "backup" } : {}),
      });
      if (options.provider === limitedProvider) return { ok: false, status: "limited" };
      return fail ? { ok: false, status: "unavailable" } : { ok: true, value: {} };
    },
  };
  const exports = {};
  vm.runInNewContext(
    ts.transpile(
      readFileSync(new URL("../src/lib/openwebninja-listings.server.ts", import.meta.url), "utf8"),
      {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    ),
    {
      exports,
      console,
      require(name) {
        if (name === "./openwebninja.server") return provider;
        if (name === "./home-feed-regions") return homeRegions;
        if (name === "./redfin-contract") return redfin;
        if (name === "./openwebninja-contract") return contract;
        if (name === "./openwebninja-cache") return { hasCompleteHomeDetails };
        if (name === "./landing-card-pool") return {};
        throw new Error(name);
      },
    },
  );
  const api = exports;
  return { api, calls, recent, saved, searchAreas };
}
const request = (id, provider = "zillow") => ({
  provider,
  cache_key: JSON.stringify({ v: 3, kind: "property", id }),
});
test("remaining monthly allowance is usable after three calls today, without duplicate home work", async () => {
  const f = fixture({ recent: [request("old1"), request("old2"), request("old3")] });
  await f.api.advanceHomeFeed();
  assert.deepEqual(f.calls, [
    { type: "detail", id: "1", provider: "zillow" },
    { type: "detail", id: "2", provider: "realestate" },
  ]);
});
test("more than 25 calls today do not stop remaining monthly detail allowance", async () => {
  const f = fixture({
    recent: ["zillow", "realestate"].flatMap((provider) =>
      Array.from({ length: 30 }, (_, i) => request("old-" + i, provider)),
    ),
  });
  await f.api.advanceHomeFeed();
  assert.equal(f.calls.length, 2);
});
test("configured regions refresh their inventory weekly before filling details", async () => {
  const f = fixture({ age: 8 });
  await f.api.advanceHomeFeed();
  assert.ok(f.calls.every((call) => call.type === "search"));
});
test("published regions still refresh weekly to maintain prices and availability", async () => {
  const f = fixture({ age: 8, complete: ["1"] });
  await f.api.advanceHomeFeed();
  assert.deepEqual(
    f.calls.map((call) => call.type),
    ["search", "search"],
  );
});
test("preview searches refresh before their 30-day cache expires", async () => {
  const f = fixture({ age: 26 });
  await f.api.advanceHomeFeed();
  assert.ok(f.calls.every((call) => call.type === "search"));
});
test("recent failed detail ids are skipped across subscriptions instead of blocking the queue", async () => {
  const f = fixture({ recent: [request("1")] });
  await f.api.advanceHomeFeed();
  assert.deepEqual(
    f.calls.map((call) => call.id),
    ["3", "2"],
  );
});
test("failed calls keep the home incomplete and the remaining count accurate", async () => {
  const f = fixture({ fail: true, recent: [request("1")] });
  const result = await f.api.advanceHomeFeed();
  assert.equal(result.zillow.ok, false);
  assert.equal(result.zillow.remaining, 2);
  assert.equal(f.saved.size, 0);
});
test("cache or request-ledger outages fail closed without provider calls", async () => {
  for (const options of [{ searchError: true }, { requestsError: true }]) {
    const f = fixture(options);
    await f.api.advanceHomeFeed();
    assert.equal(f.calls.length, 0);
  }
});

test("an exhausted subscription never borrows another region's subscription", async () => {
  const f = fixture({ limitedProvider: "zillow" });
  const result = await f.api.advanceHomeFeed();
  assert.equal(result.zillow.ok, false);
  assert.equal(result.realestate.ok, true);
  assert.deepEqual(
    f.calls.map((call) => call.id),
    ["1", "2"],
  );
});

test("detail acquisition cannot spend credits reserved for future weekly refreshes", async () => {
  const recent = Array.from({ length: 86 }, (_, i) => ({
    ...request("old-" + i),
    created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
  }));
  const f = fixture({ recent });
  const result = await f.api.advanceHomeFeed();
  assert.equal(result.zillow.skipped, "weekly refresh allowance protected");
  assert.equal(
    f.calls.some((call) => call.provider === "zillow"),
    false,
  );
});

test("monthly detail renewals take priority over new acquisitions in each region", async () => {
  const f = fixture({ due: ["3"] });
  await f.api.advanceHomeFeed();
  assert.equal(f.calls.find((call) => call.provider === "zillow").id, "3");
});

test("a region with rentals but no complete sale listings fills the empty tab first", async () => {
  const f = fixture({
    complete: ["rent-live"],
    due: ["rent-renewal"],
    extraHomes: [
      { id: "rent-renewal", address: "40 Main St", city: "Boise", state: "ID", mode: "rent" },
      { id: "rent-live", address: "42 Main St", city: "Boise", state: "ID", mode: "rent" },
      { id: "sale", address: "44 Main St", city: "Boise", state: "ID", mode: "buy" },
    ],
  });
  await f.api.advanceHomeFeed();
  assert.equal(f.calls.find((call) => call.provider === "zillow").id, "sale");

  f.saved.add("sale");
  await f.api.advanceHomeFeed();
  assert.equal(f.calls.findLast((call) => call.provider === "zillow").id, "rent-renewal");
});

test("identifiable vacant land does not spend a full-home detail request", async () => {
  const f = fixture({
    extraHomes: [
      {
        id: "lot",
        city: "Boise",
        state: "ID",
        address: "Vacant lot",
        propertyType: "Land",
        beds: null,
        baths: null,
        sqft: null,
      },
    ],
  });
  await f.api.advanceHomeFeed();
  assert.equal(
    f.calls.some((call) => call.id === "lot"),
    false,
  );
  assert.equal(f.calls.find((call) => call.provider === "zillow").id, "1");
});

test("a shared weekly reserve permits use of primary credits while backup remains available", async () => {
  const f = fixture({
    backup: true,
    recent: Array.from({ length: 93 }, (_, i) => ({
      ...request("primary-" + i),
      account: "primary",
      created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
    })),
  });
  await f.api.advanceHomeFeed();
  assert.deepEqual(
    f.calls.find((c) => c.provider === "zillow"),
    { type: "detail", id: "1", provider: "zillow" },
  );
  assert.equal(f.calls.find((c) => c.provider === "realestate").account, undefined);
});

test("primary monthly exhaustion uses backup without retrying a failed property", async () => {
  const f = fixture({
    backup: true,
    recent: Array.from({ length: 100 }, (_, i) => ({
      ...request(i === 0 ? "1" : "primary-" + i),
      account: "primary",
    })),
  });
  await f.api.advanceHomeFeed();
  assert.deepEqual(
    f.calls.find((c) => c.provider === "zillow"),
    { type: "detail", id: "3", provider: "zillow", account: "backup" },
  );
});

test("both accounts stop at their independent monthly allowances", async () => {
  const f = fixture({
    backup: true,
    recent: ["primary", "backup"].flatMap((account) =>
      Array.from({ length: 100 }, (_, i) => ({ ...request(account + "-" + i), account })),
    ),
  });
  const result = await f.api.advanceHomeFeed();
  assert.equal(result.zillow.skipped, "monthly allowance reached");
  assert.equal(
    f.calls.some((c) => c.provider === "zillow"),
    false,
  );
});

test("searches use backup only after primary's monthly allowance is exhausted", async () => {
  const f = fixture({
    backup: true,
    age: 8,
    recent: Array.from({ length: 100 }, (_, i) => ({
      ...request("primary-" + i),
      created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
    })),
  });
  await f.api.advanceHomeFeed();
  assert.deepEqual(
    f.calls.find((c) => c.provider === "zillow"),
    { type: "search", provider: "zillow", account: "backup" },
  );
});

test("a Magic Valley import refreshes rental inventory through the existing provider only", async () => {
  const f = fixture({ missingArea: "magic-valley" });
  const result = await f.api.advanceHomeFeed("magic-valley");
  assert.deepEqual(Object.keys(result), ["realestate"]);
  assert.deepEqual(f.searchAreas, [["magic-valley", "rent", 1]]);

  const nextPage = fixture({ missingArea: "magic-valley", missingPage: 2 });
  await nextPage.api.advanceHomeFeed();
  assert.deepEqual(nextPage.searchAreas, [["magic-valley", "rent", 2]]);
});

test("Twin Falls rental houses take priority over apartments and nearby homes while the page is empty", async () => {
  const f = fixture({
    extraHomes: [
      { id: "4", address: "4 Main St", city: "Twin Falls", state: "ID", mode: "rent", propertyType: "Apartment" },
      { id: "6", address: "6 Main St", city: "Filer", state: "ID", mode: "rent", propertyType: "Single-family home" },
      { id: "5", address: "5 Main St", city: "Twin Falls", state: "ID", mode: "rent", propertyType: "Single-family home" },
    ],
  });
  await f.api.advanceHomeFeed("magic-valley");
  assert.deepEqual(f.calls, [{ type: "detail", id: "5", provider: "realestate" }]);
});

test("Twin Falls and the rest of the Real Estate Data feed share detail turns after initial fill", async () => {
  const extraHomes = [
    { id: "east-next", address: "7 Main St", city: "Idaho Falls" },
    { id: "twin-next", address: "8 Main St", city: "Twin Falls" },
    { id: "east-live", address: "9 Main St", city: "Idaho Falls" },
    { id: "twin-live", address: "10 Main St", city: "Twin Falls" },
  ].map((home) => ({
    ...home,
    state: "ID",
    mode: "rent",
    propertyType: "Single-family home",
  }));
  for (const [lastDetail, expected] of [
    ["east-live", "twin-next"],
    ["twin-live", "east-next"],
  ]) {
    const f = fixture({
      complete: ["2", "east-live", "twin-live"],
      extraHomes,
      recent: [
        {
          ...request(lastDetail, "realestate"),
          created_at: new Date(Date.now() - 86_400_000).toISOString(),
        },
        {
          ...request(lastDetail === "east-live" ? "twin-live" : "east-live", "realestate"),
          created_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
        },
      ],
    });
    await f.api.advanceHomeFeed();
    assert.equal(f.calls.find((call) => call.provider === "realestate").id, expected);
  }
});
