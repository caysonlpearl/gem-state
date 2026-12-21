import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { withCatalogReadDeadline } from "../src/lib/catalog-read-deadline.ts";
import { OPENWEBNINJA_ID } from "../src/lib/openwebninja-contract.ts";
import { MARKETCHECK_ID } from "../src/lib/marketcheck-contract.ts";
import { listingPhotoUrl } from "../src/lib/listing-photo-url.ts";
import { dealerListingCoverUrl } from "../src/lib/listing-card-image.ts";

const source = readFileSync(
  new URL("../src/routes/media.listings.$listingId.$photo.ts", import.meta.url),
  "utf8",
);
const script = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const date = (days) => new Date(Date.now() + days * 86400000).toISOString();
function fixture({
  row,
  error = null,
  signFailure = false,
  signMissing = false,
  thumbnailMissing = false,
  stalled = false,
  partnerListing = null,
  partnerFailure = false,
  readThumbnail,
  readDealerThumbnail,
} = {}) {
  const state = {
    reads: 0,
    filters: [],
    signs: [],
    signal: null,
    retry: null,
    columns: null,
    partners: [],
  };
  const partnerDetail = async (key, options) => {
    state.partners.push({ key, options });
    if (partnerFailure) throw new Error("Private provider failure");
    return partnerListing;
  };
  const record =
    row === undefined
      ? {
          status: "active",
          expires_at: date(2),
          sold_at: null,
          listing_media: [
            { storage_path: "seller/second.jpg", position: 1 },
            { storage_path: "seller/first.jpg", position: 0 },
          ],
        }
      : row;
  const db = {
    from(table) {
      assert.equal(table, "asks");
      state.reads++;
      const q = {
        select(columns) {
          state.columns = columns;
          return q;
        },
        abortSignal(signal) {
          state.signal = signal;
          return q;
        },
        retry(value) {
          state.retry = value;
          return q;
        },
        maybeSingle() {
          if (stalled)
            return new Promise((_resolve, reject) =>
              state.signal.addEventListener(
                "abort",
                () => reject(new Error("Offline interrupted SELECT")),
                { once: true },
              ),
            );
          return Promise.resolve({ data: record, error });
        },
      };
      for (const name of ["eq", "in", "not"])
        q[name] = (...args) => {
          state.filters.push([name, ...args]);
          return q;
        };
      return q;
    },
  };
  const exports = {};
  vm.runInNewContext(script, {
    exports,
    require(name) {
      if (name === "@tanstack/react-router") return { createFileRoute: () => (v) => v };
      if (name === "@/integrations/supabase/client.server") return { supabaseAdmin: db };
      if (name === "@/lib/catalog-read-deadline") return { withCatalogReadDeadline };
      if (name === "@/lib/openwebninja-contract") return { OPENWEBNINJA_ID };
      if (name === "@/lib/marketcheck-contract") return { MARKETCHECK_ID };
      if (name === "@/lib/listing-photo-url") return { listingPhotoUrl };
      if (name === "@/lib/openwebninja-listings.server")
        return { openWebNinjaDetail: partnerDetail };
      if (name === "@/lib/marketcheck.server") return { marketCheckDetail: partnerDetail };
      if (name === "@/lib/dealer-feed.server") return { dealerFeedDetail: partnerDetail };
      if (name === "@/lib/dealer-card-photo.server")
        return { readDealerCardPhoto: readDealerThumbnail };
      if (name === "@/lib/classifieds.functions") return { ENDED_LISTING_RETENTION_DAYS: 60 };
      if (name === "@/lib/photo-storage-access")
        return {
          getPhotoStorageModule: async () => ({
            readHomepageListingThumbnail: readThumbnail ?? (async () => undefined),
            signPrivatePhotoUrls: async (bucket, paths, _expiry, thumbnail = false) => {
              state.signs.push({ bucket, paths, thumbnail });
              if (signFailure) throw new Error("Offline signing detail must stay private");
              return signMissing || (thumbnail && thumbnailMissing)
                ? new Map()
                : new Map(
                    paths.map((path) => [
                      path,
                      "https://storage.invalid/" + (thumbnail ? "thumb/" : "") + path,
                    ]),
                  );
            },
          }),
        };
      throw Error("Unexpected import " + name);
    },
    Response,
    Headers,
    console: { error() {} },
    Date,
    Number,
    URL,
  });
  return {
    state,
    render: (listingId = id, photo = "0", query = "") =>
      exports.Route.server.handlers.GET({
        params: { listingId, photo },
        request: new Request(
          "https://onbluebird.com/media/listings/" + listingId + "/" + photo + query,
        ),
      }),
  };
}
test("a homepage lead serves the verified thumbnail after the public listing check", async () => {
  const requests = [];
  const get = async (path) => {
    requests.push(path);
    return { bytes: new TextEncoder().encode("thumbnail"), contentType: "image/webp" };
  };
  const query = "?size=card&delivery=direct";
  const direct = await fixture({ readThumbnail: get }).render(id, "0", query);
  assert.equal(direct.status, 200);
  assert.equal(direct.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(await direct.text(), "thumbnail");
  assert.deepEqual(requests, ["seller/first.jpg"]);
  const fallback = await fixture().render(id, "0", query);
  assert.equal(fallback.status, 302);
  assert.match(fallback.headers.get("Location"), /\/thumb\//);
  assert.equal((await fixture({ row: null, readThumbnail: get }).render(id, "0", query)).status, 404);
  assert.equal((await fixture({ readThumbnail: get }).render(id, "1", query)).status, 302);
  assert.equal(requests.length, 1);
});
test("malformed stable photo identifiers and invalid indexes perform zero source reads", async () => {
  const f = fixture();
  for (const [key, index] of [
    ["------------------------------------", "0"],
    ["not-an-id", "0"],
    [id, "-1"],
    [id, "20"],
    [id, "1.5"],
  ]) {
    const r = await f.render(key, index);
    assert.equal(r.status, 404);
    assert.equal(r.headers.get("Cache-Control"), "no-store");
  }
  assert.equal(f.state.reads, 0);
  assert.equal(f.state.signs.length, 0);
});
test("previously advertised partner URLs redirect to public gallery photos using saved inventory only", async () => {
  for (const key of [
    "openwebninja-113847999",
    "marketcheck-fsbo-2C3CDZBG7FH805437-c24cd85c-6222",
  ]) {
    const f = fixture({
      partnerListing: {
        id: key,
        externalHome: key.startsWith("openwebninja-") ? { source: "OpenWeb Ninja" } : undefined,
        externalVehicle: key.startsWith("marketcheck-") ? {} : undefined,
        images: [
          { url: "https://images.example/house.jpg" },
          { url: "https://images.example/second.jpg" },
        ],
      },
    });
    const response = await f.render(key, "1");
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("Location"), "https://images.example/second.jpg");
    assert.equal(f.state.reads, 0);
    assert.equal(f.state.signs.length, 0);
    assert.equal(f.state.partners.length, 1);
    if (key.startsWith("marketcheck-")) assert.equal(f.state.partners[0].options.cacheOnly, true);
  }
});
test("only eligible public AutoManager cards use the resized cover and keep their gallery photo", async () => {
  const key = `dealerfeed-${id}`;
  const source = "https://automanager.blob.core.windows.net/wmphotos/123456/0123456789abcdef0123456789abcdef/0123456789_800_overlay.jpg";
  assert.equal(dealerListingCoverUrl(key, source), `/media/listings/${key}/0?size=card`);
  assert.equal(dealerListingCoverUrl(id, source), null);
  assert.equal(dealerListingCoverUrl(key, source + "?signed=fixture"), null);
  assert.equal(dealerListingCoverUrl(key, source.replace(".windows.net", ".windows.net.example")), null);

  const photos = [];
  const partnerListing = { externalVehicle: {}, images: [{ url: source }] };
  const f = fixture({
    partnerListing,
    readDealerThumbnail: async (url) => {
      photos.push(url);
      return { bytes: new TextEncoder().encode("small cover"), contentType: "image/jpeg" };
    },
  });
  const card = await f.render(key, "0", "?size=card");
  assert.equal(card.status, 200);
  assert.equal(await card.text(), "small cover");
  assert.equal(card.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(photos, [source]);
  assert.equal((await f.render(key, "0")).headers.get("Location"), source);
  assert.deepEqual(photos, [source]);
  assert.equal((await fixture().render(key, "0", "?size=card")).status, 404);
  const fallback = fixture({ partnerListing, readDealerThumbnail: async () => { throw Error("Unavailable"); } });
  assert.equal((await fallback.render(key, "0", "?size=card")).headers.get("Location"), source);
});

test("missing, unsafe or temporarily unavailable partner photos keep distinct responses", async () => {
  const key = "openwebninja-113847999";
  for (const options of [
    {},
    { partnerListing: { externalHome: {}, images: [] } },
    { partnerListing: { externalHome: {}, images: [{ url: "javascript:alert(1)" }] } },
    {
      partnerListing: {
        externalHome: {},
        images: [{ url: "https://secret@images.example/photo.jpg" }],
      },
    },
  ])
    assert.equal((await fixture(options).render(key)).status, 404);
  const f = fixture({ partnerFailure: true });
  const response = await f.render(key);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.text()).includes("Private"), false);
  const invalid = fixture();
  assert.equal((await invalid.render(key, "20")).status, 404);
  assert.equal(invalid.state.partners.length, 0);
});
test("active photo redirects preserve order and all public visibility predicates with one bounded read", async () => {
  const f = fixture();
  const r = await f.render(id, "1");
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "https://storage.invalid/seller/second.jpg");
  assert.equal(r.headers.get("Cache-Control"), "public, max-age=600");
  assert.equal(f.state.reads, 1);
  assert.equal(f.state.retry, false);
  assert.ok(f.state.signal instanceof AbortSignal);
  assert.match(f.state.columns, /sold_at/);
  for (const filter of [
    ["eq", "id", id],
    ["eq", "is_demo", false],
    ["not", "approved_at", "is", null],
    ["eq", "products.status", "published"],
  ])
    assert.ok(f.state.filters.some((v) => JSON.stringify(v) === JSON.stringify(filter)));
  assert.deepEqual(JSON.parse(JSON.stringify(f.state.filters.find((v) => v[0] === "in"))), [
    "in",
    "status",
    ["active", "expired", "cancelled"],
  ]);
});
test("genuine missing rows/photos and removed or old archives remain 404 without signing", async () => {
  for (const row of [
    null,
    { status: "active", expires_at: date(2), listing_media: [] },
    { status: "cancelled", expires_at: date(2), sold_at: null },
    { status: "expired", expires_at: date(-61), sold_at: null },
    { status: "cancelled", expires_at: date(2), sold_at: date(-61) },
  ]) {
    const f = fixture({ row });
    assert.equal((await f.render()).status, 404);
    assert.equal(f.state.signs.length, 0);
    assert.equal(f.state.reads, 1);
  }
});
test("recent sold and expired photos remain readable without a second database query", async () => {
  for (const changes of [
    { status: "cancelled", expires_at: date(2), sold_at: date(-2) },
    { status: "expired", expires_at: date(-2), sold_at: null },
  ]) {
    const f = fixture({
      row: { ...changes, listing_media: [{ storage_path: "seller/first.jpg", position: 0 }] },
    });
    assert.equal((await f.render()).status, 302);
    assert.equal(f.state.reads, 1);
  }
});
test("source and signing failures stay temporary and uncacheable without leaking signing details", async () => {
  for (const options of [
    { error: { message: "Offline database failure" } },
    { signFailure: true },
    { signMissing: true },
  ]) {
    const f = fixture(options);
    const r = await f.render();
    assert.equal(r.status, 503);
    assert.equal(r.headers.get("Retry-After"), "60");
    assert.equal(r.headers.get("Cache-Control"), "no-store");
    assert.equal((await r.text()).includes("Offline"), false);
    assert.equal(f.state.reads, 1);
  }
});
test("a stalled stable-photo SELECT aborts once under the real eight-second deadline", async () => {
  const f = fixture({ stalled: true });
  const t = performance.now();
  const r = await f.render();
  assert.equal(r.status, 503);
  assert.ok(performance.now() - t < 12000);
  assert.equal(f.state.reads, 1);
  assert.equal(f.state.retry, false);
  assert.equal(f.state.signal.aborted, true);
  assert.equal(f.state.signs.length, 0);
});

test("card photos prefer previews and fall back to available originals without bypassing visibility", async () => {
  for (const thumbnailMissing of [false, true]) {
    const f = fixture({ thumbnailMissing });
    const response = await f.render(id, "0", "?size=card");
    assert.equal(response.status, 302);
    assert.equal(
      response.headers.get("location"),
      "https://storage.invalid/" + (thumbnailMissing ? "" : "thumb/") + "seller/first.jpg",
    );
    assert.deepEqual(
      f.state.signs.map((s) => s.thumbnail),
      thumbnailMissing ? [true, false] : [true],
    );
    assert.equal(f.state.reads, 1);
  }
  const privateListing = fixture({ row: null });
  assert.equal((await privateListing.render(id, "0", "?size=card")).status, 404);
  assert.equal(privateListing.state.signs.length, 0);
});
