import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shoppingDatabaseFixture } from "./helpers/shopping-database.mjs";

test("the requested inbox scan is service-only and pages past published and ineligible rows", async (t) => {
  const { db, user } = await shoppingDatabaseFixture();
  t.after(() => db.close());
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/20261221153500_requested_shopping_inbox.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const scope = await db.query(`select
    has_function_privilege('anon', 'public.pending_requested_shopping_inbox(uuid)', 'EXECUTE') as anon,
    has_function_privilege('authenticated', 'public.pending_requested_shopping_inbox(uuid)', 'EXECUTE') as member,
    has_function_privilege('service_role', 'public.pending_requested_shopping_inbox(uuid)', 'EXECUTE') as service`);
  assert.deepEqual(scope.rows, [{ anon: false, member: false, service: true }]);

  await db.query(
    `insert into shopping_queue(id,user_id,listing_id,kind,event_key,requested,status)
     select ('00000000-0000-0000-0000-' || lpad(i::text,12,'0'))::uuid, $1, i::text,
       case when i=3 then 'reminder' else 'match' end, 'event', i<>3,
       case when i=2 then 'suppressed' when i=505 then 'processing' else 'pending' end
     from generate_series(1,505) i`,
    [user],
  );
  await db.query(
    `insert into notifications(id,user_id,kind,entity_id)
     select notification_id,user_id,'test',id from shopping_queue where listing_id='1'`,
  );

  const page = (after) =>
    db.query("select * from public.pending_requested_shopping_inbox($1)", [after]);
  const first = (await page(null)).rows;
  assert.equal(first.length, 500);
  assert.equal(first[0].id, "00000000-0000-0000-0000-000000000004");
  assert.ok(first.every((row) => row.user_id === user));
  assert.deepEqual((await page(first.at(-1).id)).rows, [
    { id: "00000000-0000-0000-0000-000000000504", user_id: user },
    { id: "00000000-0000-0000-0000-000000000505", user_id: user },
  ]);
});
