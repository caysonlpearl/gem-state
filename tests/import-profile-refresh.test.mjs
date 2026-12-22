import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import {
  canonicalImportSource,
  countImportedSellerListings,
  mayInferScanAbsence,
  readAllImportPages,
  runImportRows,
  supportsSafeSellerRefresh,
} from "../src/lib/import-refresh.ts";

test("refresh blocks the older reader that misreads Vinted favorite announcements", () => {
  for (const version of [
    undefined,
    "1.5",
    "1.5.2",
    "1.5.3",
    "1.5.4",
    "1.5.5",
    "1.5.6",
    "1.5.7",
    "1.5.8",
    "1.5.9",
    "1.4.9",
    "bogus",
  ])
    assert.equal(supportsSafeSellerRefresh(version), false);
  for (const version of ["1.5.10", "1.6.0", "2.0.0"])
    assert.equal(supportsSafeSellerRefresh(version), true);
});

test("new discovery deduplicates tracking and changed source titles across all five sites", () => {
  const pairs = [
    [
      "https://www.facebook.com/marketplace/profile/1/",
      "https://m.facebook.com/marketplace/item/2/?ref=x",
      "https://www.facebook.com/marketplace/item/2/",
    ],
    [
      "https://classifieds.ksl.com/search/member/1",
      "https://classifieds.ksl.com/listing/2?ref=x",
      "https://classifieds.ksl.com/listing/2",
    ],
    [
      "https://www.vinted.com/member/1",
      "https://www.vinted.com/items/2-shirt",
      "https://www.vinted.com/items/2-new-title",
    ],
    [
      "https://www.whatnot.com/user/test",
      "https://www.whatnot.com/listing/2?ref=x",
      "https://www.whatnot.com/listing/2",
    ],
    [
      "https://www.diesel-depot.com/inventory/",
      "https://www.diesel-depot.com/inventory/?/listing/for-sale/2/old",
      "https://www.diesel-depot.com/inventory/?/listing/for-sale/2/new",
    ],
  ];
  for (const [profile, a, b] of pairs) {
    const known = new Set([canonicalImportSource(profile, a)]);
    assert.equal(known.has(canonicalImportSource(profile, b)), true);
    assert.equal(known.has(canonicalImportSource(profile, a.replace(/2/, "3"))), false);
  }
  assert.throws(() => canonicalImportSource(pairs[0][0], "https://evil.test/item/2"));
});

test("only a complete terminated unchallenged scan with zero unread rows permits absence", () => {
  const full = { complete: true, termination: "end", challenged: false, unreadable: 0 };
  assert.equal(mayInferScanAbsence(full), true);
  for (const change of [
    { complete: false },
    { termination: "incomplete" },
    { challenged: true },
    { unreadable: 31 },
  ])
    assert.equal(mayInferScanAbsence({ ...full, ...change }), false);
});

test("1307 queue rows load despite a server cap below page size", async () => {
  const input = Array.from({ length: 1307 }, (_, id) => ({ id }));
  const rows = await readAllImportPages(async (offset) => ({
    rows: input.slice(offset, offset + 31),
    total: input.length,
  }));
  assert.deepEqual(rows, input);
  await assert.rejects(
    readAllImportPages(async () => ({ rows: [], total: 300 })),
    /fully loaded/,
  );
});

test("large row application preserves failed rows and idempotent retry", async () => {
  const ids = Array.from({ length: 601 }, (_, n) => String(n));
  const applied = new Set();
  let fail = true,
    last;
  const apply = async (id) => {
    if (id === "300" && fail) throw Error("interrupted");
    const created = !applied.has(id);
    applied.add(id);
    return { created };
  };
  const first = await runImportRows(ids, apply, (done, total) => {
    last = [done, total];
  });
  assert.equal(applied.size, 600);
  assert.deepEqual(
    first.failures.map((f) => f.itemId),
    ["300"],
  );
  assert.deepEqual(last, [601, 601]);
  fail = false;
  const retry = await runImportRows(ids, apply);
  assert.equal(retry.results.filter((r) => r.created).length, 1);
  assert.equal(applied.size, 601);
});

const load = (name) =>
  readFileSync(new URL(`../tools/fb-import-extension/${name}`, import.meta.url), "utf8");
