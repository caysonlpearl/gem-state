import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const migration = (name) =>
  readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8");

test("validation aggregates the whole period and separates deduplicated submission buckets", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create type public.app_role as enum ('admin');
      create function auth.role() returns text language sql as $$ select current_user::text $$;
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create function public.has_role(uuid,public.app_role) returns boolean language sql as $$ select false $$;
      grant usage on schema auth to authenticated,service_role;
      create table public.user_roles(user_id uuid);
      create table public.analytics_events(name text,props jsonb,user_id uuid,is_demo boolean default false,occurred_at timestamptz default now());
      grant select on public.user_roles, public.analytics_events to authenticated, service_role;
      insert into public.user_roles values ('11111111-0000-4000-8000-000000000001');
      insert into public.analytics_events(name) select 'browser_error' from generate_series(1,1205);
      insert into public.analytics_events(name,props) values
        ('classified_listing_submit_succeeded','{"mode":"edit","event_id":"same"}'),
        ('classified_listing_submit_succeeded','{"mode":"create","event_id":"same"}'),
        ('classified_listing_submit_succeeded','{"mode":"create","event_id":"same"}'),
        ('classified_listing_submit_succeeded','{}');
      insert into public.analytics_events(name,props,is_demo,user_id) values
        ('classified_listing_submit_succeeded','{"event_id":"same"}',true,null),
        ('classified_listing_submit_succeeded','{"event_id":"same"}',false,'11111111-0000-4000-8000-000000000001');
      insert into public.analytics_events(name,occurred_at) values ('browser_error',now() - interval '31 days');
    `);
    await db.exec(await migration("20261220193000_aggregate_marketplace_validation.sql"));
    const query =
      "select bucket,name,total::int from public.marketplace_validation_counts(now()-interval '30 days',now()+interval '1 minute',array['browser_error','classified_listing_submit_succeeded']) order by bucket,name";
    await db.exec("set role authenticated");
    await assert.rejects(db.query(query), (error) => error.code === "42501");
    await db.exec("set role service_role");
    assert.deepEqual((await db.query(query)).rows, [
      { bucket: "demo", name: "classified_listing_submit_succeeded", total: 1 },
      { bucket: "internal", name: "classified_listing_submit_succeeded", total: 1 },
      { bucket: "real", name: "browser_error", total: 1205 },
      { bucket: "real", name: "classified_listing_submit_succeeded", total: 2 },
    ]);
  } finally {
    await db.close();
  }
});

test("message commit atomically queues one private receipt and a live lease prevents double claims", async () => {
  const db = new PGlite();
  const message = "11111111-0000-4000-8000-000000000001";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table public.conversation_messages(id uuid primary key,source_inquiry_id uuid);
    `);
    const sql = await migration("20261220194500_marketplace_message_email_outbox.sql");
    await db.exec(sql);
    await db.exec(sql);
    await db.exec(
      `begin; insert into public.conversation_messages values ('${message}',null); rollback;`,
    );
    assert.equal(
      (await db.query("select * from public.marketplace_message_email_outbox")).rows.length,
      0,
    );
    await db.exec(`
      insert into public.conversation_messages values ('${message}',null),
       ('11111111-0000-4000-8000-000000000002','11111111-0000-4000-8000-000000000003');
      set role authenticated;
    `);
    await assert.rejects(
      db.query("select * from public.claim_marketplace_message_email()"),
      (error) => error.code === "42501",
    );
    await db.exec("set role service_role");
    const first = (await db.query("select * from public.claim_marketplace_message_email()")).rows;
    assert.equal(first.length, 1);
    assert.equal(first[0].message_id, message);
    assert.equal(first[0].attempts, 1);
    assert.equal(
      (await db.query("select * from public.claim_marketplace_message_email()")).rows.length,
      0,
    );
    await db.exec(
      "update public.marketplace_message_email_outbox set next_attempt_at=now()-interval '1 second'",
    );
    const retry = (await db.query("select * from public.claim_marketplace_message_email()"))
      .rows[0];
    assert.equal(retry.attempts, 2);
    assert.notEqual(retry.lease_token, first[0].lease_token);
    await db.exec("reset role");
    await db.query("delete from public.conversation_messages where id=$1", [message]);
    assert.equal(
      (await db.query("select * from public.marketplace_message_email_outbox")).rows.length,
      0,
    );
  } finally {
    await db.close();
  }
});
