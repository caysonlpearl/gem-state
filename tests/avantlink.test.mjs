import test from "node:test";
import assert from "node:assert/strict";
import {
  AVANTLINK_ACCOUNT,
  MERCHANDISE_SCOPES,
  MERCHANDISE_PAGE_SIZE,
  merchandisePageSize,
  merchandiseFreshSince,
  approvedMerchandise,
  merchandiseSearchUrl,
  normalizeMerchandise,
} from "../src/lib/avantlink-contract.ts";
import {
  canIncludeMerchandise,
  merchandiseCard,
  merchandiseCards,
  merchandiseHomeCards,
  merchandiseRelatedCards,
  merchandiseDetail,
} from "../src/lib/avantlink-listings.server.ts";
import {
  advanceMerchandiseBatch,
  advanceMerchandiseFeed,
  refreshMerchandisePage,
} from "../src/lib/avantlink.server.ts";

// Shape and field names captured from a real Guns.com ProductSearch response.
const row = {
  lngProductId: "1067506",
  lngDatafeedId: 6417,
  lngMerchantId: "16393",
  strProductSKU: "68721",
  strProductName: "LONG SLEEVE LOGO TEE",
  strBrandName: "Guns.Com",
  dblProductPrice: "28.99",
  dblProductSalePrice: "24.99",
  txtLongDescription: "<p>A comfortable cotton shirt.</p><script>alert(1)</script>",
  txtShortDescription: "Cotton tee",
  strDepartmentName: "Gear",
  strCategoryName: "Apparel",
  strSubCategoryName: "",
  strLargeImage: "https://images.guns.com/prod/shirt.jpg",
  strMediumImage: "https://images.guns.com/prod/shirt.jpg?w=400",
  strThumbnailImage: "https://images.guns.com/prod/shirt.jpg?impolicy=thumb",
  strBuyURL:
    "https://www.avantlink.com/click.php?tt=pl&ti=6417&pw=448337&mi=16393&pt=3&pri=1067506",
  strProductURL: "https://www.guns.com/gear/p/shirt?c=12",
  txtVariants: "<variant>Size M</variant>",
  strActionCommission: "5.50%",
  strProductContentWidgetScript: "<script src='http://untrusted.test'></script>",
};
const timestamps = {
  first_seen_at: "2026-10-29T12:00:00Z",
  source_refreshed_at: "2026-10-29T13:00:00Z",
};

