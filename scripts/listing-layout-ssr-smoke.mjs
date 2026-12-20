import assert from "node:assert/strict";
import { register } from "node:module";
register(new URL("./worker-wasm-test-loader.mjs", import.meta.url));
process.env.GEM_STATE_SUPABASE_URL = "https://listing-layout-fixture.invalid";
process.env.GEM_STATE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture";
process.env.GEM_STATE_SUPABASE_SERVICE_ROLE_KEY = "sb_secret_fixture";
const raw = {
  lngProductId: "1067506",
  lngDatafeedId: 6417,
  lngMerchantId: "16393",
  strProductSKU: "SKU1",
  strProductName: "Example cotton shirt",
  strBrandName: "Guns.Com",
  dblProductPrice: "28.99",
  dblProductSalePrice: "24.99",
  txtLongDescription: "A comfortable cotton shirt.",
  strDepartmentName: "Gear",
  strCategoryName: "Apparel",
  strSubCategoryName: "",
  strLargeImage: "https://images.guns.com/prod/shirt.jpg",
  strBuyURL:
    "https://www.avantlink.com/click.php?tt=pl&ti=6417&pw=448337&mi=16393&pt=3&pri=1067506",
  strProductURL: "https://www.guns.com/gear/p/shirt",
  txtVariants: "Size M",
};
const now = new Date().toISOString();
const rows = Array.from({ length: 30 }, (_, i) => ({
  payload: {
    raw: {
      ...raw,
      lngProductId: String(1067506 + i),
      strProductName: i < 2 ? raw.strProductName : `Example shirt ${i + 1}`,
      strProductURL: i < 2 ? raw.strProductURL : `${raw.strProductURL}-${i + 1}`,
      strProductSKU: `SKU${i + 1}`,
      txtVariants: i === 1 ? "Size L" : raw.txtVariants,
      ...(i === 2 ? { strProductName: "Cotton socks" } : {}),
      ...(i === 29
        ? {
            strProductName: "Example gear bundle",
            strProductURL: "https://www.guns.com/gear/p/guns-com-gear-package",
          }
        : {}),
      strBuyURL: raw.strBuyURL.replace("1067506", String(1067506 + i)),
    },
  },
  first_seen_at: now,
  source_refreshed_at: now,
}));
const fetches = [];
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(typeof input === "string" ? input : (input.url ?? input.href));
  fetches.push(u);
  assert.ok(
    ["listing-layout-fixture.invalid", "udxxfuticbxwiehoepeg.supabase.co"].includes(u.hostname),
    "provider calls forbidden",
  );
  if (u.pathname === "/rest/v1/avantlink_merchandise") {
    const requestedId = u.searchParams.get("id")?.slice(3);
    return Response.json(
      requestedId ? rows.find((row) => row.payload.raw.lngProductId === requestedId) ?? null : rows,
      { headers: { "content-range": "0-29/30" } },
    );
  }
  if (u.pathname === "/rest/v1/asks" && u.searchParams.has("products.name")) {
    return Response.json([
      {
        id: "e4f012bb-a674-4614-98d9-7666eaceb303", price_cents: 1500, updated_at: now,
        products: { name: "Plain linen shirt", categories: { slug: "apparel-accessories" } },
        classified_listing_details: { city: "Boise", state: "ID" },
      },
      {
        id: "c0407fbd-6b31-4cb6-8293-00046d6d878a", price_cents: 2300, updated_at: now,
        products: { name: "Blue button-front shirt", categories: { slug: "apparel-accessories" } },
        classified_listing_details: { city: "Nampa", state: "ID" },
      },
    ]);
  }
  return Response.json([], { headers: { "content-range": "0-0/0" } });
};
const worker = (await import("../.output/server/index.mjs")).default;
const request = (path) =>
  worker.fetch(new Request("https://onbluebird.com" + path), {}, { waitUntil() {} });
let r = await request("/listings/avantlink-1067506"),
  html = await r.text();
assert.equal(r.status, 200);
assert.ok(html.includes("Listed by"));
assert.ok(html.includes('aria-label="Listed by Guns.com"'));
assert.ok(html.includes("/retailers/guns-com"));
assert.ok(html.includes("tel:+18665824867"));
assert.ok(html.includes("https://www.guns.com/contact"));
assert.ok(html.includes('aria-label="Listing price"'));
assert.ok(!html.includes("Online retailer"));
assert.ok(!html.includes("Price checked"));
assert.ok(!html.includes("Choose available options"));
assert.ok(!html.includes('aria-label="Verified dealership"'));
assert.ok(html.includes('rel="sponsored nofollow noopener noreferrer"'));
assert.ok(html.includes("may earn a commission"));
assert.ok(html.includes("Compare with Idaho"));
assert.ok(html.includes("Plain linen shirt"));
assert.ok(html.includes("Retailer options"));
assert.ok(html.includes("Size M"));
assert.ok(html.includes("Size L"));
assert.ok(html.includes('data-offer-id="avantlink-1067507"'));
assert.ok(html.includes("$15.00"));
assert.ok(!html.includes('name="robots" content="noindex, follow"'));
r = await request("/listings/avantlink-1067507");
html = await r.text();
assert.equal(r.status, 200);
assert.ok(!html.includes('name="robots" content="noindex, follow"'));
assert.ok(html.includes('rel="canonical" href="https://onbluebird.com/listings/avantlink-1067507"'));
assert.ok(html.includes('href="/listings/avantlink-1067506"'));
assert.ok(html.includes("Selected"));
assert.ok(html.includes('data-offer-id="avantlink-1067506"'));
assert.ok(html.includes("Size L"));
assert.ok(html.includes("?catalog=everyday"));
r = await request("/listings/avantlink-1067508");
html = await r.text();
assert.equal(r.status, 200);
assert.ok(html.includes("Before you order"));
assert.ok(html.includes("Check the shoe size range"));
assert.ok(!html.includes('name="robots" content="noindex, follow"'));
r = await request("/listings/avantlink-1067535");
html = await r.text();
assert.equal(r.status, 200);
assert.ok(html.includes('name="robots" content="noindex, follow"'));
assert.ok(!html.includes('id="retailer-options"'));
r = await request("/retailers/guns-com?page=2");
html = await r.text();
assert.equal(r.status, 200);
assert.ok(html.includes("Example shirt 25"));
assert.ok(!html.includes("Example shirt 1<"));
assert.ok(html.replace(/<!--.*?-->/g, "").includes("Page 2 of 2"));
assert.ok(!html.includes('aria-label="Verified dealership"'));
r = await request("/retailers/guns-com?catalog=everyday&page=2");
html = await r.text();
assert.equal(r.status, 200);
assert.ok(html.includes("Apparel and everyday gear"));
assert.ok(html.replace(/<!--.*?-->/g, "").includes("29 active listings"));
assert.ok(!html.includes("Example gear bundle"));
r = await request("/retailers/not-a-retailer");
assert.equal(r.status, 404);
console.log(
  JSON.stringify({
    listingLayoutSsr: "passed",
    providerCalls: 0,
    cases: [
      "seller identity and actual contacts",
      "no retailer/check-time/verification copy",
      "affiliate destination and disclosure",
      "each variant has a selected option, links to siblings, and its own canonical URL",
      "paginated public seller profile",
    ],
  }),
);
