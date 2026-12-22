import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const context = { module: { exports: {} } };
const workerScript = readFileSync(
  new URL("../tools/fb-import-extension/group-import.js", import.meta.url),
  "utf8",
);
const readerScope = {};
runInNewContext(
  readFileSync(new URL("../tools/fb-import-extension/paced-reader.js", import.meta.url), "utf8"),
  readerScope,
);
function runGroupInContext(script, scope) {
  scope.isFacebookMarketplaceIneligible = readerScope.isFacebookMarketplaceIneligible;
  return runInNewContext(script, scope);
}
runGroupInContext(workerScript, context);

const { groupImportClock, groupAccessPause } = context.module.exports;

test("daily group scans follow Boise time in winter and summer", () => {
  for (const time of ["2026-12-03T15:00:00Z", "2026-07-03T14:00:00Z"]) {
    const now = groupImportClock(new Date(time));
    assert.equal(now.hour, 8);
    assert.equal(now.day, time.slice(0, 10));
  }
});

test("one failed group read does not clear Facebook's pause on tomorrow's run", () => {
  assert.equal(groupAccessPause({ accessIssue: "challenge_detected" }), "challenge_detected");
  assert.equal(groupAccessPause({ groups: [{ issue: "rate_limited" }] }), "rate_limited");
  assert.equal(
    groupAccessPause({ groups: [{ issue: "marketplace_ineligible" }] }),
    "marketplace_ineligible",
  );
  assert.equal(groupAccessPause({ groups: [{ issue: "date_unverified" }] }), null);
  assert.equal(groupAccessPause({ accessIssue: null, groups: [{ issue: null }] }), null);
});

test("the latest 50 are selected in each group even when Chrome interrupts the listing reads", async () => {
  const common = "100";
  const journal = { last: null, pending: [] };
  const urls = new Map();
  const groupOffsets = new Map([
    ["197750413694400", 1000],
    ["411251512316609", 2000],
    ["159795574202176", 3000],
  ]);
  const opened = [];
  const read = [];
  let batches = 0;
  const worker = {
    Date,
    chrome: {
      windows: {
        create: async (options) => {
          assert.equal(options.focused, true);
          return { id: 1, tabs: [{ id: 1 }] };
        },
        remove: async () => {},
      },
      tabs: {
        update: async (id, { url }) => {
          opened.push(url);
          urls.set(id, url);
        },
        get: async (id) => ({ url: urls.get(id) }),
      },
    },
    trackImportReader: () => {},
    updateImportRun: () => {},
    refreshJournal: async (_key, change) => {
      if (change) change(journal);
      return structuredClone(journal);
    },
    waitForPage: async () => true,
    sleep: async () => {},
    readerAccessRestriction: () => {},
    isBotCheckPage: () => {},
    exec: async (id, fn) => {
      if (fn.name !== "readFacebookGroupPage") return false;
      const groupId = urls.get(id).split("/").at(-2);
      const offset = groupOffsets.get(groupId);
      const posts = [
        { author: "222", listings: ["9000"] },
        { author: "111", listings: [common] },
        { author: "111", listings: [common] },
        ...Array.from({ length: 81 }, (_, index) => ({
          author: "111",
          listings: [String(index + offset)],
        })),
      ];
      return { sorted: true, y: 0, height: 1000, posts };
    },
    readerForSource: () => ({}),
    listingIdFromUrl: (url) => url.split("/").at(-2),
    inferCategory: () => "furniture",
    readListingJobs: async (jobs) => {
      assert.equal(
        opened.length,
        3,
        "all group feeds are collected before opening listing readers",
      );
      if (++batches === 2) throw new Error("Simulated Chrome interruption");
      for (const { item } of jobs) {
        const id = item.sourceUrl.split("/").at(-2);
        read.push(id);
        if (["1000", "2000", "3000"].includes(id)) {
          item.vehicleExcluded = true;
          continue;
        }
        Object.assign(item, {
          sourceProfileUrl: "https://www.facebook.com/marketplace/profile/111/",
          title: `Listing ${id}`,
          priceCents: 6500,
          photoUrls: ["https://example.test/photo.jpg"],
        });
      }
    },
  };
  await runGroupInContext(
    `${workerScript}\nrunFacebookGroupImport("https://onbluebird.com", "fixture", ["222"], {
      retryListings: [{ id: "9999", authors: ["111"], expiresAt: Date.now() + 5000 }],
    });`,
    { ...worker },
  );
  assert.equal(journal.last.phase, "failed");
  assert.ok(journal.groupCheckpoint.plans[0].selected.length > 0);
  assert.ok(journal.pending[0].report.results.length > 0);
  await runGroupInContext(
    `${workerScript}\nrunFacebookGroupImport("https://onbluebird.com", "resumed", ["222"], previous);`,
    { ...worker, previous: structuredClone(journal.last) },
  );
  assert.equal(journal.last.phase, "completed");
  assert.equal(journal.groupCheckpoint, undefined);
  assert.deepEqual(
    Array.from(journal.last.groups, (group) => group.listingCount),
    [50, 50, 50],
  );
  assert.equal(journal.last.vehicles, 3);
  assert.equal(journal.last.unread, 0);
  assert.equal(opened.length, 3);
  assert.ok(opened.every((url) => /^https:\/\/www\.facebook\.com\/groups\/\d+\/$/.test(url)));
  assert.equal(read.filter((id) => id === common).length, 1);
  assert.equal(read.includes("9000"), false);
  assert.equal(read.includes("9999"), false);
  assert.equal(read.includes("1049"), true);
  assert.equal(read.includes("1050"), false);
  assert.equal(journal.pending.length, 1);
  assert.equal(journal.pending[0].vehicleFilterApplied, true);
  assert.equal(journal.pending[0].requestId, "resumed");
  assert.equal(journal.pending[0].report.results.length, 148);
  assert.equal(journal.pending[0].report.results[0].title, "Listing 100");
});

