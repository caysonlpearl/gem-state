import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("the Android worker claims only the enabled platform or its expiring QA account", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table mobile_controls (id boolean primary key, push_enabled boolean not null);
      insert into mobile_controls values (true,false);
      create table mobile_push_devices (id uuid primary key, user_id uuid not null, platform text not null);
      create table mobile_push_outbox (
        id uuid primary key default gen_random_uuid(), device_id uuid not null, user_id uuid not null,
        status text not null default 'pending', attempts integer not null default 0,
        available_at timestamptz not null default now(), lease_id uuid, lease_until timestamptz
      );
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261222214500_android_push_release.sql", import.meta.url), "utf8"));
    const qa = randomUUID(), member = randomUUID();
    for (const [user, platform] of [[qa, "android"], [member, "android"], [member, "ios"]]) {
      const device = randomUUID();
      await db.query("insert into mobile_push_devices values ($1,$2,$3)", [device,user,platform]);
      await db.query("insert into mobile_push_outbox(device_id,user_id) values ($1,$2)", [device,user]);
    }
    const claim = async (...platforms) =>
      (await db.query("select user_id,attempts from claim_mobile_push_delivery($1)", [platforms])).rows;
    assert.deepEqual(await claim("android"), []);
    await db.query("update mobile_controls set android_push_test_user=$1, android_push_test_until=now()+interval '30 minutes'", [qa]);
    assert.deepEqual(await claim("android"), [{ user_id: qa, attempts: 1 }]);
    assert.deepEqual(await claim("android"), [], "a leased delivery cannot be claimed again");
    assert.deepEqual(await claim("ios"), []);
    await db.query("update mobile_controls set android_push_test_until=now()-interval '1 second'");
    assert.deepEqual(await claim("android"), []);
    await db.exec("update mobile_controls set android_push_enabled=true");
    assert.deepEqual(await claim("android"), [{ user_id: member, attempts: 1 }]);
    assert.deepEqual(await claim("ios"), [], "public Android rollout cannot turn on iOS");
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select mobile_push_available('android',null)"), /permission denied/);
    await assert.rejects(db.query("select claim_mobile_push_delivery(array['android'])"), /permission denied/);
  } finally {
    await db.close();
  }
});