function database(handler) {
  const calls = [];
  const db = {
    calls,
    rpc(name, args) {
      calls.push({ rpc: name, args });
      const query = Promise.resolve(handler({ rpc: name, args }));
      query.abortSignal = () => query;
      query.retry = () => query;
      return query;
    },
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
  return db;
}

test("an old completed scope is refreshed before the next page of a more recently attempted scope", async () => {
  const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
  const db = database((call) => {
    if (call.rpc) return { data: { allowed: false, reason: "test" } };
    assert.equal(call.table, "avantlink_merchandise_scopes");
    return {
      data: MERCHANDISE_SCOPES.map((scope, i) => ({
        scope_key: scope.join("/"),
        completed_at: i === 7 ? ago(8) : i === 8 ? null : ago(1 / 4),
        generation_started_at: i === 8 ? ago(9) : ago(8),
        lease_until: i === 8 ? ago(1 / 4) : null,
        next_offset: i === 8 ? 250 : 0,
      })),
    };
  });
  const result = await advanceMerchandiseFeed(db);
  assert.equal(result.scope, "Gear/Drinkware");
  assert.equal(db.calls.at(-1).args.p_scope_key, "Gear/Drinkware");
});

test("normalizes real field names, exact cents, complete descriptions, options and one photo", () => {
  const p = normalizeMerchandise(row);
  assert.ok(p);
  assert.equal(p.priceCents, 2499);
  assert.equal(p.retailPriceCents, 2899);
  assert.equal(p.description, "A comfortable cotton shirt.");
  assert.equal(p.variants, "Size M");
  assert.deepEqual(p.images, [row.strLargeImage]);
  assert.equal(p.sku, "68721");
  assert.equal(p.location, null);
  assert.equal(p.raw.strActionCommission, "5.50%");
  assert.equal(p.raw.strProductContentWidgetScript, undefined);
  const card = merchandiseCard(p, timestamps);
  assert.equal(card.categorySlug, "apparel-accessories");
  assert.equal(card.state, "");
  assert.equal(card.city, "");
  assert.equal(card.createdAt, timestamps.first_seen_at);
  assert.equal(card.externalMerchandise.refreshedAt, timestamps.source_refreshed_at);
  assert.equal(card.raw, undefined);
});

test("accepts firearm components without weakening merchant or scope validation", () => {
  assert.equal(normalizeMerchandise({ ...row, strDepartmentName: "Unknown" }), null);
  assert.equal(approvedMerchandise({ ...row, strProductName: "RIFLE LOGO TEE" }), true);
  assert.equal(normalizeMerchandise(row, ["Gear", "Hats"]), null);
});

test("rejects spoofed merchants, affiliate links and unsafe destinations", () => {
  assert.equal(normalizeMerchandise({ ...row, lngMerchantId: "999" }), null);
  assert.equal(normalizeMerchandise({ ...row, lngDatafeedId: "999" }), null);
  for (const url of [
    "javascript:alert(1)",
    row.strBuyURL.replace("www.avantlink.com", "avantlink.com.evil.test"),
    row.strBuyURL.replace("448337", "999"),
    row.strBuyURL + "&url=https://evil.test",
    row.strBuyURL + "&pri=1",
    row.strBuyURL.replace("https://", "http://"),
  ]) {
    assert.equal(normalizeMerchandise({ ...row, strBuyURL: url }), null);
  }
  assert.equal(
    normalizeMerchandise({
      ...row,
      strLargeImage: "https://evil.test/shirt.jpg",
      strMediumImage: "javascript:x",
      strThumbnailImage: "",
    }).images.length,
    0,
  );
});

test("retains distinct images, rejects invalid money, and never invents discounts", () => {
  assert.equal(
    normalizeMerchandise({ ...row, strMediumImage: "https://images.guns.com/prod/back.jpg" }).images
      .length,
    2,
  );
  assert.equal(
    normalizeMerchandise({ ...row, dblProductPrice: "bogus", dblProductSalePrice: "-1" }),
    null,
  );
  assert.equal(normalizeMerchandise({ ...row, dblProductSalePrice: "35" }).priceCents, 2899);
});

test("every upstream request is pinned to the account and a positive merchandise category", () => {
  for (const scope of MERCHANDISE_SCOPES) {
    const p = merchandiseSearchUrl(scope, 1000).searchParams;
    assert.equal(p.get("website_id"), AVANTLINK_ACCOUNT.websiteId);
    assert.equal(p.get("datafeed_ids"), "6417");
    assert.equal(p.get("search_department"), scope[0]);
    assert.equal(p.get("search_category"), scope[1] || null);
    assert.equal(p.get("search_results_base"), "1000");
    assert.equal(p.get("search_results_count"), scope[0] === "Rifles" ? "100" : "250");
    assert.equal(p.has("auth_key"), false);
  }
  assert.throws(() => merchandiseSearchUrl(["Unknown", ""]));
  assert.throws(() => merchandiseSearchUrl(MERCHANDISE_SCOPES[0], 10000));
});

test("strict geographic and other unsupported filters never fabricate a local match", () => {
  assert.equal(
    canIncludeMerchandise({ category: "outdoor-sporting", hasPhotos: true, q: "bag" }),
    true,
  );
  for (const filter of [
    { state: "ID" },
    { state: "UT" },
    { state: "CA" },
    { city: "Boise" },
    { radiusMiles: 50 },
    { latitude: 43 },
    { longitude: -116 },
    { region: "Treasure Valley" },
    { postalCode: "83702" },
    { fulfillment: "local_pickup" },
    { condition: "new_with_tags" },
    { sellerSlug: "someone" },
    { jobPayMin: 0 },
    { petSpecies: "dog" },
    { postedWithin: "day" },
  ]) {
    assert.equal(canIncludeMerchandise(filter), false, JSON.stringify(filter));
  }
});

test("a cache-only listing read exposes complete data and honors moderation without provider calls", async () => {
  const p = normalizeMerchandise(row);
  const db = database((call) => ({
    data: call.table === "avantlink_merchandise" ? { payload: p, ...timestamps } : [],
    error: null,
  }));
  const detail = await merchandiseDetail("avantlink-1067506", db);
  assert.equal(detail.description, p.description);
  assert.equal(detail.images.length, 1);
  assert.equal(detail.seller, null);
  assert.equal(detail.externalMerchandise.buyUrl, row.strBuyURL);
  assert.equal(
    db.calls.some((c) => c.rpc),
    false,
  );
  const removed = database((c) => ({
    data: c.table === "partner_job_reports" ? [{ id: "report" }] : { payload: p, ...timestamps },
    error: null,
  }));
  assert.equal(await merchandiseDetail("avantlink-1067506", removed), null);
  const bad = database((c) => ({
    data:
      c.table === "partner_job_reports"
        ? []
        : { payload: { raw: { ...row, strDepartmentName: "Rifles" } }, ...timestamps },
    error: null,
  }));
  assert.equal(await merchandiseDetail("avantlink-1067506", bad), null);
});

test("browse pages past Supabase row caps and excludes reviewed inventory", async () => {
  const p = normalizeMerchandise(row);
  const db = database((call) => {
    if (call.table === "partner_job_reports")
      return { data: [{ listing_id: "avantlink-1067506" }], error: null };
    const range = call.ops.filter((o) => o.method === "range").at(-1).args;
    return {
      data:
        range[0] === 0
          ? Array.from({ length: 1000 }, () => ({ payload: p, ...timestamps }))
          : [{ payload: p, ...timestamps }],
      count: 1001,
      error: null,
    };
  });
  const result = await merchandiseCards({ category: "apparel-accessories" }, db);
  assert.equal(result.cards.length, 0);
  assert.equal(result.limited, false);
  assert.equal(db.calls.filter((c) => c.table === "avantlink_merchandise").length, 2);
  const blocked = await merchandiseCards(
    { state: "ID" },
    {
      from() {
        throw new Error("must not read");
      },
    },
  );
  assert.deepEqual(blocked, { cards: [], limited: false });
});

test("temporary cache and moderation failures never masquerade as a removed listing", async () => {
  const p = normalizeMerchandise(row);
  for (const failedTable of ["avantlink_merchandise", "partner_job_reports"]) {
    const db = database((call) =>
      call.table === failedTable
        ? { data: null, error: { message: "temporary read failure" } }
        : {
            data: call.table === "avantlink_merchandise" ? { payload: p, ...timestamps } : [],
            error: null,
          },
    );
    await assert.rejects(merchandiseDetail("avantlink-1067506", db), /Could not load this listing/);
  }
});

test("no provider call occurs when the DB budget or concurrent lease denies it", async () => {
  for (const reason of ["daily_budget", "hourly_budget", "fresh_or_in_progress"]) {
    const db = database(() => ({ data: { allowed: false, reason }, error: null }));
    const result = await refreshMerchandisePage(["Gear", "Apparel"], db, () => {
      throw new Error("provider must not run");
    });
    assert.equal(result.skipped, true);
    assert.equal(result.reason, reason);
  }
});

test("successful refresh deduplicates products and retires absent rows only after a complete scan", async () => {
  const db = database((c) =>
    c.rpc
      ? { data: { allowed: true, offset: 0, generation: timestamps.first_seen_at }, error: null }
      : { error: null },
  );
  const result = await refreshMerchandisePage(["Gear", "Apparel"], db, async () =>
    Response.json([row, row, { ...row, strDepartmentName: "Rifles" }]),
  );
  assert.equal(result.received, 3);
  assert.equal(result.accepted, 1);
  assert.equal(result.complete, true);
  const write = db.calls.find((c) => c.ops?.some((o) => o.method === "upsert"));
  assert.equal(write.ops.find((o) => o.method === "upsert").args[0].length, 1);
  assert.equal(
    db.calls.some((c) =>
      c.ops?.some((o) => o.method === "lt" && o.args[1] === timestamps.first_seen_at),
    ),
    true,
  );
});

test("malformed/provider failures preserve previous cache and a full page advances pagination", async () => {
  for (const body of [
    { error: "bad" },
    [{ error: "temporary failure" }],
    Array(MERCHANDISE_PAGE_SIZE + 1).fill(row),
  ]) {
    const db = database((c) =>
      c.rpc
        ? { data: { allowed: true, offset: 0, generation: timestamps.first_seen_at }, error: null }
        : { error: null },
    );
    const r = await refreshMerchandisePage(["Gear", "Apparel"], db, async () =>
      Response.json(body),
    );
    assert.ok(r.error);
    assert.equal(
      db.calls.some((c) => c.table === "avantlink_merchandise"),
      false,
    );
  }
  const db = database((c) =>
    c.rpc
      ? { data: { allowed: true, offset: 0, generation: timestamps.first_seen_at }, error: null }
      : { error: null },
  );
  const result = await refreshMerchandisePage(["Gear", "Apparel"], db, async () =>
    Response.json(Array(MERCHANDISE_PAGE_SIZE).fill(row)),
  );
  assert.equal(result.complete, false);
  assert.equal(
    db.calls.some((c) => c.ops?.some((o) => o.method === "lt")),
    false,
  );
  assert.equal(
    db.calls
      .findLast((c) => c.table === "avantlink_merchandise_scopes")
      .ops.find((o) => o.method === "update").args[0].next_offset,
    250,
  );
});

test("Guns.com firearms and ammunition are included and mapped to Firearms filters", async () => {
  const rifle = {
    ...row,
    strDepartmentName: "Rifles",
    strCategoryName: "Bolt Action",
    strProductName: "Bergara B-14 Hunter 6.5 Creedmoor Rifle",
    strProductURL: "https://www.guns.com/firearms/bergara-b14/p/123",
  };
  const p = normalizeMerchandise(rifle, ["Rifles", "Bolt Action"]);
  assert.ok(p);
  assert.equal(p.categorySlug, "firearms");
  const card = merchandiseCard(p, {
    first_seen_at: "2026-01-01",
    source_refreshed_at: "2026-01-01",
  });
  assert.equal(card.itemDetails.listingType, "Firearm");
  assert.equal(card.itemDetails.firearmType, "Rifle");
  const ammo = normalizeMerchandise({
    ...row,
    strDepartmentName: "Ammo",
    strCategoryName: "Handgun Ammo",
    strProductName: "9mm 115gr FMJ 50 rounds",
  });
  assert.ok(ammo);
  assert.equal(
    merchandiseCard(ammo, { first_seen_at: "x", source_refreshed_at: "x" }).itemDetails
      .accessoryType,
    "Ammunition",
  );
  assert.equal(canIncludeMerchandise({ category: "firearms", firearmType: "Rifle" }), true);
  assert.equal(canIncludeMerchandise({ category: "firearms", state: "ID" }), false);
  assert.equal(
    approvedMerchandise({
      ...row,
      strDepartmentName: "Silencers",
      strCategoryName: "Rimfire Suppressors",
    }),
    true,
  );
});

test("suppression, parts, magazines and optics enter Firearms with existing accessory filters", () => {
  for (const [department, category, accessoryType] of [
    ["Silencers", "Rifle Suppressors", "Parts"],
    ["Silencer Accessories", "Mounts", "Parts"],
    ["Gun Parts", "Lower Receivers", "Parts"],
    ["Magazines", "", "Magazines"],
    ["Optics", "Rifle Scopes", "Optics & sights"],
    ["Cleaning Supplies", "Cleaning Kits", "Cleaning & maintenance"],
    ["Holsters And Holders", "Holsters", "Holsters"],
  ]) {
    const p = normalizeMerchandise({
      ...row,
      strDepartmentName: department,
      strCategoryName: category,
      strProductName: "SUPPRESSOR UPPER RECEIVER RIFLE SCOPE",
    });
    assert.ok(p, department);
    assert.equal(p.categorySlug, "firearms");
    const card = merchandiseCard(p, timestamps);
    assert.equal(card.itemDetails.listingType, "Accessory");
    assert.equal(card.itemDetails.accessoryType, accessoryType);
  }
});

test("department scopes retain merchant pinning and accept actual returned categories", async () => {
  const scope = ["Silencers", ""];
  const url = merchandiseSearchUrl(scope);
  assert.equal(url.searchParams.has("search_category"), false);
  const db = database((c) =>
    c.rpc
      ? { data: { allowed: true, offset: 0, generation: timestamps.first_seen_at }, error: null }
      : { error: null },
  );
  const result = await refreshMerchandisePage(scope, db, async () =>
    Response.json([
      { ...row, strDepartmentName: "Silencers", strCategoryName: "Rifle Suppressors" },
      {
        ...row,
        strDepartmentName: "Silencers",
        strCategoryName: "Rimfire Suppressors",
        lngProductId: "1067507",
        strBuyURL: row.strBuyURL.replace("1067506", "1067507"),
      },
      row,
    ]),
  );
  assert.equal(result.accepted, 2);
});

test("failed and unfinished pages yield to other scopes without retiring unseen cache", async () => {
  for (const response of [
    () => {
      throw new Error("timeout");
    },
    () => Response.json(Array(250).fill(row)),
  ]) {
    const db = database((c) =>
      c.rpc
        ? { data: { allowed: true, offset: 0, generation: timestamps.first_seen_at }, error: null }
        : { error: null },
    );
    await refreshMerchandisePage(["Gear", "Apparel"], db, response);
    const update = db.calls
      .findLast((c) => c.table === "avantlink_merchandise_scopes")
      .ops.find((o) => o.method === "update").args[0];
    if (update.last_error) assert.ok(Date.parse(update.lease_until) > Date.now() + 30 * 60000);
    else assert.ok(Date.parse(update.lease_until) <= Date.now());
    assert.equal(
      db.calls.some((c) => c.ops?.some((o) => o.method === "lt")),
      false,
    );
  }
});

test("shotgun and ammo refreshes use full-size pages without prematurely retiring inventory", async () => {
  for (const scope of [
    ["Shotguns", "Pump Action"],
    ["Ammo", "Rifle Ammo"],
  ]) {
    const db = database((c) =>
      c.rpc
        ? { data: { allowed: true, offset: 20, generation: timestamps.first_seen_at }, error: null }
        : { error: null },
    );
    const result = await refreshMerchandisePage(scope, db, async (url) => {
      assert.equal(url.searchParams.get("search_results_count"), "250");
      assert.equal(url.searchParams.get("search_results_base"), "20");
      return Response.json(
        Array(250).fill({ ...row, strDepartmentName: scope[0], strCategoryName: scope[1] }),
      );
    });
    assert.equal(result.complete, false);
    const update = db.calls
      .findLast((c) => c.table === "avantlink_merchandise_scopes")
      .ops.find((o) => o.method === "update").args[0];
    assert.equal(update.next_offset, 270);
    assert.equal(
      db.calls.some((c) => c.ops?.some((o) => o.method === "lt")),
      false,
    );
  }
});

test("background previews use one bulk read and make no provider requests", async (t) => {
  t.mock.method(globalThis, "fetch", () => {
    throw Error("upstream request forbidden");
  });
  const db = database((call) => {
    assert.equal(call.rpc, "homepage_merchandise_previews");
    assert.equal(call.args.p_per_scope, 12);
    return { data: [{ ...timestamps, product: row }] };
  });
  const cards = await merchandiseHomeCards(db);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].id, "avantlink-1067506");
  assert.equal(cards[0].priceCents, 2499);
  assert.equal(db.calls.length, 1, "scope count cannot increase outbound requests");
});

