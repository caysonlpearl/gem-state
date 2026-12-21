import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { shoppingDatabaseFixture } from "./helpers/shopping-database.mjs";

async function fixture(t) {
  const { db, user } = await shoppingDatabaseFixture();
  t.after(() => db.close());
  await db.exec(`create table public.mobile_account_deletions(user_id uuid primary key);
    alter table public.asks add column price_cents bigint, add column currency text;
    update public.shopping_controls set notifications=true;`);
  for (const version of [
    "20261221153500_requested_shopping_inbox",
    "20261221161000_requested_listing_alerts",
  ]) {
    await db.exec(
      readFileSync(new URL(`../supabase/migrations/${version}.sql`, import.meta.url), "utf8"),
    );
  }
  return { db, user };
}

test("native asking prices gate price watches and suppress a reversal before inbox publication", async (t) => {
  const { db, user } = await fixture(t);
  const listing = randomUUID();
  const product = randomUUID();
  const revision = randomUUID();
  await db.query("insert into products(id,status) values($1,'published')", [product]);
  await db.query(
    `insert into asks(id,product_id,status,is_demo,approved_at,expires_at,price_cents,currency)
    values($1,$2,'active',false,now(),now()+interval '10 days',50000,'USD')`,
    [listing, product],
  );
  const write = (enabled, previous, rev) =>
    db.query(
      `select write_shopping_listing_alert($1,$2,'Bike','price',40000,null,$3,true,$4,$5) as written`,
      [user, listing, enabled, previous, rev],
    );
  const [created] = (await write(true, null, revision)).rows;
  assert.equal(created.written, true);
  assert.equal((await write(true, null, revision)).rows[0].written, true);
  const run = async () =>
    (await db.query("select queue_requested_listing_alerts() as queued")).rows[0].queued;
  assert.equal(await run(), 0);
  await db.query("update asks set price_cents=39000 where id=$1", [listing]);
  assert.equal(await run(), 1);
  assert.equal(await run(), 0);
  const [queued] = (await db.query("select * from pending_requested_shopping_inbox(null)")).rows;
  assert.equal(queued.user_id, user);
  await db.query("update asks set price_cents=50000 where id=$1", [listing]);
  const publish = () =>
    db.query(
      `insert into notifications(id,user_id,kind,entity_id)
    select notification_id,user_id,'shopping_alert',id from shopping_queue where id=$1 returning id`,
      [queued.id],
    );
  assert.equal((await publish()).rows.length, 0);
  await db.query("update asks set price_cents=40000 where id=$1", [listing]);
  assert.equal((await publish()).rows.length, 1);
  assert.deepEqual(
    (await db.query("select * from pending_requested_shopping_inbox(null)")).rows,
    [],
  );
  assert.equal((await write(false, revision, randomUUID())).rows[0].written, true);
  assert.equal((await write(true, null, revision)).rows[0].written, false);
});

test("scheduled listing reminders wait until due, and canceling one prevents its queued inbox write", async (t) => {
  const { db, user } = await fixture(t);
  const listing = "home-provider-rental-one";
  const revision = randomUUID();
  await db.query(
    `insert into shopping_inventory(listing_id,card,category,price_cents,content_hash,valid_until)
    values($1,'{}','other-real-estate',180000,'fixture',now()+interval '1 day')`,
    [listing],
  );
  await db.query(
    `select write_shopping_listing_alert($1,$2,'Rental','reminder',null,now()+interval '5 minutes',true,false,null,$3)`,
    [user, listing, revision],
  );
  assert.equal(
    (await db.query("select queue_requested_listing_alerts() as queued")).rows[0].queued,
    0,
  );
  await db.query(
    "update shopping_listing_alerts set remind_at=now()-interval '1 minute' where user_id=$1",
    [user],
  );
  assert.equal(
    (await db.query("select queue_requested_listing_alerts() as queued")).rows[0].queued,
    1,
  );
  await db.query(
    `select write_shopping_listing_alert($1,$2,'Rental','reminder',null,null,false,false,$3,$4)`,
    [user, listing, revision, randomUUID()],
  );
  assert.deepEqual(
    (
      await db.query(`insert into notifications(id,user_id,kind,entity_id)
    select notification_id,user_id,'shopping_alert',id from shopping_queue returning id`)
    ).rows,
    [],
  );
});
