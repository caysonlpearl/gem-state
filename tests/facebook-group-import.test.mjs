import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const context = { module: { exports: {} } };
const workerScript = readFileSync(
  new URL("../tools/fb-import-extension/group-import.js", import.meta.url),
  "utf8",
);
runInNewContext(workerScript, context);

const {
  groupImportClock,
  groupPostDateRange,
  groupListingCandidates,
  selectGroupPosts,
  groupAccessPause,
} = context.module.exports;

const local = (value) => JSON.parse(JSON.stringify(value));

test("daily group scans follow Boise time in winter and summer", () => {
  for (const time of ["2026-12-03T15:00:00Z", "2026-07-03T14:00:00Z"]) {
    const now = groupImportClock(new Date(time));
    assert.equal(now.hour, 8);
    assert.equal(now.day, time.slice(0, 10));
  }
});

test("group shares use the rolling 24-hour cutoff and account for rounded timestamps", () => {
  const now = Date.parse("2026-12-03T22:30:00Z");
  const cutoff = now - 24 * 60 * 60 * 1000;
  assert.equal(groupPostDateRange("7\u034fm\u034f", now).latest, now - 7 * 60 * 1000);
  assert.equal(groupPostDateRange("Just\u00a0now", now).latest, now);

  assert.equal(groupPostDateRange("an hour ago", now).latest, now - 60 * 60 * 1000);
  assert.equal(groupPostDateRange("about a minute ago", now).latest, now - 60_000);
  assert.equal(groupPostDateRange("Loading", now), null);

  const posts = [
    { postId: "10", label: "" },
    { postId: "11", label: "23h" },
    { postId: "12", label: "2026-12-02T22:30:00Z" },
    { postId: "13", label: "24h" },
    { postId: "14", label: "2026-12-02T22:29:59Z" },
  ];
  assert.deepEqual(local(selectGroupPosts(posts, cutoff, now)), {
    eligible: posts.slice(0, 3),
    metDateBoundary: true,
    unverified: [],
  });
});

test("a permalink date verifies a sale card hidden behind the feed's timestamp placeholder", () => {
  const now = Date.parse("2026-12-04T16:00:00Z");
  const since = now - 24 * 60 * 60 * 1000;
  const posts = [
    { postId: "10", label: "4m", listings: [] },
    { postId: "11", label: "", listings: ["501"] },
    { postId: "12", label: "", listings: ["502"] },
    { postId: "13", label: "2d", listings: ["503"] },
    { postId: "14", label: "", listings: ["504"] },
  ];
  const before = selectGroupPosts(posts, since, now);
  assert.deepEqual(local(before.unverified), posts.slice(1, 3));
  posts[2].label = "9h";
  const after = selectGroupPosts(posts, since, now);
  assert.deepEqual(local(after.eligible), posts.slice(0, 3));
  assert.deepEqual(local(after.unverified), []);
  assert.equal(after.metDateBoundary, true);
});

test("one failed group read does not clear Facebook's pause on tomorrow's run", () => {
  assert.equal(groupAccessPause({ accessIssue: "challenge_detected" }), "challenge_detected");
  assert.equal(groupAccessPause({ groups: [{ issue: "rate_limited" }] }), "rate_limited");
  assert.equal(groupAccessPause({ groups: [{ issue: "date_unverified" }] }), null);
  assert.equal(groupAccessPause({ accessIssue: null, groups: [{ issue: null }] }), null);
});

