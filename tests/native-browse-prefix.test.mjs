import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("the native Browse window keeps public role visibility, featured order, and the exact count", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create table public.products (id integer primary key, name text, status text);
    create table public.asks (
      id integer primary key, product_id integer, created_at timestamptz, featured_until timestamptz,
      status text default 'active', approved_at timestamptz default now(), is_demo boolean default false,
      expires_at timestamptz default now() + interval '1 day', public_fixture boolean default true
    );
    create table public.classified_listing_details (listing_id integer primary key);
    grant select on public.products,public.asks,public.classified_listing_details to anon;
    alter table public.asks enable row level security;
    create policy public_fixture on public.asks for select to anon using (public_fixture);
    insert into public.products values (1,'Chair','published'),(2,' qa messaging test ','published'),(3,'Table','draft');
    insert into public.asks (id,product_id,created_at,featured_until) values
      (3,1,now(),null),(2,1,now(),null),(1,1,now()-interval '1 day',now()+interval '1 day'),
      (4,1,now(),null),(5,2,now(),null),(6,3,now(),null),(7,1,now(),null),(8,1,now(),null);
    update public.asks set expires_at=now()-interval '1 day' where id=4;
    update public.asks set public_fixture=false where id=7;
    insert into public.classified_listing_details select id from public.asks where id<>8;
  `);
  await db.exec(await readFile(new URL(
    "../supabase/migrations/20261221174500_rank_public_native_browse_ids.sql",
    import.meta.url,
  ), "utf8"));
  await db.exec("set role anon");
  const read = async (limit) => (await db.query(
    "select public.rank_native_browse_ids($1) as result", [limit],
  )).rows[0].result;
  assert.deepEqual(await read(2), { count: 3, ids: [1, 2] });
  assert.deepEqual(await read(10), { count: 3, ids: [1, 2, 3] });
});
