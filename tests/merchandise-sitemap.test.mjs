import test from "node:test";
import assert from "node:assert/strict";
import { merchandiseSitemapPaths } from "../src/lib/merchandise-sitemap.server.ts";
import { merchandiseCard } from "../src/lib/avantlink-listings.server.ts";
import { normalizeMerchandise } from "../src/lib/avantlink-contract.ts";
import { isIndexablePartnerDetail } from "../src/lib/partner-seo.ts";

const raw = (id) => ({
  lngProductId: String(id),
  lngDatafeedId: 6417,
  lngMerchantId: 16393,
  strProductSKU: String(id),
  strProductName: "Bergara B-14 Hunter Rifle",
  strBrandName: "Bergara",
  dblProductPrice: "799.99",
  strDepartmentName: "Rifles",
  strCategoryName: "Bolt Action",
  txtLongDescription:
    "The B-14 Hunter is a bolt-action sporting rifle with a synthetic stock, a steel barrel and a detachable magazine for hunting and range use.",
  strLargeImage: "https://images.guns.com/prod/rifle.jpg",
  strProductURL: "https://www.guns.com/firearms/bergara/p/rifle",
  strBuyURL: `https://www.avantlink.com/click.php?tt=pl&ti=6417&pw=448337&mi=16393&pt=3&pri=${id}`,
});
const row = (id) => ({
  id: String(id),
  payload: { raw: raw(id) },
  first_seen_at: new Date(Date.now() - 1000).toISOString(),
  source_refreshed_at: new Date(Date.now() - 1000).toISOString(),
});
function database(handler) {
  const calls = [];
  return {
    calls,
    from(table) {
      const call = { table, ops: [] };
      const chain = new Proxy(
        {},
        {
          get(_, method) {
            if (method === "then")
              return (resolve, reject) => {
                calls.push(structuredClone(call));
                return Promise.resolve(handler(call)).then(resolve, reject);
              };
            return (...args) => {
              call.ops.push({ method, args });
              return chain;
            };
          },
        },
      );
      return chain;
    },
  };
}
test("firearm sitemap reaches beyond row caps and applies every moderation page without provider calls", async (t) => {
  t.mock.method(globalThis, "fetch", () => {
    throw Error("Provider calls forbidden");
  });
  const db = database((call) => {
    const offset = call.ops.find((o) => o.method === "range").args[0];
    if (call.table === "partner_job_reports")
      return {
        data:
          offset === 0
            ? Array.from({ length: 500 }, (_, i) => ({
                id: String(i),
                listing_id: `avantlink-${9000 + i}`,
              }))
            : [{ id: "501", listing_id: "avantlink-1500" }],
        error: null,
      };
    return {
      data:
        offset === 0
          ? Array.from({ length: 500 }, (_, i) => row(1000 + i))
          : [row(1500), row(1501)],
      error: null,
    };
  });
  const paths = await merchandiseSitemapPaths(db);
  assert.equal(paths.length, 501);
  assert.ok(paths.includes("/listings/avantlink-1501"));
  assert.ok(!paths.includes("/listings/avantlink-1500"));
  assert.equal(db.calls.filter((c) => c.table === "avantlink_merchandise").length, 2);
  assert.ok(
    db.calls
      .filter((c) => c.table === "avantlink_merchandise")
      .every((c) =>
        c.ops.some((o) => o.method === "eq" && o.args[0] === "active" && o.args[1] === true),
      ),
  );
});
test("sitemap rejects failed inventory or moderation reads rather than returning partial links", async () => {
  for (const table of ["avantlink_merchandise", "partner_job_reports"]) {
    const db = database((c) => ({
      data: [],
      error: c.table === table ? { message: "unavailable" } : null,
    }));
    await assert.rejects(merchandiseSitemapPaths(db), /could not be read/);
  }
});
test("firearm detail indexing requires real content and current confirmation, while ordinary retail keeps its existing gate", () => {
  const record = row(1000),
    p = normalizeMerchandise(record.payload.raw);
  const detail = { ...merchandiseCard(p, record), description: p.description };
  assert.equal(isIndexablePartnerDetail(detail), true);
  for (const patch of [
    { description: "short" },
    { imageUrl: null },
    { priceCents: 0 },
    { title: "QA test listing — do not buy" },
    { externalMerchandise: { ...detail.externalMerchandise, brand: "" } },
    {
      externalMerchandise: {
        ...detail.externalMerchandise,
        refreshedAt: new Date(Date.now() - 22 * 86400000).toISOString(),
      },
    },
  ])
    assert.equal(isIndexablePartnerDetail({ ...detail, ...patch }), false);
  assert.equal(
    isIndexablePartnerDetail({
      ...detail,
      externalMerchandise: {
        ...detail.externalMerchandise,
        department: "Gear",
        category: "Apparel",
      },
    }),
    false,
  );
});
test("sitemap and detail use the identical eligibility rule and omit thin or expired firearms", async () => {
  const good = row(1000),
    thin = row(1001),
    expired = row(1002);
  thin.payload.raw.txtLongDescription = "short";
  expired.source_refreshed_at = new Date(Date.now() - 22 * 86400000).toISOString();
  const db = database((c) => ({
    data: c.table === "partner_job_reports" ? [] : [good, thin, expired],
    error: null,
  }));
  assert.deepEqual(await merchandiseSitemapPaths(db), ["/listings/avantlink-1000"]);
});
