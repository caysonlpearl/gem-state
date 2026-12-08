import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const actor = "00000000-0000-4000-8000-000000000001";
const conversation = "00000000-0000-4000-8000-000000000021";
const inquiry = "00000000-0000-4000-8000-000000000022";
const seller = "00000000-0000-4000-8000-000000000011";
const buyer = "00000000-0000-4000-8000-000000000012";
const nonAdmin = "00000000-0000-4000-8000-000000000013";
const migration = new URL(
  "../supabase/migrations/20261208232000_managed_seller_inbox.sql",
  import.meta.url,
);
const inbox = async (db, thread = null, legacy = false, user = actor) =>
  (
    await db.query("SELECT public.read_managed_import_inbox($1, $2, $3) AS inbox", [
      user,
      thread,
      legacy,
    ])
  ).rows[0].inbox;

test("managed inbox reads beyond API limits and scopes thread details to current owners", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE TABLE managed_import_sellers (id uuid, source_profile_url text, owner_user_id uuid, display_name text, claimed_at timestamptz);
    CREATE TABLE fb_marketplace_import_items (listing_id uuid, source_profile_url text, seller_id uuid);
    CREATE TABLE asks (id uuid, product_id uuid);
    CREATE TABLE products (id uuid, name text);
    CREATE TABLE conversations (id uuid, listing_id uuid, seller_id uuid, last_message_at timestamptz, closed_at timestamptz);
    CREATE TABLE conversation_participants (conversation_id uuid, blocked_at timestamptz);
    CREATE TABLE listing_inquiries (id uuid, listing_id uuid, seller_id uuid, created_at timestamptz, message text, buyer_name text, status text);
    CREATE TABLE conversation_messages (id uuid, conversation_id uuid, sender_id uuid, sender_label text, body text, created_at timestamptz, attachment_path text);
    CREATE FUNCTION public.assert_import_operator(actor uuid) RETURNS void LANGUAGE plpgsql AS $$
    BEGIN
      IF actor IS DISTINCT FROM '${actor}'::uuid THEN RAISE EXCEPTION 'Administrator access required'; END IF;
    END $$;

    INSERT INTO managed_import_sellers VALUES
      ('00000000-0000-4000-8000-000000000003', 'managed', '${seller}', 'Example Seller', NULL),
      ('00000000-0000-4000-8000-000000000004', 'claimed', '${buyer}', 'Claimed Seller', now());
    INSERT INTO fb_marketplace_import_items
      SELECT md5(n::text)::uuid, 'managed', '${seller}' FROM generate_series(1, 1200) n;
    INSERT INTO fb_marketplace_import_items VALUES
      (md5('1200')::uuid, 'managed', '${seller}'),
      (md5('claimed')::uuid, 'claimed', '${buyer}');
    INSERT INTO products VALUES (md5('product')::uuid, 'Test listing 1200');
    INSERT INTO asks VALUES (md5('1200')::uuid, md5('product')::uuid);
    INSERT INTO conversations VALUES
      ('${conversation}', md5('1200')::uuid, '${seller}', '2026-12-08T21:30:00Z', NULL),
      ('00000000-0000-4000-8000-000000000023', md5('1200')::uuid, '${buyer}', now(), NULL),
      ('00000000-0000-4000-8000-000000000024', md5('claimed')::uuid, '${buyer}', now(), NULL);
    INSERT INTO listing_inquiries VALUES
      ('${inquiry}', md5('1200')::uuid, '${seller}', '2026-12-08T21:40:00Z', 'Legacy question', 'Example buyer', 'new'),
      ('00000000-0000-4000-8000-000000000025', md5('1200')::uuid, '${buyer}', now(), 'Wrong owner', 'Example buyer', 'new');
    INSERT INTO conversation_messages VALUES
      ('00000000-0000-4000-8000-000000000031', '${conversation}', '${actor}', 'Bluebird on behalf of Example Seller', 'Reply', '2026-12-08T21:30:00Z', NULL),
      ('00000000-0000-4000-8000-000000000032', '${conversation}', '${buyer}', NULL, 'Question', '2026-12-08T21:20:00Z', 'conversation/attachment.jpg');
  `);
  await db.exec(await readFile(migration, "utf8"));

  await db.exec("SET ROLE authenticated");
  await assert.rejects(inbox(db), /permission denied/);
  await db.exec("RESET ROLE; SET ROLE service_role");
  await assert.rejects(inbox(db, null, false, nonAdmin), /Administrator access required/);

  const summaries = await inbox(db);
  assert.deepEqual(
    summaries.map((row) => row.id),
    [inquiry, conversation],
  );
  assert.ok(
    summaries.every((row) => row.title === "Test listing 1200" && row.messages.length === 0),
  );
  const [detail] = await inbox(db, conversation);
  assert.equal(detail.canReply, true);
  assert.deepEqual(
    detail.messages.map((message) => message.label),
    ["Buyer", "Bluebird on behalf of Example Seller"],
  );
  assert.equal(detail.messages[0].attachmentPath, "conversation/attachment.jpg");
  assert.deepEqual(await inbox(db, inquiry), []);
  assert.equal((await inbox(db, inquiry, true))[0].messages[0].body, "Legacy question");

  await db.exec("RESET ROLE");
  await db.query("INSERT INTO conversation_participants VALUES ($1, now())", [conversation]);
  await db.query("UPDATE listing_inquiries SET status = 'closed' WHERE id = $1", [inquiry]);
  assert.equal((await inbox(db, conversation))[0].canReply, false);
  assert.deepEqual(await inbox(db, inquiry, true), []);
  await db.query("UPDATE managed_import_sellers SET claimed_at = now() WHERE owner_user_id = $1", [
    seller,
  ]);
  assert.deepEqual(await inbox(db, conversation), []);
  assert.deepEqual(await inbox(db), []);
});
