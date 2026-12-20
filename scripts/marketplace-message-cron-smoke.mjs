import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { register } from "node:module";

register(new URL("./worker-wasm-test-loader.mjs", import.meta.url));
process.env.GEM_STATE_SUPABASE_URL = "https://marketplace-email-fixture.invalid";
process.env.GEM_STATE_SUPABASE_SERVICE_ROLE_KEY = "sb_secret_fixture";

const config = JSON.parse(await readFile(new URL("../.output/server/wrangler.json", import.meta.url)));
assert.ok(config.triggers.crons.includes("*/2 * * * *"));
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
async function run(cron) {
  const tasks = [];
  worker.scheduled({ cron }, {}, { waitUntil: (task) => tasks.push(task) });
  await Promise.all(tasks);
}

await run("*/15 * * * *");
assert.deepEqual(calls, []);
await run("*/2 * * * *");
assert.deepEqual(calls, [
  "PATCH /rest/v1/marketplace_message_email_outbox",
  "POST /rest/v1/rpc/claim_marketplace_message_email",
]);
console.log("Marketplace email recovery reached the outbox through the compiled Cron handler.");
