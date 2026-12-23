import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { matchSavedSearchChanges } from "../src/lib/saved-search-listing-changes.ts";
import { shoppingDatabaseFixture } from "./helpers/shopping-database.mjs";

const observed = new Date().toISOString();
const earlier = new Date(Date.now() - 60_000).toISOString();
const later = new Date(Date.now() + 60_000).toISOString();
const userId = "buyer";
const search = (filters) => ({
  id: "search",
  user_id: userId,
  created_at: earlier,
  updated_at: earlier,
  paused: false,
  search: filters,
});
const card = (values) => ({
  id: "listing",
  title: "A listing",
  categorySlug: "home-garden",
  city: "Boise",
  state: "ID",
  createdAt: earlier,
  priceCents: 10_000,
  ...values,
});
const change = (from, to) => ({
  id: "revision",
  listing_id: to.id,
  observed_at: observed,
  previous_card: from,
  current_card: to,
  new_listing: false,
});
const match = (searches, changes) =>
  matchSavedSearchChanges(userId, searches, changes, { readyAt: earlier, now: Date.now() });

test("a vehicle crossing a budget groups overlapping AWD radius searches", () => {
  const high = card({
    title: "2019 Subaru Outback",
    categorySlug: "cars-trucks",
    priceCents: 1_900_000,
    vehicle: { make: "Subaru", model: "Outback", drivetrain: "AWD" },
  });
  const low = { ...high, priceCents: 1_799_900 };
  const filters = {
    category: "cars-trucks",
    q: "Subaru",
    drivetrain: "AWD",
    city: "Boise",
    state: "ID",
    radiusMiles: 40,
    priceMax: 18000,
  };
  const item = change(high, low);
  const result = match(
    [
      search(filters),
      { ...search(filters), id: "overlap" },
      { ...search({ ...filters, priceMax: 22_000 }), id: "already-matched" },
      { ...search({ ...filters, drivetrain: "RWD" }), id: "wrong-drive" },
      { ...search(filters), id: "after-change", updated_at: later },
      { ...search(filters), id: "paused", paused: true },
    ],
    [item],
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].event_key, "match:change:revision");
  assert.deepEqual(result[0].payload.search_ids, ["search", "overlap", "already-matched"]);
  assert.deepEqual(result[0].payload.trigger_search_ids, ["search", "overlap"]);
  assert.equal(
    match([search(filters)], [change(low, { ...low, priceCents: 1_700_000 })]).length,
    0,
  );
  assert.equal(match([search(filters)], [change(high, { ...low, city: "Idaho Falls" })]).length, 0);
});

test("a rental monthly ceiling and an item condition use their original saved filters", () => {
  const rental = card({
    categorySlug: "other-real-estate",
    priceCents: 160_000,
    home: { mode: "rent" },
  });
  const reduced = { ...rental, priceCents: 140_000 };
  const rent = search({ category: "other-real-estate", homeTab: "rent", priceMax: 1500 });
  assert.equal(match([rent], [change(rental, reduced)]).length, 1);
  assert.equal(match([rent], [change(rental, { ...reduced, home: { mode: "buy" } })]).length, 0);

  const damaged = card({ title: "Esteem blender", condition: "for_parts" });
  const repaired = { ...damaged, condition: "used_good" };
  const saved = search({ category: "home-garden", condition: "used_good", q: "blender" });
  assert.equal(match([saved], [change(damaged, repaired)]).length, 1);
  assert.equal(
    match([saved], [{ ...change(null, repaired), new_listing: true }])[0].event_key,
    "match",
  );
});

test("the inventory trigger records actual changes, ignores cosmetic edits and keeps replay keys stable", async (t) => {
  const { db, user } = await shoppingDatabaseFixture();
  t.after(() => db.close());
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/20261222230000_saved_search_listing_changes.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const high = card({ priceCents: 10_000 });
  await db.query(
    `insert into shopping_inventory(listing_id,card,category,price_cents,content_hash,valid_until)
      values($1,$2,$3,$4,'one',now()+interval '1 day')`,
    [high.id, high, high.categorySlug, high.priceCents],
  );
  await db.exec(
    `update shopping_inventory set card=card || '{"priceLabel":"Changed formatting"}'::jsonb`,
  );
  const counts = async () =>
    (await db.query("select count(*)::int as total from shopping_saved_search_changes")).rows[0]
      .total;
  assert.equal(await counts(), 1);
  await db.exec(`
    insert into shopping_inventory(listing_id,card,category,price_cents,content_hash,valid_until)
      select listing_id,card,category,price_cents,content_hash,valid_until from shopping_inventory
    on conflict(listing_id) do update set card=excluded.card,price_cents=excluded.price_cents,last_seen_at=now();
  `);
  assert.equal(await counts(), 1);
  await db.exec(
    "update shopping_inventory set last_seen_at=now()-interval '2 days',price_cents=500",
  );
  assert.equal(
    (await db.query("select price_cents from shopping_inventory")).rows[0].price_cents,
    10_000,
  );

  await db.exec("update shopping_inventory set price_cents=7000");
  const { rows } = await db.query(
    "select * from shopping_saved_search_changes where not new_listing",
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].previous_card.priceCents, 10_000);
  assert.equal(rows[0].current_card.priceCents, 7000);
  const [event] = matchSavedSearchChanges(
    user,
    [{ ...search({ priceMax: 80 }), user_id: user }],
    rows.map((row) => ({ ...row, observed_at: row.observed_at.toISOString() })),
    { readyAt: earlier, now: Date.now() },
  );
  for (let run = 0; run < 2; run++) {
    await db.query(
      `insert into shopping_queue(user_id,listing_id,event_key,kind,requested,payload)
        values($1,$2,$3,$4,$5,$6) on conflict(user_id,listing_id,event_key) do nothing`,
      [
        event.user_id,
        event.listing_id,
        event.event_key,
        event.kind,
        event.requested,
        event.payload,
      ],
    );
  }
  assert.equal(
    (await db.query("select count(*)::int as total from shopping_queue")).rows[0].total,
    1,
  );
  await db.exec("update shopping_inventory set valid_until=now() - interval '1 minute'");
  await db.exec("update shopping_inventory set valid_until=now() + interval '1 day'");
  assert.equal(await counts(), 3);
});