const readerScope = vm.createContext({});
vm.runInContext(load("paced-reader.js"), readerScope);
function profileHarness(site, pages) {
  let current = "",
    visits = 0,
    removed = 0;
  const profile =
    site === "KSL"
      ? "https://classifieds.ksl.com/search/member/1"
      : site === "Diesel Depot"
        ? "https://www.diesel-depot.com/inventory/"
        : site === "Schow’s Truck & Equipment"
          ? "https://www.schows.com/inventory/"
          : "https://www.vinted.com/member/1";
  const c = vm.createContext({
    URL,
    Map,
    Set,
    KSL_MEMBER_RE: /ksl/,
    VINTED_MEMBER_RE: /vinted/,
    WHATNOT_USER_RE: /whatnot/,
    supportedDealerCatalog: (url) => {
      const home = new URL(url);
      if (home.hostname === "www.diesel-depot.com")
        return {
          name: "Diesel Depot",
          homeUrl: home.origin + "/default.htm",
          sourceProfileUrl: home.origin + "/inventory/",
        };
      if (home.hostname === "www.schows.com")
        return {
          name: "Schow’s Truck & Equipment",
          homeUrl: home.origin + "/",
          sourceProfileUrl: home.origin + "/inventory/",
          sections: ["trucks", "trailers", "construction", "farm", "powersports", "attachments"],
        };
      return null;
    },
    isDealerCatalogHome: (url) => ["/", "/default.htm"].includes(new URL(url).pathname),
    isBotCheckPage() {},
    readerAccessRestriction() {},
    collectListingsFromPage() {},
    isFacebookMarketplaceIneligible: readerScope.isFacebookMarketplaceIneligible,
    FACEBOOK_PAGE_ACCESS_MESSAGE: "Facebook Pages can’t use Marketplace.",
    kslCollectFromMemberPage() {},
    vintedCollectFromProfile() {},
    whatnotCollectFromShop() {},
    dealerCollectInventoryPage() {},
    dealerClickNextPage() {},
    kslToImportItem: (i) => i,
    vintedToImportItem: (i) => i,
    whatnotToImportItem: (i) => i,
    dealerToImportItem: (i) => i,
    dealerCatalogKind: (url) => new URL(url).search.split("/").pop().split("?")[0],
    dealerCatalogHeadingMatches: () => true,
    dealerListingId: (u) => u.split("/").pop(),
    readerForSource: () => ({ idOf: (u) => u.split("/").pop() }),
    chrome: {
      windows: {
        create: async () => ({ id: 1, tabs: [{ id: 1 }] }),
        remove: async () => {
          removed++;
        },
      },
      tabs: {
        get: async () => ({ url: current }),
        update: async (_id, { url }) => {
          current = url;
          visits++;
        },
      },
    },
    autoScrollWhatnot: async () => ({ complete: true }),
    waitForPage: async () => true,
    exec: async (_id, fn) => (fn.name === "isBotCheckPage" ? false : pages[current]),
  });
  vm.runInContext(load("profile-scan.js"), c);
  return { c, profile, stats: () => ({ visits, removed }), setCurrent: (url) => (current = url) };
}

