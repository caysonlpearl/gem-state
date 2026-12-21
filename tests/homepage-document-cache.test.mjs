import test from "node:test";
import assert from "node:assert/strict";
import {
  createGuestDocumentCache,
  guestDocumentKey,
} from "../src/lib/guest-document-cache.server.ts";
import {
  runRequestBackground,
  withRequestBackground,
} from "../src/lib/request-background.server.ts";

test("only canonical guest HTML can enter or read the shared homepage cache", async () => {
  const site = "https://onbluebird.com/";
  const host = "onbluebird.com";
  const key = guestDocumentKey(new Request(site), host);
  assert.ok(key);
  assert.ok(
    guestDocumentKey(new Request(site, { headers: { cookie: "__cf_bm=fixture" } }), host),
  );
  for (const request of [
    new Request(site + "account"),
    new Request(site + "browse?q=sofa"),
    new Request(site + "browse?page=2"),
    new Request(site + "browse?allCategories=true&category=jobs"),
    new Request(site + "browse", { headers: { cookie: "account=fixture" } }),
    new Request(site + "?q=fixture"),
    new Request(site, { method: "POST" }),
    new Request(site, { headers: { authorization: "Bearer fixture" } }),
    new Request(site, { headers: { cookie: "__cf_bm=fixture; account=fixture" } }),
    new Request(site, { headers: { range: "bytes=0-10" } }),
    new Request("https://preview.example/"),
  ])
    assert.equal(guestDocumentKey(request, host), null);

  const saved = new Map();
  const cache = {
    async match(key) {
      return saved.get(key.url)?.clone();
    },
    async put(key, value) {
      saved.set(key.url, value);
    },
  };
  const home = '<main data-public-home-ready="true">Listings</main>';
  const headers = { "content-type": "text/html" };
  let when = 0;
  const documents = createGuestDocumentCache(() => when);
  for (const response of [
    new Response(home, { status: 500, headers }),
    new Response("Temporary catalog fallback", { headers }),
    new Response(home, { headers: { ...headers, "set-cookie": "session=fixture" } }),
    new Response(home, { headers: { ...headers, vary: "Cookie" } }),
    new Response(home, { headers: { ...headers, "cache-control": "private" } }),
  ])
    await documents.store(cache, key, response);
  assert.equal(saved.size, 0);
  assert.equal(await documents.read(undefined, key), undefined);
  await documents.store(cache, key, new Response(home, { headers }));
  assert.equal(saved.get(key.url).headers.get("cache-control"), "public, max-age=30");
  const workerHit = await documents.read(undefined, key);
  assert.equal(workerHit.headers.get("server-timing"), "home-worker;desc=hit");
  assert.equal(await workerHit.text(), home);
  when = 30_000;
  assert.equal(await documents.read(undefined, key), undefined);
  const hit = await createGuestDocumentCache().read(cache, key);
  assert.equal(hit.headers.get("cache-control"), "no-cache");
  assert.equal(hit.headers.get("server-timing"), "home-edge;desc=hit");
  assert.equal(await hit.text(), home);
});

test("complete guest Browse and All Items documents are cached separately", async () => {
  const host = "onbluebird.com";
  const browse = guestDocumentKey(new Request(`https://${host}/browse`), host);
  const allItems = guestDocumentKey(new Request(`https://${host}/browse?allCategories=true`), host);
  assert.ok(browse && allItems);
  assert.notEqual(browse.url, allItems.url);
  const documents = createGuestDocumentCache();
  const response = (body) => new Response(body, { headers: { "content-type": "text/html" } });
  const body = (title) => `<main data-public-browse-ready="true">${title}</main>`;
  await documents.store(undefined, browse, response("<main>Partial results</main>"));
  assert.equal(await documents.read(undefined, browse), undefined);
  await documents.store(undefined, browse, response(body("Browse")));
  await documents.store(undefined, allItems, response(body("All Items")));
  assert.equal(await (await documents.read(undefined, browse)).text(), body("Browse"));
  assert.equal(await (await documents.read(undefined, allItems)).text(), body("All Items"));
});

test("the worker acknowledges foreground work before servicing a saved background task", async () => {
  const scheduled = [];
  let release;
  const task = new Promise((resolve) => {
    release = resolve;
  });
  await withRequestBackground(
    (promise) => scheduled.push(promise),
    () => runRequestBackground(() => task),
  );
  assert.deepEqual(scheduled, [task]);
  release();
  await scheduled[0];
  let ran = false;
  await runRequestBackground(async () => {
    ran = true;
  });
  assert.equal(ran, true);
});

test("new website passwords are checked against the backend's UTF-8 limit", async () => {
  const { newPasswordProblem } = await import("../src/lib/website-password.ts");
  assert.equal(newPasswordProblem("a".repeat(72)), null);
  assert.match(newPasswordProblem("a".repeat(73)), /shorter/);
  assert.equal(newPasswordProblem("🔒".repeat(18)), null);
  assert.match(newPasswordProblem("🔒".repeat(19)), /shorter/);
  assert.match(newPasswordProblem("a".repeat(7)), /at least 8/);
});