test("the document scrolls through the window while an inner scrolling column scrolls itself", () => {
  const calls = [];
  const window = {
    scrollBy: (options) => calls.push(["window", options.top]),
  };
  const root = { clientHeight: 1000, scrollHeight: 2000 };
  const feed = {
    parentElement: root,
    clientHeight: 500,
    scrollHeight: 500,
    querySelectorAll: () => [],
    scrollBy: (options) => calls.push(["feed", options.top]),
  };
  const scope = {
    window,
    innerHeight: 1000,
    location: { hostname: "www.facebook.com", pathname: "/groups/123/" },
    document: { querySelector: () => feed, scrollingElement: root },
    getComputedStyle: () => ({ overflowY: "auto" }),
  };
  runGroupInContext(`${workerScript}\nreadFacebookGroupPage("123", "scroll");`, { ...scope });
  feed.scrollHeight = 1000;
  runGroupInContext(`${workerScript}\nreadFacebookGroupPage("123", "scroll");`, { ...scope });
  assert.deepEqual(calls, [
    ["window", 800],
    ["feed", 400],
  ]);
});

test("a group scan waits for a slow page and keeps the confirmed sort after its control disappears", async () => {
  let now = Date.parse("2026-12-04T16:00:00Z");
  let moved = 0;
  let stalls = 0;
  const worker = {
    Date: class extends Date {
      static now() {
        return now;
      }
    },
    chrome: {
      tabs: {
        update: async () => {},
        get: async () => ({ url: "https://www.facebook.com/groups/123/" }),
      },
    },
    waitForPage: async () => true,
    sleep: async (ms) => {
      now += ms;
    },
    readerAccessRestriction: () => {},
    isBotCheckPage: () => {},
    exec: async (_id, fn, [, action] = []) => {
      if (fn.name !== "readFacebookGroupPage") return false;
      if (action === "scroll") {
        if (moved === 6 && stalls++ < 43) return true;
        moved++;
        return true;
      }
      return {
        sorted: moved < 12 ? true : null,
        y: moved * 600,
        height: (moved + 1) * 600,
        posts: [{ author: "111", listings: [String(moved + 5000)] }],
      };
    },
  };
  const result = await runGroupInContext(
    `${workerScript}\ncollectFacebookGroupLinks(1, "123", new Set(), new Set(), () => {});`,
    worker,
  );
  assert.equal(result.issue, null);
  assert.equal(result.candidates.length, 80);
  assert.equal(moved, 79);
});

test("a group scan records a short feed when Facebook stops loading before 50", async () => {
  let now = Date.parse("2026-12-04T16:00:00Z");
  const worker = {
    Date: class extends Date {
      static now() {
        return now;
      }
    },
    chrome: {
      tabs: {
        update: async () => {},
        get: async () => ({ url: "https://www.facebook.com/groups/123/" }),
      },
    },
    waitForPage: async () => true,
    sleep: async (ms) => {
      now += ms;
    },
    readerAccessRestriction: () => {},
    isBotCheckPage: () => {},
    exec: async (_id, fn, [, action] = []) =>
      fn.name !== "readFacebookGroupPage"
        ? false
        : action === "scroll"
          ? true
          : {
              sorted: true,
              y: 0,
              height: 1000,
              posts: [{ author: "111", listings: ["5000"] }],
            },
  };
  const result = await runGroupInContext(
    `${workerScript}\ncollectFacebookGroupLinks(1, "123", new Set(), new Set(), () => {});`,
    worker,
  );
  assert.equal(result.issue, "feed_short");
  assert.equal(result.candidates.length, 1);
});

test("a saved report without the vehicle check stays stored but is not offered for staging", async () => {
  const sourceProfileUrl = "https://www.facebook.com/marketplace/profile/111/";
  const older = { requestId: "older", report: { sourceProfileUrl, results: [] } };
  const fresh = {
    requestId: "fresh",
    report: { sourceProfileUrl, results: [] },
    vehicleFilterApplied: true,
  };
  const pending = [older, fresh];
  const worker = {
    chrome: { storage: { local: { get: async () => ({}) } } },
    refreshJournalStatus: async () => ({
      last: null,
      pending: pending.map((entry) => ({
        requestId: entry.requestId,
        sourceProfileUrl,
        vehicleFilterApplied: entry.vehicleFilterApplied,
      })),
    }),
    refreshJournal: async () => ({ pending }),
    importRunStatus: () => null,
  };
  const load = (command) =>
    runGroupInContext(
      `${workerScript}\ngroupImportCommand("https://onbluebird.com", 1, ${JSON.stringify(command)});`,
      { ...worker },
    );
  const status = await load({ command: "status" });
  assert.equal(status.priorBatches, 1);
  assert.deepEqual(
    Array.from(status.pending, (entry) => entry.requestId),
    ["fresh"],
  );
  const pendingOld = await load({ command: "report", requestId: "older", sourceProfileUrl });
  const pendingFresh = await load({ command: "report", requestId: "fresh", sourceProfileUrl });
  assert.equal(pendingOld.report, null);
  assert.equal(pendingFresh.report, fresh.report);
  assert.deepEqual(pending, [older, fresh]);
});