test("a failed profile check skips the next KSL seller and still reports another source", async () => {
  const h = profileHarness("KSL", {});
  let current = "";
  const update = h.c.chrome.tabs.update;
  h.c.chrome.tabs.update = async (id, value) => {
    current = value.url;
    return update(id, value);
  };
  h.c.exec = async (_id, fn) => {
    if (fn.name === "readerAccessRestriction") return null;
    if (fn.name === "isBotCheckPage") return current.includes("ksl.com");
    return { expected: 0, explicitEnd: true, items: [] };
  };
  h.c.waitForHuman = async () => false;
  h.c.readListingJobs = async () => {};
  h.c.refreshUnreadableReasons = () => [];
  const reports = [];
  h.c.chrome.tabs.sendMessage = async (_id, message) => reports.push(message.payload);
  await h.c.refreshSellerProfiles(1, "test", [
    { sourceProfileUrl: h.profile, targets: [] },
    { sourceProfileUrl: "https://classifieds.ksl.com/search/member/2", targets: [] },
    { sourceProfileUrl: "https://www.vinted.com/member/1", targets: [] },
  ]);
  assert.equal(h.stats().visits, 2);
  const results = reports.filter((r) => r.type === "gemlist-fb-profile-result");
  assert.equal(results.length, 3);
  assert.equal(results[0].report.scan.challenged, true);
  assert.equal(results[1].report.scan.complete, false);
  assert.equal(results[2].report.scan.complete, true);
  assert.equal(reports.at(-1).type, "gemlist-fb-refresh-result");
});
test("KSL follows seller-bound pagination and refuses cycles or wrong sellers", async () => {
  const p = "https://classifieds.ksl.com/search/member/1";
  const pages = {
    [p]: {
      recognized: true,
      expected: 2,
      items: [{ sourceUrl: "https://classifieds.ksl.com/listing/1" }],
      nextUrl: p + "?page=2",
    },
    [p + "?page=2"]: {
      recognized: true,
      expected: 2,
      items: [{ sourceUrl: "https://classifieds.ksl.com/listing/2" }],
    },
  };
  let h = profileHarness("KSL", pages);
  let result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(result.items.length, 2);
  assert.equal(result.scan.complete, true);
  assert.equal(h.stats().removed, 1);
  pages[p + "?page=2"].nextUrl = p;
  h = profileHarness("KSL", pages);
  result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(result.scan.complete, false);
  pages[p].nextUrl = "https://classifieds.ksl.com/search/member/2";
  h = profileHarness("KSL", pages);
  result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(result.scan.complete, false);
  assert.equal(h.stats().visits, 1);
});
test("Diesel Depot reconciles cumulative pages, not the size of its final page", async () => {
  const p = "https://www.diesel-depot.com/inventory/",
    a = p + "?/listings/for-sale/trucks",
    b = a + "?page=2";
  const h = profileHarness("Diesel Depot", {
    ["https://www.diesel-depot.com/default.htm"]: { sections: [a], items: [] },
    [a]: {
      recognized: true,
      heading: "Trucks",
      expected: 3,
      pageCount: 2,
      items: [{ sourceUrl: p + "1" }, { sourceUrl: p + "2" }],
      nextUrl: b,
    },
    [b]: {
      recognized: true,
      heading: "Trucks",
      expected: 3,
      pageCount: 1,
      items: [{ sourceUrl: p + "3" }],
    },
  });
  const result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(result.scan.complete, true);
  assert.equal(result.items.length, 3);
});
test("Diesel Depot follows the rendered Next Page button and keeps explicit empty sections", async () => {
  const p = "https://www.diesel-depot.com/inventory/";
  const home = "https://www.diesel-depot.com/default.htm";
  const trucks = p + "?/listings/for-sale/trucks/27";
  const page1 = p + "?/listings/search?ScopeCategoryIDs=27";
  const page2 = page1 + "&page=2";
  const empty = p + "?/listings/for-sale/farm-equipment/464";
  const pages = {
    [home]: { sections: [trucks, empty], items: [] },
    [page1]: {
      recognized: true,
      heading: "Trucks",
      expected: 2,
      pageCount: 1,
      items: [{ sourceUrl: p + "1" }],
      nextButton: true,
    },
    [page2]: {
      recognized: true,
      heading: "Trucks",
      expected: 2,
      pageCount: 1,
      items: [{ sourceUrl: p + "2" }],
    },
    [empty]: {
      recognized: true,
      heading: "Farm equipment",
      expected: 0,
      pageCount: 0,
      explicitEnd: true,
      items: [],
    },
  };
  const h = profileHarness("Diesel Depot", pages);
  h.c.dealerCatalogKind = (url) => (url.includes("farm-equipment") ? "farm" : "trucks");
  const update = h.c.chrome.tabs.update;
  h.c.chrome.tabs.update = (id, { url }) => update(id, { url: url === trucks ? page1 : url });
  h.c.waitForPage = async (_id, matches) => matches((await h.c.chrome.tabs.get()).url);
  const exec = h.c.exec;
  let clicks = 0;
  h.c.exec = async (id, fn) => {
    if (fn.name === "dealerClickNextPage") {
      clicks++;
      h.setCurrent(page2);
      return true;
    }
    return exec(id, fn);
  };
  const result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(result.sourceProfileUrl, p);
  assert.equal(result.scan.complete, true);
  assert.equal(result.items.length, 2);
  assert.equal(clicks, 1);
  assert.equal(h.stats().visits, 3);
});

