import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID, createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { shoppingFoundationDatabase } from "./helpers/shopping-foundation-database.mjs";
import { shoppingEvent } from "../src/lib/shopping-contract.ts";
const require = createRequire(import.meta.url);
const secret = "whsec_" + Buffer.from("synthetic-webhook-test-key").toString("base64");
async function fixture(t) {
  const { db, user } = await shoppingFoundationDatabase();
  t.after(() => db.close());
  const otherUser = randomUUID(),
    delivery = randomUUID(),
    provider = randomUUID();
  await db.query("insert into auth.users(id) values ($1)", [otherUser]);
  await db.query("insert into shopping_accounts(user_id) values ($1)", [user]);
  await db.query("insert into shopping_deliveries(id,user_id,queue_ids) values ($1,$2,'{}')", [
    delivery,
    user,
  ]);
  await db.query(
    "insert into shopping_queue(user_id,listing_id,kind,event_key,status) values ($1,'fixture-a','match','match','processing'),($2,'fixture-b','match','match','processing')",
    [user, otherUser],
  );
  async function rpc(name, args) {
    assert.equal(name, "record_shopping_email_feedback");
    await db.query("select record_shopping_email_feedback($1,$2,$3,$4)", [
      args._receipt_id,
      args._kind,
      args._provider_id,
      args._tagged_delivery,
    ]);
    return { error: null };
  }
  const compiled = ts.transpileModule(
    readFileSync(new URL("../src/routes/api/shopping-email-events.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const exports = {};
  let reads = 0;
  new Function("require", "exports", compiled)((name) => {
    if (name === "@tanstack/react-router") return { createFileRoute: () => (options) => options };
    if (name === "@/lib/shopping.server")
      return {
        shoppingDb: async () => {
          reads++;
          return { rpc };
        },
      };
    if (name === "@/lib/runtime-env.server") return { serverEnv: () => secret };
    return require(name);
  }, exports);
  function request(
    type = "email.complained",
    { id = randomUUID(), invalid = false, age = 0, emailId = provider, tag = delivery } = {},
  ) {
    const timestamp = String(Math.floor(Date.now() / 1000) - age),
      body = JSON.stringify({
        type,
        data: {
          email_id: emailId,
          tags: { bluebird_shopping_id: tag },
          to: ["private-recipient@example.test"],
          subject: "Not stored in the shopping receipt",
        },
      });
    const signature = createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
      .update(`${id}.${timestamp}.${body}`)
      .digest("base64");
    return new Request("https://onbluebird.com/api/shopping-email-events", {
      method: "POST",
      body,
      headers: {
        "svix-id": id,
        "svix-timestamp": timestamp,
        "svix-signature": "v1," + (invalid ? "invalid" : signature),
      },
    });
  }
  return {
    db,
    user,
    delivery,
    provider,
    request,
    send: (request) => exports.Route.server.handlers.POST({ request }),
    reads: () => reads,
  };
}
test("invalid or stale signatures cannot read or mutate delivery data", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.send(f.request(undefined, { invalid: true }))).status, 401);
  assert.equal((await f.send(f.request(undefined, { age: 600 }))).status, 401);
  assert.equal(f.reads(), 0);
});

