import assert from "node:assert/strict";
import { register } from "node:module";

register(new URL("./worker-wasm-test-loader.mjs", import.meta.url));
process.env.GEM_STATE_SUPABASE_URL = "https://marketplace-email-fixture.invalid";
process.env.GEM_STATE_SUPABASE_SERVICE_ROLE_KEY = "sb_secret_fixture";
process.env.CRON_SECRET = "marketplace-cron-fixture";

const calls = [];
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : (input.url ?? input.href));
  assert.equal(url.hostname, "marketplace-email-fixture.invalid");
  calls.push(`${init.method} ${url.pathname}`);
  if (init.method === "PATCH") return new Response(null, { status: 204 });
  assert.deepEqual(JSON.parse(init.body), { p_message: null, p_limit: 3 });
  return Response.json([]);
};

const worker = (await import("../.output/server/index.mjs")).default;
const run = (authorization) =>
  worker.fetch(
    new Request("https://onbluebird.com/api/internal/marketplace-message-email", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
    {},
    { waitUntil() {} },
  );

assert.equal((await run()).status, 401);
assert.equal((await run("Bearer wrong-fixture")).status, 401);
assert.deepEqual(calls, []);
const response = await run("Bearer marketplace-cron-fixture");
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { processed: true });
assert.deepEqual(calls, [
  "PATCH /rest/v1/marketplace_message_email_outbox",
  "POST /rest/v1/rpc/claim_marketplace_message_email",
]);
console.log("Marketplace email recovery reached the outbox through the authenticated scheduled route.");