test("Vinted count shortfall is incomplete, not absence evidence", async () => {
  const p = "https://www.vinted.com/member/1";
  const h = profileHarness("Vinted", {
    [p]: { expected: 300, items: [{ sourceUrl: "https://www.vinted.com/items/1" }] },
  });
  const result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(result.scan.complete, false);
});

test("Whatnot verified count completion differs from a partial shop", async () => {
  const p = "https://www.whatnot.com/user/test";
  const items = [{ sourceUrl: "https://www.whatnot.com/listing/1" }];
  const h = profileHarness("Whatnot", {
    [p + "/shop"]: { sourceProfileUrl: p, expected: 1, items },
  });
  const result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(result.scan.complete, true);
  assert.equal(result.scan.termination, "count");
});

test("Facebook stagnation is incomplete even after finding listings", async () => {
  const p = "https://www.facebook.com/marketplace/profile/test/";
  const h = profileHarness("Facebook", {
    [p]: {
      sourceProfileUrl: p,
      items: [{ sourceUrl: "https://www.facebook.com/marketplace/item/1" }],
    },
  });
  h.c.collectListingsFromPage = function collectListingsFromPage() {};
  h.c.collectFacebookSeller = (id) => h.c.exec(id, h.c.collectListingsFromPage);
  h.c.inferCategory = () => "general";
  const result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(result.scan.complete, false);
  assert.equal(result.items.length, 1);
});

test("a Facebook Page restriction stops seller discovery and leaves inventory unread", async () => {
  const profile = "https://www.facebook.com/marketplace/profile/test/";
  const h = profileHarness("Facebook", {});
  const update = h.c.chrome.tabs.update;
  h.c.chrome.tabs.update = (id) =>
    update(id, { url: "https://www.facebook.com/marketplace/ineligible/" });
  h.c.waitForPage = async (id, sameListing, _timeout, _settle, _interactive, redirect) => {
    const tab = await h.c.chrome.tabs.get(id);
    assert.equal(sameListing(tab.url), false);
    return redirect(tab);
  };
  h.c.exec = () => assert.fail("The blocked page should not reach extraction");
  const statuses = [];
  const result = await h.c.collectSellerScan(profile, h.c.profileScanConfig(profile), (status) =>
    statuses.push(status),
  );
  assert.equal(result.blockedReason, "marketplace_ineligible");
  assert.equal(result.scan.complete, false);
  assert.equal(result.items.length, 0);
  assert.deepEqual(h.stats(), { visits: 1, removed: 1 });
  assert.match(statuses[0], /Pages can’t use Marketplace/);
});

function kslPages(count) {
  const profile = "https://classifieds.ksl.com/search/member/1";
  const url = (n) => (n === 1 ? profile : `${profile}?page=${n}`);
  const pages = Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      url(i + 1),
      {
        recognized: true,
        sourceProfileUrl: profile,
        expected: count,
        items: [{ sourceUrl: `https://classifieds.ksl.com/listing/${i + 1}` }],
        nextUrl: i + 1 < count ? url(i + 2) : null,
      },
    ]),
  );
  return { profile, pages };
}

test("KSL continues through all 25 advertised pages beyond the former 20-page cap", async () => {
  const { profile, pages } = kslPages(25);
  const h = profileHarness("KSL", pages);
  const result = await h.c.collectSellerScan(profile, h.c.profileScanConfig(profile), () => {});
  assert.equal(result.pages, 25);
  assert.equal(result.items.length, 25);
  assert.equal(mayInferScanAbsence(result.scan), true);
});

test("standalone KSL import uses the same complete 25-page traversal", async () => {
  const { profile, pages } = kslPages(25);
  const h = profileHarness("KSL", pages);
  vm.runInContext(load("ksl.js"), h.c);
  let payload;
  h.c.overlay = async () => {};
  h.c.kslReadListings = async () => {};
  h.c.deliverImport = async (_tab, _say, _seller, batch) => {
    payload = batch;
  };
  await h.c.chrome.tabs.update(1, { url: profile });
  await h.c.runKsl(1);
  assert.equal(payload.items.length, 25);
  assert.equal(payload.scan.complete, true);
});