test("signed delivery feedback is atomic, durable and monotonic under replay and late webhooks", async (t) => {
  const f = await fixture(t);
  const id = randomUUID();
  assert.equal((await f.send(f.request("email.delivered", { id }))).status, 200);
  await Promise.all([
    f.send(f.request("email.delivered", { id })),
    f.send(f.request("email.sent")),
    f.send(f.request("email.delivery_delayed")),
  ]);
  const accepted = await f.db.query("select * from shopping_deliveries where id=$1", [f.delivery]);
  assert.equal(accepted.rows[0].provider_id, f.provider);
  assert.equal(accepted.rows[0].provider_status, "email.delivered");
  assert.ok(accepted.rows[0].provider_delivered_at);
  await f.send(f.request("email.complained"));
  await f.send(f.request("email.sent"));
  const {
    rows: [snapshot],
  } = await f.db.query(
    `select
    (select to_jsonb(d) from shopping_deliveries d) as delivery,
    (select delivery_blocked from shopping_accounts where user_id=$1) as blocked,
    (select jsonb_object_agg(listing_id,status) from shopping_queue) as queue,
    (select jsonb_agg(to_jsonb(r)) from shopping_email_receipts r) as receipts`,
    [f.user],
  );
  assert.equal(snapshot.delivery.provider_status, "email.complained");
  assert.equal(
    Date.parse(snapshot.delivery.provider_delivered_at),
    new Date(accepted.rows[0].provider_delivered_at).getTime(),
  );
  assert.equal(snapshot.blocked, true);
  assert.deepEqual(snapshot.queue, { "fixture-a": "suppressed", "fixture-b": "processing" });
  assert.equal(snapshot.receipts.filter((r) => r.id === id).length, 1);
  assert.ok(!JSON.stringify(snapshot).includes("private-recipient"));
  assert.ok(!JSON.stringify(snapshot).includes("Not stored"));
});

test("unrelated email and a tag with a conflicting provider message cannot suppress shopping alerts", async (t) => {
  const f = await fixture(t);
  await f.send(f.request("email.delivered"));
  await f.send(f.request("email.bounced", { emailId: randomUUID() }));
  await f.send(f.request("email.bounced", { emailId: randomUUID(), tag: randomUUID() }));
  const { rows } = await f.db.query(
    "select delivery_blocked from shopping_accounts where user_id=$1",
    [f.user],
  );
  assert.equal(rows[0].delivery_blocked, false);
  const { rows: queue } = await f.db.query("select status from shopping_queue where user_id=$1", [
    f.user,
  ]);
  assert.equal(queue[0].status, "processing");
});

test("advertising payloads are allowlisted, independently consented, and cannot be forged into purchases", async () => {
  const compiled = ts.transpileModule(
    readFileSync(new URL("../src/lib/shopping-advertising.server.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  let consent = true;
  const rows = [],
    exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (name === "./runtime-env.server")
      return {
        serverEnv: (key) =>
          ({ META_PIXEL_ID: "12345678", GOOGLE_MEASUREMENT_ID: "G-EXAMPLE" })[key] ?? "",
      };
    if (name === "./shopping-contract") return { shoppingEvent };
    if (name === "./shopping.server")
      return {
        contentHash: async (s) => createHash("sha256").update(s).digest("hex"),
        shoppingControls: async () => ({ advertising: true }),
        shoppingPermission: async () => ({ advertising: consent }),
      };
    throw Error("Unexpected import " + name);
  }, exports);
  const db = {
    from: () => ({
      upsert: async (batch) => {
        rows.push(...batch);
        return { error: null };
      },
    }),
  };
  const event = {
    id: randomUUID(),
    session: randomUUID(),
    kind: "view",
    listingId: "a",
    context: {
      message: "private-message",
      email: "person@example.test",
      latitude: 43.1,
      tax_id: "private-tax",
      fingerprint: "browser-fingerprint",
    },
  };
  await exports.queueShoppingAdvertising(
    db,
    { subject: "u:" + randomUUID(), user: { id: randomUUID() } },
    [event],
  );
  assert.equal(rows.length, 2);
  const payload = JSON.stringify(rows.map((r) => r.payload));
  for (const text of [
    "private-message",
    "person@example.test",
    "private-tax",
    "latitude",
    "fingerprint",
  ])
    assert.ok(!payload.includes(text));
  await exports.queueShoppingAdvertising(db, { subject: "g:" + randomUUID() }, [
    { ...event, id: randomUUID(), kind: "purchase" },
  ]);
  assert.equal(rows.length, 2);
  consent = false;
  await exports.queueShoppingAdvertising(db, { subject: "g:" + randomUUID() }, [
    { ...event, id: randomUUID() },
  ]);
  assert.equal(rows.length, 2);
});