test("a failed bulk read rejects so the builder retains last-good previews", async () => {
  const db = database(() => ({ error: { message: "temporary failure" } }));
  await assert.rejects(merchandiseHomeCards(db), /Saved product previews/);
});

test("related merchandise uses saved current products, excludes the current/removed items and never adds geography", async () => {
  const products = Array.from({ length: 22 }, (_, i) =>
    normalizeMerchandise({
      ...row,
      lngProductId: String(1067506 + i),
      strBuyURL: row.strBuyURL.replace("1067506", String(1067506 + i)),
    }),
  );
  const db = database((call) => ({
    data:
      call.table === "partner_job_reports"
        ? [{ listing_id: "avantlink-1067507" }]
        : products.map((payload) => ({ payload, ...timestamps })),
    error: null,
  }));
  const related = await merchandiseRelatedCards("avantlink-1067506", "apparel-accessories", db);
  assert.equal(related.length, 15);
  assert.ok(related.every((c) => !["avantlink-1067506", "avantlink-1067507"].includes(c.id)));
  assert.ok(
    db.calls.some((c) =>
      c.ops?.some((op) => op.method === "gte" && op.args[0] === "source_refreshed_at"),
    ),
  );
  assert.ok(db.calls.every((c) => !c.rpc));
  assert.ok(
    db.calls.every((c) => !c.ops?.some((op) => ["state", "city", "region"].includes(op.args[0]))),
  );
  assert.deepEqual(await merchandiseRelatedCards("bad", "firearms", db), []);
});

