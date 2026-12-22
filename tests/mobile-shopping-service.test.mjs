import * as activityReads from "../src/lib/shopping-activity.server.ts";
import * as recommendationContext from "../src/lib/shopping-recommendation-context.server.ts";
import * as deletionAccess from "../src/lib/account-deletion-access.server.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as contract from "../src/lib/shopping-contract.ts";
import * as listingInput from "../src/lib/shopping-listing-input.ts";
import * as listingPreview from "../src/lib/listing-preview.ts";
import * as mobileContract from "../src/lib/mobile-contract.ts";
import * as protocol from "../src/lib/mobile-api.ts";
import * as nativeEvents from "../src/lib/mobile-shopping.ts";
import * as nativeConsent from "../src/lib/mobile-shopping-consent.ts";
const compile = (file) =>
  ts.transpileModule(readFileSync(new URL("../src/lib/" + file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
function load(source, modules) {
  const exports = {};
  new Function("require", "exports", source)((name) => {
    if (!(name in modules)) throw Error("Unexpected provider/module " + name);
    return modules[name];
  }, exports);
  return exports;
}
let websiteDatabase;
const shared = load(compile("shopping.server.ts"), {
  "./shopping-contract.ts": contract,
  "./shopping-listing-input.ts": listingInput,
  "./shopping-activity.server.ts": activityReads,
  "./shopping-recommendation-context.server.ts": recommendationContext,
  "./account-deletion-access.server.ts": deletionAccess,
  "./mobile-shopping.ts": nativeEvents,
  "./listing-preview.ts": listingPreview,
  "./shopping-advertising.server": { queueShoppingAdvertising: async () => undefined },
  "@/integrations/supabase/client.server": {
    get supabaseAdmin() {
      return websiteDatabase;
    },
  },
});
const handle = load(compile("mobile-shopping.server.ts"), {
  "./mobile-api": protocol,
  "./mobile-contract": mobileContract,
  "./mobile-shopping": nativeEvents,
  "./mobile-shopping-consent": nativeConsent,
  "./shopping.server": shared,
  "./listing-preview.ts": listingPreview,
}).handleMobileShopping;
function fixture({ onVisual } = {}) {
  let subject;
  do {
    subject = "g:" + randomUUID();
  } while (createHash("sha256").update(subject).digest()[0] % 10 === 0);
  const now = new Date().toISOString(),
    session = randomUUID(),
    rpc = [],
    reads = [];
  const car = {
    id: "dealerfeed-car",
    title: "Ford truck",
    categorySlug: "cars-trucks",
    priceCents: 2000000,
    city: "Boise",
    state: "ID",
    createdAt: now,
    vehicle: { make: "Ford", model: "F150", year: 2024 },
  };
  const other = { ...car, id: "dealerfeed-other" },
    weapon = { ...car, id: "dealerfeed-weapon", categorySlug: "firearms", title: "A rifle" };
  const tables = {
    shopping_privacy: [{ subject, personalization: true, history_after: "1970-01-01" }],
    shopping_controls: [
      { id: true, tracking: true, recommendations: true, model_version: "rules-v1" },
    ],
    shopping_events: [car, weapon].map((c) => ({
      id: randomUUID(),
      subject,
      kind: "view",
      listing_id: c.id,
      session_id: session,
      occurred_at: now,
    })),
    shopping_inventory: [car, other, weapon].map((card) => ({
      listing_id: card.id,
      category: card.categorySlug,
      card,
      valid_until: new Date(Date.now() + 3600000).toISOString(),
      first_seen_at: now,
      content_hash: "hash",
    })),
    shopping_choices: [],
    partner_job_reports: [],
    partner_vehicle_reports: [],
    shopping_favorites: [],
    shopping_experiments: [],
    mobile_account_deletions: [],
    shopping_accounts: [],
    shopping_member_favorites: [],
  };
  const db = {
    rpc: (name, args) => {
      rpc.push({ name, args });
      if (name === "shopping_saved_interests")
        return db.from("shopping_member_favorites").eq("member_id", args.member_id);
      if (name === "account_session_state") return { data: "active", error: null };
      if (name === "shopping_published_dealer_ids")
        return {
          data: tables.shopping_inventory
            .map((row) => row.listing_id)
            .filter((id) => id.startsWith("dealerfeed-") && args.p_record_ids.includes(id.slice(11))),
          error: null,
        };
      if (name === "read_published_dealer_inventory")
        return {
          data: {
            vehicles: tables.shopping_inventory.map((r) => ({
              id: r.listing_id.replace("dealerfeed-", ""),
            })),
          },
        };
      if (name === "shopping_visual_candidates") {
        if (onVisual) return onVisual(args, tables);
        return {
          data: [
            { seed_id: car.id, listing_id: other.id, card: other, similarity: 1 },
            { seed_id: car.id, listing_id: weapon.id, card: weapon, similarity: 1 },
          ],
        };
      }
      return { data: [] };
    },
    from(name) {
      assert(name in tables, "Unexpected table " + name);
      let rows = tables[name],
        start = 0,
        end = Infinity,
        projection;
      const q = {
        select(columns) {
          projection = columns;
          reads.push({ table: name, projection: columns });
          return q;
        },
        eq(key, val) {
          rows = rows.filter(
            (r) => (key === "card->home->>mode" ? r.card.home?.mode : r[key]) === val,
          );
          return q;
        },
        ilike(key, pattern) {
          assert.equal(key, "card->>title");
          const word = pattern.slice(1, -1).toLowerCase();
          rows = rows.filter((row) => row.card.title.toLowerCase().includes(word));
          return q;
        },
        gt(key, val) {
          rows = rows.filter((r) => r[key] > val);
          return q;
        },
        gte(key, val) {
          rows = rows.filter((r) => r[key] >= val);
          return q;
        },
        in(key, values) {
          rows = rows.filter((r) => values.includes(r[key]));
          return q;
        },
        order() {
          return q;
        },
        abortSignal() {
          return q;
        },
        retry(value) {
          assert.equal(value, false);
          return q;
        },
        range(a, b) {
          start = a;
          end = b;
          return q;
        },
        limit(n) {
          rows = rows.slice(0, n);
          return q;
        },
        upsert(input) {
          if (name === "shopping_events") {
            rows = input.filter((row) => !tables[name].some(({ id }) => id === row.id));
            tables[name].push(...rows);
          }
          return q;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        single: async () => ({ data: rows[0] ?? null, error: null }),
        then(resolve) {
          return Promise.resolve({
            data: rows.slice(start, end + 1).map((row) =>
              projection === "listing_id,category,mode:card->home->>mode"
                ? {
                    listing_id: row.listing_id,
                    category: row.category,
                    mode: row.card.home?.mode ?? null,
                  }
                : row,
            ),
            error: null,
            count: rows.length,
          }).then(resolve);
        },
      };
      return q;
    },
  };
  return { db, subject, tables, rpc, reads, car, weapon };
}
test("store recommendations reuse shared ranking but never learn from or return restricted website inventory", async () => {
  const f = fixture();
  const result = await shared.shoppingRecommendations(f.db, f.subject, {
    eligible: mobileContract.mobileListingAllowed,
  });
  assert(result.recent.some((c) => c.id === f.car.id));
  assert(result.recommended.some((c) => c.id === "dealerfeed-other"));
  assert(
    ![...result.recent, ...result.continuing, ...result.recommended].some(
      (c) => c.id === f.weapon.id,
    ),
  );
  const seeds = f.rpc.find((r) => r.name === "shopping_visual_candidates").args.seed_ids;
  assert(!seeds.includes(f.weapon.id));
  assert(
    f.rpc.every((r) =>
      ["shopping_visual_candidates", "read_published_dealer_inventory", "shopping_published_dealer_ids"].includes(r.name),
    ),
    "Only private vector lookup; no listing-provider calls",
  );
});

const inventoryRow = (card) => ({
  listing_id: card.id,
  category: card.categorySlug,
  card,
  valid_until: new Date(Date.now() + 3600000).toISOString(),
  first_seen_at: new Date().toISOString(),
  content_hash: "synthetic",
});
const view = (subject, id, at = new Date().toISOString()) => ({
  id: randomUUID(),
  subject,
  kind: "view",
  listing_id: id,
  session_id: randomUUID(),
  occurred_at: at,
});

test("website For You and the app rank the same eligible inventory for the same shopping history", async () => {
  const f = fixture();
  websiteDatabase = f.db;
  const websiteRequest = () =>
    new Request("https://onbluebird.com/api/shopping?action=recommendations&scope=home", {
      headers: { Cookie: `__Host-bb_shopper=${f.subject.slice(2)}` },
    });
  for (const [id, categorySlug, title] of [
    ["native-desk", "furniture", "Oak desk"],
    ["native-job", "jobs", "Retail position"],
    ["native-service", "services", "Yard maintenance"],
  ]) {
    f.tables.shopping_inventory.push(
      inventoryRow({ ...f.car, id, categorySlug, title, vehicle: null }),
    );
  }
  const app = await handle(
    new Request("https://onbluebird.com/api/mobile/v1/recommendations", {
      headers: { "X-Bluebird-Install": f.subject.slice(2) },
    }),
    "recommendations",
    f.db,
    null,
  );
  const website = await shared.handleShoppingRequest(websiteRequest());
  assert.equal(website.status, 200);
  assert.equal(website.headers.get("Cache-Control"), "private, no-store");
  const cards = (await website.json()).recommended;
  assert.ok(cards.some((card) => card.id === "native-desk"));
  assert.ok(cards.some((card) => card.id === "dealerfeed-other"));
  assert.ok(cards.every((card) => ["furniture", "cars-trucks"].includes(card.categorySlug)));
  assert.deepEqual(
    cards.map((card) => card.id),
    app.recommended.map((card) => card.id),
  );

  f.tables.shopping_privacy[0].personalization = false;
  const withdrawn = await shared.handleShoppingRequest(websiteRequest());
  assert.deepEqual((await withdrawn.json()).recommended, []);
});

test("signed-in searches and views update For You both ways across the three markets", async () => {
  const f = fixture();
  websiteDatabase = f.db;
  const member = randomUUID(), anotherMember = randomUUID(), install = randomUUID();
  const tokens = new Map([["web-session", member], ["phone-session", member], ["different-account", anotherMember]]);
  const session = randomUUID();
  f.db.auth = {
    getClaims: async (token) => ({
      data: { claims: { sub: tokens.get(token), session_id: session } },
    }),
  };
  for (const id of [member, anotherMember]) {
    f.tables.shopping_privacy.push({ subject: "u:" + id, personalization: true, history_after: "1970-01-01" });
    f.tables.shopping_accounts.push({
      user_id: id,
      terms_version: contract.SHOPPING_POLICY_VERSION,
      mobile_terms_version: mobileContract.MOBILE_POLICY_VERSION,
      mobile_terms_accepted_at: new Date().toISOString(),
    });
  }
  const web = (action, body, token = "web-session") =>
    shared.handleShoppingRequest(
      new Request(`https://onbluebird.com/api/shopping?action=${action}`, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
  const app = (path, body, id = member) =>
    handle(
      new Request(`https://onbluebird.com/api/mobile/v1/${path}`, {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer phone-session", "X-Bluebird-Install": install, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      }), path, f.db, { id },
    );
  const cases = [
    ["vehicles", "cars-trucks", "Toyota RAV4", { vehicle: { make: "Toyota", model: "RAV4" } }, {}],
    ["homes", "other-real-estate", "Juniper townhouse", { home: { mode: "rent", bedrooms: 3 } }, { homeTab: "rent" }],
    ["items", "furniture", "Walnut bookshelf", { itemDetails: { itemType: "bookshelf" } }, {}],
  ];
  const entries = cases.map(([market, categorySlug, phrase, attributes, filters]) => {
    const id = (categorySlug === "cars-trucks" ? "dealerfeed-" : "listing-") + randomUUID();
    const card = { ...f.car, vehicle: null, id, categorySlug, title: phrase, ...attributes };
    f.tables.shopping_inventory.push(inventoryRow(card));
    return { market, card, search: { q: phrase, category: categorySlug, ...filters } };
  });
  const event = (kind, details) => ({ id: randomUUID(), session, kind, at: new Date().toISOString(), ...details });
  const initial = (await app("recommendations")).recommended;
  assert.ok(initial.every((card) => !card.recommendationReason));
  const source = await web("events", {
    personalization: true,
    events: entries.map(({ search }) => event("search", { search })),
  });
  assert.equal(source.status, 200);
  assert.equal((await source.json()).accepted, 3);
  const fromWeb = await app("recommendations");
  assert.equal(fromWeb.personalized, true);
  for (const { market, card } of entries)
    assert.ok(
      fromWeb.recommended.some((candidate) => candidate.id === card.id && candidate.recommendationReason === "Matches a recent search"),
      market + ": website search reached the app",
    );
  assert.ok(f.rpc.some(({ name }) => name === "shopping_published_dealer_ids"));

  for (const { card } of entries)
    f.tables.shopping_member_favorites.push({ member_id: member, listing_id: card.id, saved_at: new Date().toISOString() });
  assert.equal((await app("activity", { events: entries.map(({ card }) => event("view", { listingId: card.id })) })).accepted, 3);
  const across = await web("recommendations&scope=home");
  assert.equal(across.status, 200);
  assert.equal(across.headers.get("Cache-Control"), "private, no-store");
  const fromApp = await across.json();
  for (const { market, card } of entries) {
    assert.ok(fromApp.recent.some((candidate) => candidate.id === card.id), market + ": app view reached the website");
    assert.ok(fromApp.continuing.some((candidate) => candidate.id === card.id), market + ": app save reached the website");
  }
  const phoneAgain = await app("recommendations");
  assert.deepEqual(phoneAgain.recommended.map(({ id }) => id), fromApp.recommended.slice(0, 8).map(({ id }) => id));
  const other = await web("recommendations&scope=home", undefined, "different-account");
  assert.equal((await other.json()).personalized, false);

  const permission = f.tables.shopping_privacy.find(({ subject }) => subject === "u:" + member);
  permission.personalization = false;
  const privacy = await web("privacy");
  assert.equal((await privacy.json()).privacy.personalization, false);
  assert.equal((await app("shopping")).personalization, false);
  assert.deepEqual((await app("recommendations")).recommended, []);
  assert.deepEqual((await (await web("recommendations&scope=home")).json()).recent, []);
  permission.personalization = true;
  permission.history_after = new Date(Date.now() + 1000).toISOString();
  assert.equal((await app("recommendations")).personalized, false, "reset history does not reappear");
});

test("For You returns 15 recommendations when available and keeps the app at eight", async () => {
  const f = fixture();
  websiteDatabase = f.db;
  for (let index = 0; index < 20; index++) {
    f.tables.shopping_inventory.push(
      inventoryRow({
        ...f.car,
        id: `desk-${index}`,
        categorySlug: "furniture",
        title: `Desk ${index}`,
        vehicle: null,
      }),
    );
  }
  const website = await shared.handleShoppingRequest(
    new Request("https://onbluebird.com/api/shopping?action=recommendations&scope=home", {
      headers: { Cookie: `__Host-bb_shopper=${f.subject.slice(2)}` },
    }),
  );
  assert.equal(website.status, 200);
  const { recommended } = await website.json();
  assert.equal(recommended.length, 15);
  assert.equal(new Set(recommended.map(({ id }) => id)).size, 15);
  const app = await handle(
    new Request("https://onbluebird.com/api/mobile/v1/recommendations", {
      headers: { "X-Bluebird-Install": f.subject.slice(2) },
    }),
    "recommendations",
    f.db,
    null,
  );
  assert.equal(app.recommended.length, 8);
});

test("website visual matches return up to 15 distinct available listings", async () => {
  const seed = "listing-seed";
  const removed = "listing-removed";
  const row = (id, isMock = false) => ({ listing_id: id, card: { id, isMock } });
  const f = fixture({
    onVisual: () => ({
      data: [
        row(seed),
        row(removed),
        row("demo", true),
        row("match-0"),
        ...Array.from({ length: 20 }, (_, i) => row(`match-${i}`)),
      ],
    }),
  });
  f.tables.partner_job_reports.push({ listing_id: removed, status: "reviewed" });
  websiteDatabase = f.db;
  const response = await shared.handleShoppingRequest(
    new Request(`https://onbluebird.com/api/shopping?action=similar&listing=${seed}`),
  );
  assert.equal(response.status, 200);
  const { cards } = await response.json();
  assert.deepEqual(
    cards.map(({ id }) => id),
    Array.from({ length: 15 }, (_, i) => `match-${i}`),
  );
});

test("the vehicle recommendation scope learns from eligible vehicle history and excludes other inventory", async () => {
  const f = fixture();
  const desk = {
    ...f.car,
    id: "native-desk",
    title: "Oak desk",
    categorySlug: "furniture",
    vehicle: null,
  };
  f.tables.shopping_inventory.push(inventoryRow(desk));
  f.tables.shopping_events.push(view(f.subject, desk.id));
  const result = await handle(
    new Request("https://onbluebird.com/api/mobile/v1/recommendations?scope=vehicles", {
      headers: { "X-Bluebird-Install": f.subject.slice(2) },
    }),
    "recommendations",
    f.db,
    null,
  );
  assert(result.recommended.some((c) => c.id === "dealerfeed-other"));
  for (const card of [...result.recent, ...result.continuing, ...result.recommended])
    assert.equal(card.categorySlug, "cars-trucks");
  assert(
    !f.rpc.find((r) => r.name === "shopping_visual_candidates").args.seed_ids.includes(desk.id),
  );
  assert(
    f.rpc.every((r) =>
      ["shopping_visual_candidates", "read_published_dealer_inventory", "shopping_published_dealer_ids"].includes(r.name),
    ),
  );
  f.tables.shopping_privacy[0].personalization = false;
  const withdrawn = await handle(
    new Request("https://onbluebird.com/api/mobile/v1/recommendations?scope=vehicles", {
      headers: { "X-Bluebird-Install": f.subject.slice(2) },
    }),
    "recommendations",
    f.db,
    null,
  );
  assert.deepEqual(withdrawn.recommended, []);
  await assert.rejects(
    () =>
      handle(
        new Request("https://onbluebird.com/api/mobile/v1/recommendations?scope=unknown", {
          headers: { "X-Bluebird-Install": f.subject.slice(2) },
        }),
        "recommendations",
        f.db,
        null,
      ),
    /recommendation category/,
  );
});

test("shared app and website ranking retain a lighter category alongside a dominant vehicle interest", async () => {
  let desk, similar;
  const f = fixture({
    onVisual: (args) => ({
      data: args.seed_ids.includes(desk.id)
        ? [{ seed_id: desk.id, listing_id: similar.id, card: similar, similarity: 1 }]
        : [],
    }),
  });
  desk = {
    ...f.car,
    id: "dealerfeed-desk",
    title: "Synthetic desk",
    categorySlug: "home-garden",
    priceCents: 5000,
  };
  similar = { ...desk, id: "dealerfeed-similar-desk", title: "Synthetic similar desk" };
  f.tables.shopping_inventory.push(inventoryRow(desk), inventoryRow(similar));
  for (let i = 0; i < 10; i++) {
    const car = { ...f.car, id: `dealerfeed-interest-${i}` };
    f.tables.shopping_inventory.push(inventoryRow(car));
    for (let visit = 0; visit < 5; visit++) f.tables.shopping_events.push(view(f.subject, car.id));
  }
  f.tables.shopping_events.push(view(f.subject, desk.id));
  const result = await shared.shoppingRecommendations(f.db, f.subject, {
    eligible: mobileContract.mobileListingAllowed,
  });
  const seeds = f.rpc.find((r) => r.name === "shopping_visual_candidates").args.seed_ids;
  assert(seeds.includes(desk.id));
  assert.equal(seeds.length, 8);
  assert(
    result.recommended.some((card) => card.id === similar.id),
    "The lighter interest actually reaches the shared ranking result",
  );
  assert(
    f.rpc.every((r) =>
      ["shopping_visual_candidates", "read_published_dealer_inventory", "shopping_published_dealer_ids"].includes(r.name),
    ),
    "All candidates come from existing private vectors and cached published inventory",
  );
  assert(
    !f.reads.some((r) => r.projection === "listing_id,category,mode:card->home->>mode"),
    "The existing native eligibility read supplies category contexts without another lookup",
  );
});

test("Recently viewed resolves an older newly revisited listing independently of visual seeds and the newest public page", async () => {
  const f = fixture({ onVisual: () => ({ data: [] }) });
  f.tables.shopping_events = [];
  f.tables.shopping_inventory = [];
  for (let i = 0; i < 220; i++)
    f.tables.shopping_inventory.push(inventoryRow({ ...f.car, id: `dealerfeed-fresh-${i}` }));
  const old = new Date(Date.now() - 3 * 86400000).toISOString();
  for (let i = 0; i < 8; i++) {
    const card = { ...f.car, id: `dealerfeed-seed-${i}`, categorySlug: `synthetic-category-${i}` };
    f.tables.shopping_inventory.push(inventoryRow(card));
    for (let visit = 0; visit < 5; visit++)
      f.tables.shopping_events.push(view(f.subject, card.id, old));
  }
  const revisited = {
    ...f.car,
    id: "dealerfeed-older-revisited",
    categorySlug: "home-garden",
    title: "Synthetic older inventory",
  };
  f.tables.shopping_inventory.push(inventoryRow(revisited));
  f.tables.shopping_events.push(view(f.subject, revisited.id));
  const result = await shared.shoppingRecommendations(f.db, f.subject);
  assert(
    !f.rpc
      .find((r) => r.name === "shopping_visual_candidates")
      .args.seed_ids.includes(revisited.id),
    "The revisited item is intentionally below the eight stronger seed categories",
  );
  assert.equal(result.recent[0].id, revisited.id);
  assert.equal(
    result.model,
    "rules-v1:category-seeds-v2:search-intents-v1:balanced-feed-v1:engagement-v1",
    "Missing vectors do not block useful history; exposure identifies the new selection strategy",
  );
  assert.equal(
    f.reads.filter((r) => r.projection === "listing_id,category,mode:card->home->>mode").length,
    1,
  );
  f.tables.shopping_inventory.find((row) => row.listing_id === revisited.id).valid_until = new Date(
    Date.now() - 60000,
  ).toISOString();
  const expired = await shared.shoppingRecommendations(f.db, f.subject);
  assert(
    ![...expired.recent, ...expired.continuing, ...expired.recommended].some(
      (card) => card.id === revisited.id,
    ),
    "Expired cache references cannot become visible history or recommendations",
  );
});

test("an older eligible public listing backfills Recently viewed after eight newer views expire", async () => {
  const f = fixture({ onVisual: () => ({ data: [] }) });
  f.tables.shopping_events = [];
  f.tables.shopping_inventory = [];
  for (let i = 0; i < 8; i++) {
    const card = { ...f.car, id: `dealerfeed-expired-${i}` };
    f.tables.shopping_inventory.push({
      ...inventoryRow(card),
      valid_until: new Date(Date.now() - 1000).toISOString(),
    });
    f.tables.shopping_events.push(
      view(f.subject, card.id, new Date(Date.now() - i * 60000).toISOString()),
    );
  }
  const older = { ...f.car, id: "dealerfeed-older-active" };
  f.tables.shopping_inventory.push(inventoryRow(older));
  f.tables.shopping_events.push(
    view(f.subject, older.id, new Date(Date.now() - 86400000).toISOString()),
  );
  const rows = await shared.shoppingRecommendations(f.db, f.subject);
  assert.deepEqual(
    rows.recent.map((card) => card.id),
    [older.id],
  );
  assert(
    !f.rpc.find((r) => r.name === "shopping_visual_candidates").args.seed_ids.includes(older.id),
    "The eligible replacement is not a top-eight visual seed",
  );
});

test("withdrawal or history clearing after the activity snapshot cannot return the old personalized rows", async () => {
  for (const action of ["withdraw", "clear"]) {
    const f = fixture({
      onVisual: (_args, tables) => {
        if (action === "withdraw") tables.shopping_privacy[0].personalization = false;
        else tables.shopping_privacy[0].history_after = new Date().toISOString();
        return { data: [] };
      },
    });
    const rows = await shared.shoppingRecommendations(f.db, f.subject, {
      eligible: mobileContract.mobileListingAllowed,
    });
    assert.deepEqual(rows.recent, []);
    assert.deepEqual(rows.continuing, []);
    assert.deepEqual(rows.recommended, []);
  }
});

test("Continue shopping resolves an old explicit favorite even when stronger purchased interests supply every visual seed", async () => {
  const f = fixture({ onVisual: () => ({ data: [] }) });
  f.tables.shopping_events = [];
  f.tables.shopping_inventory = [];
  for (let i = 0; i < 220; i++)
    f.tables.shopping_inventory.push(inventoryRow({ ...f.car, id: `dealerfeed-fresh-${i}` }));
  for (let i = 0; i < 8; i++) {
    const card = {
      ...f.car,
      id: `dealerfeed-purchased-${i}`,
      categorySlug: `synthetic-category-${i}`,
    };
    f.tables.shopping_inventory.push(inventoryRow(card));
    f.tables.shopping_events.push({ ...view(f.subject, card.id), kind: "purchase" });
  }
  const favorite = { ...f.car, id: "dealerfeed-old-favorite", categorySlug: "home-garden" };
  f.tables.shopping_inventory.push(inventoryRow(favorite));
  f.tables.shopping_favorites.push({
    subject: f.subject,
    listing_id: favorite.id,
    saved_at: new Date(Date.now() - 100 * 86400000).toISOString(),
  });
  const rows = await shared.shoppingRecommendations(f.db, f.subject);
  assert(
    !f.rpc.find((r) => r.name === "shopping_visual_candidates").args.seed_ids.includes(favorite.id),
  );
  assert.equal(rows.continuing[0].id, favorite.id);
  assert.deepEqual(rows.recent, [], "A save or purchase is not manufactured into a detail visit");
  assert(!rows.recommended.some((card) => card.id.startsWith("dealerfeed-purchased-")));
});
test("native privacy changes derive guest identity from a validated install header and keep ad consent separate", async () => {
  const f = fixture(),
    id = f.subject.slice(2);
  let request = new Request("https://onbluebird.com/api/mobile/v1/shopping/privacy", {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Bluebird-Install": id },
    body: JSON.stringify({
      personalization: false,
      advertising: false,
      subject: "u:victim",
      userId: randomUUID(),
    }),
  });
  await handle(request, "shopping/privacy", f.db, null);
  assert.deepEqual(f.rpc[0], {
    name: "mobile_set_personalization",
    args: { _subject: f.subject, _user: null, _allowed: false },
  });
  await assert.rejects(
    () =>
      handle(new Request("https://onbluebird.com/api/mobile/v1/shopping"), "shopping", f.db, null),
    (e) => e.status === 400,
  );
});
test("native similarity filters restricted seeds and candidates without a provider request", async () => {
  const f = fixture(),
    headers = { "X-Bluebird-Install": f.subject.slice(2) };
  const allowed = await handle(
    new Request("https://onbluebird.com/api/mobile/v1/similar?listingId=" + f.car.id, { headers }),
    "similar",
    f.db,
    null,
  );
  assert.deepEqual(
    allowed.cards.map((c) => c.id),
    ["dealerfeed-other"],
  );
  const before = f.rpc.length;
  const denied = await handle(
    new Request("https://onbluebird.com/api/mobile/v1/similar?listingId=" + f.weapon.id, {
      headers,
    }),
    "similar",
    f.db,
    null,
  );
  assert.deepEqual(denied.cards, []);
  assert.equal(f.rpc.length, before);
});

test("signed-in app learning needs explicit native terms while withdrawal and history clearing remain available", async () => {
  const f = fixture(),
    user = { id: randomUUID() },
    subject = `u:${user.id}`;
  f.tables.shopping_privacy.push({ subject, personalization: true, history_after: "1970-01-01" });
  f.tables.shopping_accounts.push({
    user_id: user.id,
    terms_version: mobileContract.MOBILE_POLICY_VERSION,
    shopping_alerts: true,
  });
  const request = (path, method = "GET", body) =>
    new Request(`https://onbluebird.com/api/mobile/v1/${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  assert.equal((await handle(request("shopping"), "shopping", f.db, user)).personalization, false);
  assert.deepEqual(
    (await handle(request("recommendations"), "recommendations", f.db, user)).recommended,
    [],
  );
  for (const [path, method, body] of [
    ["activity", "POST", { events: [] }],
    ["shopping/privacy", "PUT", { personalization: true }],
  ])
    await assert.rejects(
      () => handle(request(path, method, body), path, f.db, user),
      (e) => e.status === 409 && e.code === "terms_required",
    );
  assert.equal(f.rpc.length, 0, "Terms rejection cannot write activity or privacy");
  await handle(
    request("shopping/privacy", "PUT", { personalization: false }),
    "shopping/privacy",
    f.db,
    user,
  );
  await handle(request("shopping/clear", "POST", {}), "shopping/clear", f.db, user);
  assert.deepEqual(
    f.rpc.map((r) => r.name),
    ["mobile_set_personalization", "mobile_clear_shopping_history"],
  );
  assert(f.rpc.every((r) => r.args._subject === subject && r.args._user === user.id));
  Object.assign(f.tables.shopping_accounts[0], {
    mobile_terms_version: mobileContract.MOBILE_POLICY_VERSION,
    mobile_terms_accepted_at: new Date().toISOString(),
  });
  assert.equal((await handle(request("shopping"), "shopping", f.db, user)).personalization, true);
  await handle(
    request("shopping/privacy", "PUT", { personalization: true }),
    "shopping/privacy",
    f.db,
    user,
  );
  assert.equal(f.rpc.at(-1).args._allowed, true);
});

test("interested categories remain recommendable beyond the newest global page when vectors are missing", async () => {
  const f = fixture({ onVisual: () => ({ data: [] }) });
  const seed = {
    ...f.car,
    id: "dealerfeed-older-desk",
    title: "Desk",
    categorySlug: "home-garden",
    priceCents: 5000,
  };
  const match = { ...seed, id: "dealerfeed-related-desk" };
  f.tables.shopping_inventory.splice(
    0,
    Infinity,
    ...Array.from({ length: 220 }, (_, n) => inventoryRow({ ...f.car, id: `dealerfeed-new-${n}` })),
    inventoryRow(seed),
    inventoryRow(match),
  );
  f.tables.shopping_events.splice(0, Infinity, view(f.subject, seed.id));
  const result = await shared.shoppingRecommendations(f.db, f.subject, {
    eligible: mobileContract.mobileListingAllowed,
  });
  assert(result.recommended.some((card) => card.id === match.id));
  assert(
    f.rpc.every((r) =>
      ["shopping_visual_candidates", "read_published_dealer_inventory", "shopping_published_dealer_ids"].includes(r.name),
    ),
  );
});

test("a search-only shopper retrieves related cached inventory beyond the newest global page", async () => {
  const f = fixture({ onVisual: () => ({ data: [] }) });
  const desk = {
    ...f.car,
    id: "dealerfeed-search-desk",
    title: "Oak writing desk",
    categorySlug: "home-garden",
    priceCents: 5000,
  };
  f.tables.shopping_inventory.splice(
    0,
    Infinity,
    ...Array.from({ length: 220 }, (_, n) =>
      inventoryRow({ ...f.car, id: `dealerfeed-search-new-${n}` }),
    ),
    inventoryRow(desk),
  );
  f.tables.shopping_events.splice(0, Infinity, {
    id: randomUUID(),
    subject: f.subject,
    kind: "search",
    session_id: randomUUID(),
    occurred_at: new Date().toISOString(),
    search: { category: "home-garden", q: "writing desk", priceMax: 100 },
  });
  const result = await shared.shoppingRecommendations(f.db, f.subject, {
    eligible: mobileContract.mobileListingAllowed,
  });
  assert(result.recommended.some((card) => card.id === desk.id));
  assert.deepEqual(result.recent, [], "A search never manufactures a detail view");
  assert(
    f.rpc.every((r) =>
      ["shopping_visual_candidates", "read_published_dealer_inventory", "shopping_published_dealer_ids"].includes(r.name),
    ),
  );
});

test("cat then car remains mixed through repeated reads of persisted history", async () => {
  const f = fixture({ onVisual: () => ({ data: [] }) });
  const seed = {
    ...f.car,
    id: "fixture-pet-seed",
    title: "Cat",
    categorySlug: "pets",
    priceCents: 0,
    vehicle: null,
  };
  const pool = [
    seed,
    ...["pets", "cars-trucks", "furniture", "other-real-estate"].flatMap((categorySlug) =>
      Array.from({ length: 10 }, (_, n) => ({
        ...f.car,
        id: `fixture-${categorySlug}-${n}`,
        title: `Public ${categorySlug} ${n}`,
        categorySlug,
        vehicle: null,
        priceCents: categorySlug === "pets" ? 0 : 10000,
      })),
    ),
  ];
  f.tables.shopping_inventory = pool.map(inventoryRow);
  f.tables.shopping_events = [view(f.subject, seed.id)];
  const request = () =>
    new Request("https://onbluebird.com/api/mobile/v1/recommendations", {
      headers: { "X-Bluebird-Install": f.subject.slice(2) },
    });
  const first = await handle(request(), "recommendations", f.db, null);
  assert.equal(first.recommended.length, 8);
  assert(first.recommended.filter((card) => card.categorySlug === "pets").length <= 2);
  f.tables.shopping_events.push(view(f.subject, "fixture-cars-trucks-0"));
  const next = await handle(request(), "recommendations", f.db, null);
  const reopened = await handle(request(), "recommendations", f.db, null);
  for (const category of ["pets", "cars-trucks"])
    assert(next.recommended.some((card) => card.categorySlug === category));
  assert.deepEqual(
    reopened.recommended.map((card) => card.id),
    next.recommended.map((card) => card.id),
  );
  assert(
    f.rpc.every((call) =>
      ["shopping_visual_candidates", "read_published_dealer_inventory", "shopping_published_dealer_ids"].includes(call.name),
    ),
  );
});
