import test from "node:test";
import assert from "node:assert/strict";
import {
  createSitemapSnapshots,
  SITEMAP_FRESH_MS,
  SITEMAP_MAX_STALE_MS,
} from "../src/lib/sitemap-snapshot.ts";

const xml = (n) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset>${"<url/>".repeat(n)}</urlset>\n`;
function fixture(saved) {
  let now = 1_000_000_000;
  const store = {
    saved,
    writes: 0,
    async read() { return this.saved; },
    async write(snapshot) { this.writes++; this.saved = snapshot; },
  };
  const snapshots = createSitemapSnapshots(store, () => now);
  return { store, snapshots, now: () => now, advance: (ms) => { now += ms; } };
}
const savedAt = (generatedAt, urls = 3) => ({ version: 1, scope: "full", generatedAt, urls, xml: xml(urls) });

test("a failed vehicle read serves the last complete sitemap instead of an error", async () => {
  const f = fixture(savedAt(1_000_000_000 - SITEMAP_FRESH_MS - 1));
  const served = await f.snapshots.serve("full", async () => ({ stage: "vehicles" }));
  assert.equal(served.source, "last-good");
  assert.equal(served.snapshot.urls, 3);
  assert.equal(f.store.writes, 0);
});

test("a recent complete sitemap is reused without rebuilding", async () => {
  const f = fixture(savedAt(1_000_000_000 - SITEMAP_FRESH_MS + 1000));
  const served = await f.snapshots.serve("full", async () => assert.fail("must not rebuild"));
  assert.equal(served.source, "saved");
});

test("a successful build replaces the saved copy", async () => {
  const f = fixture(savedAt(1_000_000_000 - SITEMAP_FRESH_MS - 1));
  const served = await f.snapshots.serve("full", async () => ({ xml: xml(5), urls: 5 }));
  assert.equal(served.source, "built");
  assert.equal(f.store.saved.urls, 5);
  assert.equal(f.store.saved.generatedAt, f.now());
});

test("with nothing saved, or only a copy past its limit or for another view, a failure stays unavailable", async () => {
  for (const saved of [
    null,
    savedAt(1_000_000_000 - SITEMAP_MAX_STALE_MS - 1),
    { ...savedAt(1_000_000_000 - SITEMAP_FRESH_MS - 1), scope: "listings" },
    { ...savedAt(1_000_000_000 - SITEMAP_FRESH_MS - 1), xml: "<?xml ?><urlset><url/>" },
  ]) {
    const served = await fixture(saved).snapshots.serve("full", async () => ({ stage: "vehicles" }));
    assert.deepEqual(served, { stage: "vehicles" });
  }
});

test("an incomplete or throwing build is never saved or served", async () => {
  const f = fixture(null);
  assert.deepEqual(await f.snapshots.serve("full", async () => ({ xml: "<?xml ?><urlset>", urls: 2 })), { stage: "incomplete" });
  assert.deepEqual(await f.snapshots.serve("full", async () => { throw new Error("x"); }), { stage: "build" });
  assert.equal(f.store.writes, 0);
});

test("a stale complete sitemap is served immediately while a rebuild runs in the background", async () => {
  const f = fixture(savedAt(1_000_000_000 - SITEMAP_FRESH_MS - 1));
  let release;
  const started = new Promise((resolve) => { release = resolve; });
  const scheduled = [];
  const served = await f.snapshots.serve(
    "full",
    async () => {
      await started;
      return { xml: xml(5), urls: 5 };
    },
    (task) => scheduled.push(task),
  );
  assert.equal(served.source, "last-good");
  assert.equal(served.snapshot.urls, 3);
  assert.equal(f.store.writes, 0);
  release();
  await Promise.all(scheduled);
  assert.equal(f.store.saved.urls, 5);
});

test("simultaneous requests share one build, and a storage outage does not block a complete sitemap", async () => {
  const f = fixture(null);
  f.store.read = async () => { throw new Error("down"); };
  f.store.write = async () => { throw new Error("down"); };
  let builds = 0;
  const build = async () => { builds++; await new Promise((r) => setTimeout(r, 10)); return { xml: xml(2), urls: 2 }; };
  const [a, b] = await Promise.all([f.snapshots.serve("full", build), f.snapshots.serve("full", build)]);
  assert.equal(builds, 1);
  assert.equal(a.source, "built");
  assert.equal(b.snapshot.urls, 2);
});