test("freshness keeps a last-confirmed listing for 21 days consistently in browse and detail", async () => {
  const now = Date.parse("2026-12-21T00:00:00Z");
  assert.equal(merchandiseFreshSince(now), "2026-11-30T00:00:00.000Z");
  const p = normalizeMerchandise(row);
  const db = database((call) => ({
    data:
      call.table === "partner_job_reports"
        ? []
        : call.ops.some((o) => o.method === "maybeSingle")
          ? { payload: p, ...timestamps }
          : [],
    error: null,
  }));
  await merchandiseCards({}, db);
  await merchandiseDetail("avantlink-1067506", db);
  for (const call of db.calls.filter((c) => c.table === "avantlink_merchandise")) {
    const cutoff = call.ops.find((o) => o.method === "gte" && o.args[0] === "source_refreshed_at")
      .args[1];
    assert.ok(Math.abs(Date.now() - Date.parse(cutoff) - 21 * 86400000) < 1000);
  }
});

test("a scheduled batch stops when the shared budget is exhausted", async () => {
  let attempts = 0;
  const db = database((call) =>
    call.rpc ? (attempts++, { data: { allowed: false, reason: "daily_budget" } }) : { data: [] },
  );
  const result = await advanceMerchandiseBatch(db);
  // A denied reservation cannot call the provider or exceed the bounded batch.
  assert.equal(result.completedSteps, 1);
  assert.equal(attempts, 1);
  assert.ok(result.pages.every((p) => p.skipped && p.reason === "daily_budget"));
  assert.equal(merchandisePageSize(["Rifles", "Semi Auto"]), 100);
});

