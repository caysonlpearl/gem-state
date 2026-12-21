import test from "node:test";
import assert from "node:assert/strict";
import { merchandiseCatalogTotal } from "../src/lib/avantlink-listings.server.ts";

function fakeDb({ catalog, reports = [], hidden = 0, fail }) {
  const calls = [];
  return {
    calls,
    from(table) {
      const call = { table, filters: [] };
      calls.push(call);
      const query = {
        select: (...args) => (call.filters.push(["select", ...args]), query),
        eq: (...args) => (call.filters.push(["eq", ...args]), query),
        gte: (...args) => (call.filters.push(["gte", ...args]), query),
        like: (...args) => (call.filters.push(["like", ...args]), query),
        limit: (...args) => (call.filters.push(["limit", ...args]), query),
        in: (...args) => (call.filters.push(["in", ...args]), query),
        abortSignal: () => query,
        retry: () => query,
        then(resolve) {
          if (fail === table) return resolve({ error: { message: "down" } });
          if (table === "partner_job_reports") return resolve({ data: reports, error: null });
          const scoped = call.filters.some(([name]) => name === "in");
          return resolve({ count: scoped ? hidden : catalog, error: null });
        },
      };
      return query;
    },
  };
}

test("the site-wide total counts the whole live retailer catalog, not a 5,000 window", async () => {
  const db = fakeDb({ catalog: 16794 });
  const result = await merchandiseCatalogTotal(db);
  assert.equal(result.total, 16794);
  assert.deepEqual(result.cards, []);
  const read = db.calls.find(({ table }) => table === "avantlink_merchandise");
  assert.deepEqual(read.filters[0], ["select", "id", { count: "exact", head: true }]);
  assert.deepEqual(read.filters[1], ["eq", "active", true]);
  const cutoff = Date.now() - new Date(read.filters[2][2]).getTime();
  assert.ok(Math.abs(cutoff - 21 * 86400000) < 60_000);
});

test("listings removed after review are not counted", async () => {
  const db = fakeDb({
    catalog: 100,
    reports: [{ listing_id: "avantlink-a" }, { listing_id: "avantlink-a" }, { listing_id: "avantlink-b" }],
    hidden: 2,
  });
  assert.equal((await merchandiseCatalogTotal(db)).total, 98);
  const scoped = db.calls.at(-1).filters.find(([name]) => name === "in");
  assert.deepEqual(scoped, ["in", "id", ["a", "b"]]);
});

test("a failed read gives no total rather than a partial one", async () => {
  await assert.rejects(merchandiseCatalogTotal(fakeDb({ catalog: 5, fail: "avantlink_merchandise" })));
  await assert.rejects(merchandiseCatalogTotal(fakeDb({ catalog: 5, fail: "partner_job_reports" })));
});
