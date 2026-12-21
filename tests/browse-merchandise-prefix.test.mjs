import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { RETAIL_PRODUCT_SCOPES } from "../src/lib/retail-product.ts";

test("Browse counts and pages the sorted retail union after moderation", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.avantlink_merchandise (
      id text primary key, first_seen_at timestamptz not null,
      source_refreshed_at timestamptz not null default now(),
      active boolean not null default true, scope_key text not null,
      title text not null, category_slug text not null, price_cents integer not null,
      payload jsonb not null default '{}'
    );
    create table public.partner_job_reports (listing_id text not null, status text not null);
    insert into public.avantlink_merchandise
      (id, first_seen_at, scope_key, title, category_slug, price_cents)
    select i::text, now(), 'Gear/Hats', 'Hat', 'apparel-accessories', 2500
    from generate_series(10000,14999) as i;
    insert into public.avantlink_merchandise
      (id, first_seen_at, scope_key, title, category_slug, price_cents, payload)
    values
      ('1', now() - interval '1 day', 'Gear/Hats', 'Additional hat', 'apparel-accessories', 1500,
        '{"raw":{"strProductName":"Additional hat","strProductContentWidgetScript":"unused"}}'),
      ('2', now() - interval '1 day', 'Range Gear/Locks', 'Other', 'outdoor-sporting', 1500, '{}'),
      ('3', now() - interval '1 day', 'Gear/Hats', 'GEAR PACKAGE', 'apparel-accessories', 1500, '{}'),
      ('4', now() - interval '1 day', 'Gear/Hats', 'Bundle', 'apparel-accessories', 1500,
        '{"productUrl":"https://www.guns.com/gear/p/guns-com-gear-package/?x=1"}'),
      ('5', now() - interval '1 day', 'Gear/Hats', 'QA 21 Do Not Contact', 'apparel-accessories', 1500, '{}');
    insert into public.partner_job_reports values
      ('avantlink-10001','reviewed'), ('avantlink-10002','pending'), ('avantlink-10001','reviewed');
  `);
  await db.exec(await readFile(new URL(
    "../supabase/migrations/20261221160000_page_public_browse_merchandise.sql",
    import.meta.url,
  ), "utf8"));
  const browse = async (limit, category = null, pattern = null, max = null) => (
    await db.query(
      "select public.browse_merchandise_prefix($1,$2,$3,null,$4,$5) as result",
      [limit, category, pattern, max, RETAIL_PRODUCT_SCOPES],
    )
  ).rows[0].result;
  const first = await browse(2);
  assert.equal(first.total, 5000);
  assert.equal(first.limited, true);
  assert.deepEqual(first.rows.map(({ id }) => id), ["10000", "10002"]);
  assert.deepEqual(await browse(0), { total: first.total, limited: true, rows: [] });
  const searchable = await browse(24, "apparel-accessories", "%Additional%", 1500);
  assert.equal(searchable.total, 1);
  assert.equal(searchable.rows[0].raw.strProductName, "Additional hat");
  assert.equal("strProductContentWidgetScript" in searchable.rows[0].raw, false);
  const { rows: [grants] } = await db.query(`
    select
      has_function_privilege('anon', oid, 'execute') as guest,
      has_function_privilege('authenticated', oid, 'execute') as member,
      has_function_privilege('service_role', oid, 'execute') as server
    from pg_proc where proname = 'browse_merchandise_prefix'
  `);
  assert.deepEqual(grants, { guest: false, member: false, server: true });
});

test("dealer Browse only transports records from the latest published prefix", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create function public.read_published_dealer_inventory(
      _record_id uuid, _dealer_slug text, _full_photos boolean, _rv_specs boolean
    ) returns jsonb language sql stable as $$
      select '{"dealers":[{"slug":"published"}],"vehicles":[
        {"id":"b","first_seen_at":"2026-12-21T12:00:00Z"},
        {"id":"c","first_seen_at":null},
        {"id":"a","first_seen_at":"2026-12-21T12:00:00Z"}
      ]}'::jsonb
    $$;
  `);
  await db.exec(await readFile(new URL(
    "../supabase/migrations/20261221162000_page_public_browse_dealers.sql",
    import.meta.url,
  ), "utf8"));
  const { rows: [{ result }] } = await db.query(
    "select public.browse_dealer_inventory_prefix(2) as result",
  );
  assert.equal(result.total, 3);
  assert.deepEqual(result.dealers, [{ slug: "published" }]);
  assert.deepEqual(result.vehicles.map(({ id }) => id), ["a", "b"]);
  const { rows: [{ allowed }] } = await db.query(
    "select has_function_privilege('anon', 'public.browse_dealer_inventory_prefix(integer)', 'execute') as allowed",
  );
  assert.equal(allowed, false);
});