test("a fast successful scheduled run advances four pages, enough to cover the catalog daily within budget", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json([]));
  const db = database((call) =>
    call.rpc
      ? { data: { allowed: true, offset: 0, generation: timestamps.first_seen_at }, error: null }
      : call.ops.some((o) => o.method === "select")
        ? { data: [], error: null }
        : { error: null },
  );
  const result = await advanceMerchandiseBatch(db);
  assert.equal(result.completedSteps, 4);
  assert.equal(db.calls.filter((c) => c.rpc).length, 4);
  assert.ok(result.pages.every((p) => p.complete));
  // 48 scheduled runs a day must stay inside the 200-request daily budget.
  assert.ok(48 * 4 <= 200);
});

test("a provider failure ends the scheduled run instead of failing more sections", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json([{ error: "busy" }]));
  t.mock.method(console, "error", () => {});
  const db = database((call) =>
    call.rpc
      ? { data: { allowed: true, offset: 0, generation: timestamps.first_seen_at }, error: null }
      : call.ops.some((o) => o.method === "select")
        ? { data: [], error: null }
        : { error: null },
  );
  const result = await advanceMerchandiseBatch(db);
  assert.equal(result.completedSteps, 1);
  assert.equal(db.calls.filter((c) => c.rpc).length, 1);
  assert.ok(result.pages[0].error);
});