test("KSL 1000-page safety ceiling explicitly reports incomplete and forbids absence", async () => {
  const { profile, pages } = kslPages(1001);
  const h = profileHarness("KSL", pages);
  const notices = [];
  const result = await h.c.collectSellerScan(profile, h.c.profileScanConfig(profile), (s) =>
    notices.push(s),
  );
  assert.equal(result.pages, 1000);
  assert.equal(result.scan.termination, "incomplete");
  assert.equal(mayInferScanAbsence(result.scan), false);
  assert.equal(
    notices.some((s) => s.includes("safety ceiling 1000")),
    true,
  );
});

for (const site of ["KSL", "Vinted", "Whatnot"]) {
  for (const count of [1, 3]) {
    test(`${site} advertised total 2 cannot be overridden by end marker with ${count} distinct items`, async () => {
      const profile =
        site === "KSL"
          ? "https://classifieds.ksl.com/search/member/1"
          : site === "Vinted"
            ? "https://www.vinted.com/member/1"
            : "https://www.whatnot.com/user/test";
      const url = site === "Whatnot" ? profile + "/shop" : profile;
      const h = profileHarness(site, {
        [url]: {
          recognized: true,
          expected: 2,
          explicitEnd: true,
          items: Array.from({ length: count }, (_, i) => ({
            sourceUrl: `https://example.test/listing/${i}`,
          })),
        },
      });
      const result = await h.c.collectSellerScan(profile, h.c.profileScanConfig(profile), () => {});
      assert.equal(result.scan.complete, false);
      assert.equal(mayInferScanAbsence(result.scan), false);
    });
  }
}

test("Diesel Depot retains earlier advertised catalog total when final page count shrinks", async () => {
  const p = "https://www.diesel-depot.com/inventory/",
    a = p + "?/listings/for-sale/trucks",
    b = a + "?page=2";
  const h = profileHarness("Diesel Depot", {
    ["https://www.diesel-depot.com/default.htm"]: { sections: [a], items: [] },
    [a]: {
      recognized: true,
      heading: "Trucks",
      expected: 3,
      pageCount: 1,
      items: [{ sourceUrl: p + "1" }],
      nextUrl: b,
    },
    [b]: {
      recognized: true,
      heading: "Trucks",
      expected: 1,
      pageCount: 1,
      explicitEnd: true,
      items: [{ sourceUrl: p + "2" }],
    },
  });
  const result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(result.scan.complete, false);
  assert.equal(mayInferScanAbsence(result.scan), false);
});

test("Diesel Depot excess distinct inventory also fails catalog reconciliation", async () => {
  const p = "https://www.diesel-depot.com/inventory/",
    a = p + "?/listings/for-sale/trucks";
  const h = profileHarness("Diesel Depot", {
    ["https://www.diesel-depot.com/default.htm"]: { sections: [a], items: [] },
    [a]: {
      recognized: true,
      heading: "Trucks",
      expected: 1,
      pageCount: 2,
      items: [{ sourceUrl: p + "1" }, { sourceUrl: p + "2" }],
    },
  });
  const result = await h.c.collectSellerScan(p, h.c.profileScanConfig(p), () => {});
  assert.equal(mayInferScanAbsence(result.scan), false);
});

test("row application retains actionable server validation messages", async () => {
  const { runImportRows } = await import("../src/lib/import-refresh.ts");
  const result = await runImportRows(["claimed", "network"], async (id) => {
    throw new Error(
      id === "claimed"
        ? "The linked seller must verify their email and complete seller setup first."
        : "Failed to fetch",
    );
  });
  assert.match(result.failures[0].message, /must verify their email/);
  assert.match(result.failures[1].message, /Request interrupted/);
});