test("an undated group card produces a saved listing report once the post date is fetched", async () => {
  const journal = { last: null, pending: [] };
  const urls = new Map();
  const scrolled = new Set();
  const day = "2026-12-04T16:00:00Z";
  let postDatesRead = 0;
  const worker = {
    Date: class extends Date {
      constructor(value = day) {
        super(value);
      }
      static now() {
        return Date.parse(day);
      }
    },
    chrome: {
      windows: {
        create: async () => {
          const id = urls.size + 1;
          urls.set(id, "about:blank");
          return { id, tabs: [{ id }] };
        },
        remove: async () => {},
      },
      tabs: {
        update: async (id, { url }) => {
          urls.set(id, url);
          scrolled.delete(id);
        },
        get: async (id) => ({ url: urls.get(id) }),
      },
    },
    trackImportReader: () => {},
    updateImportRun: () => {},
    refreshJournal: async (_key, change) => {
      change(journal);
    },
    waitForPage: async () => true,
    sleep: async () => {},
    readerAccessRestriction: () => {},
    isBotCheckPage: () => {},
    exec: async (id, fn, args) => {
      if (fn.name !== "readFacebookGroupPage") return false;
      if (args?.[1] === "post-date") {
        postDatesRead++;
        return "8m";
      }
      if (args?.[1] === "scroll") {
        scrolled.add(id);
        return true;
      }
      const posts = [{ postId: "202", author: "111", label: "", listings: ["501", "502"] }];
      if (scrolled.has(id)) posts.push({ postId: "203", label: "3d", listings: [] });
      return { sorted: true, y: Number(scrolled.has(id)), posts };
    },
    readerForSource: () => ({}),
    inferCategory: () => "home-garden",
    readListingJobs: async (jobs) => {
      assert.equal(jobs.length, 2);
      Object.assign(jobs[1].item, { vehicleExcluded: true });
      Object.assign(jobs[0].item, {
        sourceProfileUrl: "https://www.facebook.com/marketplace/profile/111/",
        title: "Blanket",
        priceCents: 6500,
        photoUrls: ["https://example.test/blanket.jpg"],
      });
    },
  };
  await runInNewContext(
    `${workerScript}\nrunFacebookGroupImport("https://onbluebird.com", "fixture", [], {
      retryListings: [{ id: "500", authors: ["111"], expiresAt: Date.now() - 1 }],
    });`,
    worker,
  );
  assert.equal(postDatesRead, 3);
  assert.equal(journal.last.phase, "completed");
  assert.equal(journal.last.vehicles, 1);
  assert.equal(journal.last.unread, 0);
  assert.equal(journal.last.retryListings.length, 0);
  assert.equal(journal.pending.length, 1);
  assert.equal(journal.pending[0].report.results[0].title, "Blanket");
  assert.equal(journal.pending[0].report.results[0].priceCents, 6500);
});

test("a group scan waits for slow pages and continues past 150 scrolls to the cutoff", async () => {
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
        // The next page loads after roughly ten seconds at the bottom.
        if (moved === 6 && stalls++ < 16) return true;
        moved++;
        return true;
      }
      return {
        // Facebook can remove the sort control once it is far above the viewport.
        sorted: moved < 12 ? true : null,
        y: moved * 600,
        height: (moved + 1) * 600,
        posts: [
          {
            postId: String(moved + 1000),
            author: "111",
            label: moved >= 200 ? "25h" : "10h",
            listings: [String(moved + 5000)],
          },
        ],
      };
    },
  };
  const result = await runInNewContext(
    `${workerScript}\nscanFacebookGroup(1, 2, "123", Date.now() - 24 * GROUP_HOUR_MS);`,
    worker,
  );
  assert.equal(result.complete, true);
  assert.equal(result.posts.length, 200);
  assert.equal(result.posts.at(-1).listings[0], "5199");
  assert.equal(moved, 200);
});

test("cross-posts become one read with verified poster candidates and opt-outs excluded", () => {
  const groups = [
    { posts: [{ author: "100", listings: ["500"] }, { listings: [] }] },
    {
      posts: [
        { author: "100", listings: ["500"] },
        { author: "101", listings: ["500"] },
        { author: "102", listings: ["601"] },
        { listings: ["602"] },
      ],
    },
  ];
  const result = groupListingCandidates(groups, new Set(["102"]));
  assert.deepEqual([...result.candidates.keys()], ["500"]);
  assert.deepEqual([...result.candidates.get("500")], ["100", "101"]);
  assert.equal(result.withoutSeller, 1);
  assert.equal(result.otherPosts, 1);
});