test("removed import sources cannot be handed to Refresh All or single-seller scans", async () => {
  const { scannableProfiles } = await import("../src/lib/import-refresh.ts");
  const profiles = [
    { sourceProfileUrl: "removed", syncPaused: false, archivedAt: "2026-10-22" },
    { sourceProfileUrl: "active", syncPaused: false },
  ];
  assert.deepEqual(
    scannableProfiles(profiles, null).profiles.map((p) => p.sourceProfileUrl),
    ["active"],
  );
  assert.equal(scannableProfiles(profiles, "removed").profiles.length, 0);
});

test("Whatnot keeps real-wheel pagination and detaches its debugger after reaching the advertised count", async () => {
  let count = 1;
  const calls = [];
  const c = vm.createContext({
    exec: async () => ({ expected: 3, count, y: 100, max: 100, width: 1000, height: 1000 }),
    sleep: async () => {},
    chrome: {
      debugger: {
        attach: async () => calls.push("attach"),
        sendCommand: async (_target, method, args) => {
          calls.push(method);
          if (args.deltaY > 0) count++;
        },
        detach: async () => calls.push("detach"),
      },
    },
  });
  const background = load("background.js");
  vm.runInContext(
    background.slice(
      background.indexOf("function whatnotShopStatus("),
      background.indexOf("// Runs inside the profile page."),
    ),
    c,
  );
  const result = await c.autoScrollWhatnot(1);
  assert.equal(result.complete, true);
  assert.equal(result.count, 3);
  assert.equal(calls[0], "attach");
  assert.ok(calls.includes("Input.dispatchMouseEvent"));
  assert.equal(calls.at(-1), "detach");
});

test("seller profiles accept matching hydrated content while subresources keep loading", async () => {
  const profile = "https://www.vinted.com/member/1";
  const h = profileHarness("Vinted", {
    [profile]: { expected: 1, items: [{ sourceUrl: "https://www.vinted.com/items/1" }] },
  });
  let checked = false;
  h.c.waitForPage = async (_tab, sameProfile, _timeout, _settle, allowInteractive) => {
    checked = true;
    assert.equal(allowInteractive, true);
    assert.equal(sameProfile(profile), true);
    assert.equal(sameProfile("https://www.vinted.com/member/2"), false);
    return true;
  };
  const result = await h.c.collectSellerScan(profile, h.c.profileScanConfig(profile), () => {});
  assert.equal(checked, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.scan.complete, true);
});

test("clearing a review row does not hide its still-live listing from seller counts", () => {
  const profile = "https://www.facebook.com/marketplace/profile/1/";
  const rows = [
    { status: "published", listing_id: "a", listing: { status: "active" } },
    { status: "discarded", listing_id: "b", listing: { status: "active" } },
    { status: "discarded", listing_id: null, listing: null },
    { status: "draft", listing_id: null, listing: null },
    { status: "needs_update", listing_id: "c", listing: { status: "active" } },
    {
      status: "possibly_removed",
      listing_id: "d",
      listing: { status: "cancelled" },
      last_applied_snapshot: { status: "cancelled" },
    },
  ].map((row) => ({ ...row, source_profile_url: profile }));
  assert.deepEqual(countImportedSellerListings(rows).get(profile), {
    published: 3,
    offline: 1,
    open: 2,
  });
});

test("Schow’s refresh verifies all six sections and deduplicates the same listing across them", async () => {
  const home = "https://www.schows.com/";
  const profile = home + "inventory/";
  const kinds = ["trucks", "trailers", "construction", "farm", "powersports", "attachments"];
  const sections = kinds.map((kind) => profile + "?/listings/" + kind);
  const pages = {
    [home]: { sections: [...sections, sections[0] + "?source=duplicate-nav"], items: [] },
  };
  for (const section of sections) {
    pages[section] = {
      recognized: true,
      expected: 1,
      pageCount: 1,
      items: [{ sourceUrl: profile + "?/listing/for-sale/227557197" }],
    };
  }
  let h = profileHarness("Schow’s Truck & Equipment", pages);
  let result = await h.c.collectSellerScan(profile, h.c.profileScanConfig(profile), () => {});
  assert.equal(result.scan.complete, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.pages, 7);

  pages[home].sections = sections.slice(0, 5);
  h = profileHarness("Schow’s Truck & Equipment", pages);
  result = await h.c.collectSellerScan(profile, h.c.profileScanConfig(profile), () => {});
  assert.equal(result.scan.complete, false);
});
