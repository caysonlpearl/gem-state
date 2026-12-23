import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import ts from "typescript";
import { shoppingActivity } from "../src/lib/shopping.server.ts";
import * as contract from "../src/lib/shopping-contract.ts";
import * as deliveryEligibility from "../src/lib/shopping-delivery-eligibility.ts";
import * as marketing from "../src/lib/shopping-marketing.ts";
import * as listingChanges from "../src/lib/saved-search-listing-changes.ts";
import * as settingsContract from "../src/lib/requested-alert-delivery.ts";
import * as settingsServer from "../src/lib/requested-alert-delivery.server.ts";
const source = readFileSync(
  new URL("../src/lib/shopping-worker.server.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
function harness({
  alerts = true,
  requested = false,
  confirmed = true,
  notifications = true,
  beforeHandoff = () => {},
  duringActivity = () => {},
} = {}) {
  const user = randomUUID(),
    qid = randomUUID(),
    search = randomUUID(),
    emails = [];
  const now = new Date().toISOString();
  const card = {
    id: "dealerfeed-a",
    title: "Ford F-150",
    categorySlug: "cars-trucks",
    priceCents: 3000000,
    city: "Boise",
    state: "ID",
    createdAt: now,
  };
  const tables = {
    shopping_accounts: [
      {
        user_id: user,
        shopping_alerts: alerts,
        suppressed_at: null,
        history_after: "1970-01-01",
        unsubscribe_token: randomUUID(),
        delivery_blocked: false,
      },
    ],
    shopping_queue: [
      {
        id: qid,
        user_id: user,
        listing_id: card.id,
        kind: requested ? "match" : "price_drop",
        event_key: "price:one",
        payload: requested
          ? { search_ids: [search] }
          : { price_version: "one", previous_price_cents: 3300000 },
        requested,
        status: "pending",
        created_at: now,
        notification_id: randomUUID(),
      },
    ],
    shopping_inventory: [
      {
        listing_id: card.id,
        card,
        price_cents: card.priceCents,
        previous_price_cents: 3300000,
        price_version: "one",
        first_seen_at: now,
        saved_search_tracked: false,
        valid_until: new Date(Date.now() + 86400000).toISOString(),
      },
    ],
    saved_searches: [
      {
        id: search,
        user_id: user,
        search: { category: "cars-trucks" },
        paused: false,
        email_alerts: true,
        created_at: "2026-01-01",
        updated_at: "2026-01-01",
      },
    ],
    mobile_account_deletions: [],
    shopping_privacy: [
      { subject: "u:" + user, personalization: true, history_after: "1970-01-01" },
    ],
    shopping_events: [
      {
        id: randomUUID(),
        subject: "u:" + user,
        session_id: randomUUID(),
        kind: "view",
        listing_id: card.id,
        occurred_at: new Date(Date.now() - 2 * 86400000).toISOString(),
        search: {},
        context: {},
      },
    ],
    shopping_favorites: [],
    account_notification_preferences: [],
    shopping_deliveries: [],
    notifications: [],
  };
  function query(table) {
    const filters = [];
    let mode = "read",
      value,
      options,
      one = false,
      start = 0,
      end = Infinity;
    const q = {
      select() {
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
      limit(n) {
        end = n - 1;
        return q;
      },
      range(a, b) {
        start = a;
        end = b;
        return q;
      },
      eq(k, v) {
        filters.push((r) => r[k] === v);
        return q;
      },
      in(k, values) {
        filters.push((r) => values.includes(r[k]));
        return q;
      },
      lt(k, v) {
        filters.push((r) => r[k] < v);
        return q;
      },
      gte(k, v) {
        filters.push((r) => r[k] >= v);
        return q;
      },
      gt(k, v) {
        filters.push((r) => r[k] > v);
        return q;
      },
      is(k, v) {
        filters.push((r) => r[k] === v);
        return q;
      },
      not() {
        return q;
      },
      update(v) {
        mode = "update";
        value = v;
        return q;
      },
      insert(v) {
        mode = "insert";
        value = v;
        return q;
      },
      upsert(v, o) {
        mode = "upsert";
        value = v;
        options = o;
        return q;
      },
      single() {
        one = true;
        return q;
      },
      maybeSingle() {
        one = true;
        return q;
      },
      then(resolve, reject) {
        try {
          const rows = tables[table] ?? (tables[table] = []);
          let selected = rows.filter((r) => filters.every((f) => f(r))).slice(start, end + 1);
          if (mode === "update") selected.forEach((r) => Object.assign(r, value));
          if (mode === "insert" || mode === "upsert") {
            selected = [];
            for (const input of Array.isArray(value) ? value : [value]) {
              const keys = (options?.onConflict ?? "id").split(",");
              const existing =
                mode === "upsert" ? rows.find((r) => keys.every((k) => r[k] === input[k])) : null;
              if (existing) {
                if (!options?.ignoreDuplicates) {
                  Object.assign(existing, input);
                  selected.push(existing);
                }
              } else {
                const r = {
                  id: randomUUID(),
                  ...(table === "shopping_queue"
                    ? { status: "pending", created_at: now, notification_id: randomUUID() }
                    : {}),
                  ...input,
                };
                rows.push(r);
                selected.push(r);
              }
            }
          }
          if (table === "shopping_events" && mode === "read") duringActivity(tables);
          resolve({
            data: structuredClone(one ? (selected[0] ?? null) : selected),
            error: null,
            count: rows.filter((r) => filters.every((f) => f(r))).length,
          });
        } catch (e) {
          reject(e);
        }
      },
    };
    return q;
  }
  const db = {
    from: query,
    auth: {
      admin: {
        getUserById: async () => ({
          data: {
            user: {
              id: user,
              email: "shopper@example.test",
              email_confirmed_at: confirmed ? now : null,
            },
          },
          error: null,
        }),
      },
    },
    rpc: (name) => {
      if (name === "shopping_saved_interests") {
        let start = 0,
          end = 499;
        const q = {
          order() {
            return q;
          },
          range(a, b) {
            start = a;
            end = b;
            return q;
          },
          select() {
            return q;
          },
          abortSignal() {
            return q;
          },
          retry(value) {
            assert.equal(value, false);
            return q;
          },
          then(resolve) {
            const rows = tables.saved_interests ?? [];
            resolve({
              data: structuredClone(rows.slice(start, end + 1)),
              count: rows.length,
              error: null,
            });
          },
        };
        return q;
      }
      if (name === "read_published_dealer_inventory")
        return { data: { vehicles: tables.published_feed ?? [{ id: "a" }] }, error: null };
      if (name === "pending_requested_shopping_inbox") {
        return {
          data: tables.shopping_queue
            .filter(
              (row) =>
                row.requested &&
                row.kind === "match" &&
                ["pending", "processing"].includes(row.status) &&
                !tables.notifications.some((notice) => notice.id === row.notification_id),
            )
            .map(({ id, user_id }) => ({ id, user_id })),
          error: null,
        };
      }
      if (name === "recover_requested_price_alerts") return { data: null, error: null };
      if (name === "queue_requested_listing_alerts") return { data: 0, error: null };
      assert.equal(name, "claim_shopping_delivery");
      const rows = tables.shopping_queue.filter(
        (r) =>
          r.status === "pending" && (!r.available_at || Date.parse(r.available_at) <= Date.now()),
      );
      if (!rows.length) return { data: [], error: null };
      const d = {
        id: randomUUID(),
        user_id: user,
        queue_ids: rows.map((r) => r.id),
        status: "processing",
        attempts: 1,
        tracking_token: randomUUID(),
        created_at: new Date().toISOString(),
      };
      rows.forEach((r) => Object.assign(r, { status: "processing", delivery_id: d.id }));
      tables.shopping_deliveries.push(d);
      return { data: [structuredClone(d)], error: null };
    },
  };
  const externalGateSource = readFileSync(
    new URL("../src/lib/shopping.server.ts", import.meta.url),
    "utf8",
  );
  const parsed = ts.createSourceFile(
    "shopping.server.ts",
    externalGateSource,
    ts.ScriptTarget.Latest,
    true,
  );
  const gate = parsed.statements.find(
    (n) => ts.isFunctionDeclaration(n) && n.name?.text === "shoppingExternalEligibility",
  );
  const gateExports = {};
  new Function(
    "exports",
    ts.transpileModule(gate.getText(parsed), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  )(gateExports);
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (name === "./shopping-contract") return contract;
    if (name === "./saved-search-listing-changes.ts") return listingChanges;
    if (name === "./requested-alert-delivery.ts") return settingsContract;
    if (name === "./requested-alert-delivery.server.ts") return settingsServer;
    if (name === "./shopping-marketing.ts") return marketing;
    if (name === "./shopping-delivery-eligibility.ts") return deliveryEligibility;
    if (name === "./shopping.server")
      return {
        shoppingExternalEligibility: gateExports.shoppingExternalEligibility,
        shoppingControls: async () => ({ notifications, catalog_ready_at: "2026-01-01" }),
        shoppingDb: async () => db,
        shoppingPermission: async () => ({ personalization: true }),
        shoppingActivity,
        shoppingHoldout: async () => false,
      };
    if (name === "@/config/brand")
      return { brand: { urls: { siteUrl: "https://onbluebird.com" } } };
    if (name === "./email-templates/send-email")
      return {
        sendTemplateEmail: async (_template, _recipient, options) => {
          await beforeHandoff(tables);
          if (!(await options.beforeSend())) return { sent: false, reason: "recipient_suppressed" };
          emails.push(options);
          return { sent: true, providerId: randomUUID() };
        },
      };
    throw Error("Unmocked " + name);
  }, exports);
  return { worker: exports, db, tables, emails, user, card };
}
test("the delivery worker preserves an explicitly requested saved-search email when broader personalization was declined", async () => {
  const h = harness({ alerts: false, requested: true });
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.emails.length, 1);
  assert.equal(h.tables.notifications.length, 1);
  assert.equal(h.tables.shopping_queue[0].status, "sent");
});

test("an unknown current price cannot be advertised as a price drop", async () => {
  const h = harness();
  h.tables.shopping_inventory[0].price_cents = 0;
  h.tables.shopping_inventory[0].card.priceCents = 0;
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.emails.length, 0);
});

test("unconfirmed recipients keep their eligible email pending for a later verified send", async () => {
  const h = harness({ requested: true, confirmed: false });
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.emails.length, 0);
  assert.equal(h.tables.shopping_queue[0].status, "pending");
  assert.ok(Date.parse(h.tables.shopping_queue[0].available_at) > Date.now());
});

test("website notifications can publish without claiming a frequency-limited email", async () => {
  const h = harness({ requested: true });
  await h.worker.publishPendingShoppingNotifications(h.db);
  assert.equal(h.tables.notifications.length, 1);
  assert.equal(h.emails.length, 0);
  assert.equal(h.tables.shopping_queue[0].status, "pending");
});

test("the requested inbox worker publishes a claimed search match once without sending email", async () => {
  const h = harness({ requested: true, alerts: false });
  const match = h.tables.shopping_queue[0];
  match.status = "processing";
  // Email can be held until a later window or switched off for this search.
  match.available_at = new Date(Date.now() + 86400000).toISOString();
  h.tables.saved_searches[0].email_alerts = false;
  h.tables.shopping_queue.push({
    ...match,
    id: randomUUID(),
    kind: "reminder",
    requested: false,
    notification_id: randomUUID(),
  });
  assert.deepEqual(await h.worker.processRequestedShoppingInbox(), { published: 1 });
  assert.deepEqual(await h.worker.processRequestedShoppingInbox(), { published: 0 });
  assert.deepEqual(
    h.tables.notifications.map((n) => n.id),
    [match.notification_id],
  );
  assert.equal(h.emails.length, 0);
  assert.equal(match.status, "processing");
});

test("the requested inbox worker respects the master pause and a paused search", async () => {
  const paused = harness({ requested: true, notifications: false });
  assert.deepEqual(await paused.worker.processRequestedShoppingInbox(), {
    paused: true,
    published: 0,
  });
  const h = harness({ requested: true });
  h.tables.saved_searches[0].paused = true;
  assert.deepEqual(await h.worker.processRequestedShoppingInbox(), { published: 0 });
  assert.deepEqual(h.tables.notifications, []);
});

test("a legacy web search can publish an inbox match without a shopping account", async () => {
  const h = harness({ requested: true });
  h.tables.shopping_accounts = [];
  assert.deepEqual(await h.worker.processRequestedShoppingInbox(), { published: 1 });
  assert.equal(h.tables.shopping_accounts.length, 0);
  assert.equal(h.emails.length, 0);
});

test("a disabled email type is rechecked at handoff without muting website notifications", async () => {
  const h = harness({
    beforeHandoff: (tables) => {
      tables.shopping_accounts[0].marketing_preferences = { searches: false };
    },
    requested: true,
  });
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.emails.length, 0);
  assert.equal(h.tables.notifications.length, 1);
});

test("withdrawing the daily-search exception while rendering suppresses that send", async () => {
  const h = harness({
    requested: true,
    beforeHandoff: (tables) => {
      tables.shopping_accounts[0].marketing_preferences = { dailySearches: false };
    },
  });
  h.tables.shopping_accounts[0].marketing_preferences = { dailySearches: true };
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.emails.length, 0);
});
test("unsubscribe while an email is being rendered prevents provider handoff and suppresses its queue", async () => {
  const h = harness({
    beforeHandoff: (tables) => {
      tables.shopping_accounts[0].shopping_alerts = false;
      tables.shopping_accounts[0].suppressed_at = new Date().toISOString();
      tables.shopping_queue.forEach((q) => (q.status = "suppressed"));
    },
  });
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.emails.length, 0);
  assert.equal(h.tables.shopping_deliveries[0].status, "suppressed");
});
test("a price or availability change during rendering prevents a stale email", async () => {
  const h = harness({
    beforeHandoff: (tables) => {
      tables.shopping_inventory[0].valid_until = "2020-01-01";
    },
  });
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.emails.length, 0);
});
test("the generator batches legacy requested candidates even without broader opt-in", async () => {
  const h = harness({ alerts: false, requested: true });
  h.tables.shopping_queue = [];
  await h.worker.generateShoppingAlerts(h.db);
  assert.equal(h.tables.shopping_queue.length, 1);
  assert.equal(h.tables.shopping_queue[0].requested, true);
});

test("saved searches across vehicles, homes and general items publish once through replay", async () => {
  const h = harness({ alerts: false, requested: true });
  const first = h.tables.shopping_inventory[0];
  const home = randomUUID(),
    item = randomUUID();
  const cases = [
    {
      card: first.card,
      search: { category: "cars-trucks", q: "F-150", city: "Boise", state: "ID" },
      negative: { title: "Ford Ranger" },
    },
    {
      card: {
        ...first.card,
        id: home,
        title: "Three bedroom rental",
        categorySlug: "other-real-estate",
        priceCents: 185000,
        home: { mode: "rent", bedrooms: 3 },
      },
      search: { category: "other-real-estate", homeTab: "rent", bedrooms: "3+", priceMax: 2000 },
      negative: { home: { mode: "buy", bedrooms: 3 } },
    },
    {
      card: {
        ...first.card,
        id: item,
        title: "Bench vise",
        categorySlug: "tools",
        priceCents: 4000,
        condition: "used_good",
        fulfillmentMode: "local_pickup",
      },
      search: { q: "bench vise", condition: "used_good", fulfillment: "local_pickup" },
      negative: { fulfillmentMode: "seller_ship" },
    },
  ];
  h.tables.shopping_queue = [];
  h.tables.saved_searches = cases.map(({ search }) => ({
    ...h.tables.saved_searches[0],
    search,
    id: randomUUID(),
  }));
  // Two searches can match the same listing without generating two inbox rows.
  h.tables.saved_searches.push({ ...h.tables.saved_searches[0], id: randomUUID() });
  h.tables.shopping_inventory = cases.flatMap(({ card, negative }) =>
    [card, { ...card, ...negative, id: randomUUID() }].map((c) => ({
      ...first,
      listing_id: c.id,
      card: c,
      price_cents: c.priceCents,
    })),
  );
  h.tables.asks = [home, item].map((id) => ({
    id,
    status: "active",
    is_demo: false,
    approved_at: first.first_seen_at,
    expires_at: first.valid_until,
    "products.status": "published",
  }));
  await h.worker.generateShoppingAlerts(h.db);
  await h.worker.generateShoppingAlerts(h.db);
  assert.deepEqual(
    h.tables.shopping_queue.map((row) => row.listing_id).sort(),
    cases.map(({ card }) => card.id).sort(),
  );
  for (const row of h.tables.shopping_queue)
    assert.equal(row.payload.observed_ms, Date.parse(first.first_seen_at));
  assert.equal(
    h.tables.shopping_queue.find((row) => row.listing_id === first.listing_id).payload.search_ids
      .length,
    2,
  );
  await h.worker.publishPendingShoppingNotifications(h.db);
  await h.worker.publishPendingShoppingNotifications(h.db);
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.tables.notifications.length, 3);
  assert.equal(h.emails.length, 1);
  assert.equal(h.tables.shopping_queue.filter((row) => row.status === "sent").length, 3);
});

test("revoked feed publication during rendering prevents provider handoff", async () => {
  const h = harness({
    beforeHandoff: (tables) => {
      tables.published_feed = [];
    },
  });
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.emails.length, 0);
});

test("a crash on the last permitted attempt is recovered without leaving an orphaned processing queue", async () => {
  const h = harness();
  const id = randomUUID();
  h.tables.shopping_queue[0].status = "processing";
  h.tables.shopping_queue[0].delivery_id = id;
  h.tables.shopping_queue[0].created_at = "2020-01-01";
  h.tables.shopping_deliveries.push({
    id,
    user_id: h.user,
    status: "processing",
    attempts: 6,
    lease_until: "2020-01-01",
  });
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.tables.shopping_queue[0].status, "failed");
  assert.equal(h.tables.shopping_deliveries[0].status, "failed");
  assert.equal(h.emails.length, 0);
});

test("browser tracking module does not call random APIs during edge-worker startup", () => {
  const text = readFileSync(new URL("../src/lib/shopping-client.ts", import.meta.url), "utf8");
  const parsed = ts.createSourceFile("shopping-client.ts", text, ts.ScriptTarget.Latest, true);
  const body = parsed.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getText(parsed))
    .join("\n");
  const compiled = ts.transpileModule(body, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  assert.doesNotThrow(() =>
    new Function("exports", "crypto", compiled)(
      {},
      {
        randomUUID() {
          throw Error("Random APIs are forbidden during worker module evaluation");
        },
      },
    ),
  );
});

test("pending account deletion suppresses requested saved-search email as well as personalized email", async () => {
  for (const requested of [false, true]) {
    const f = harness({ requested });
    f.tables.mobile_account_deletions.push({ user_id: f.user, status: "requested" });
    await f.worker.deliverShoppingAlerts(f.db);
    assert.equal(f.emails.length, 0);
  }
});

test("removed favorites cannot qualify queued reminders or price alerts through an obsolete analytics copy", async () => {
  for (const kind of ["price_drop", "reminder"]) {
    const h = harness(),
      at = new Date(Date.now() - 3 * 86400000).toISOString();
    h.tables.shopping_events = [
      {
        id: randomUUID(),
        subject: "u:" + h.user,
        session_id: randomUUID(),
        kind: "save",
        listing_id: h.card.id,
        occurred_at: at,
        search: {},
        context: {},
      },
    ];
    h.tables.shopping_favorites = [{ subject: "u:" + h.user, listing_id: h.card.id, saved_at: at }];
    h.tables.shopping_queue[0].kind = kind;
    if (kind === "reminder")
      h.tables.shopping_queue[0].payload = { interest_at: Date.parse(at), step: 3 };
    await h.worker.deliverShoppingAlerts(h.db);
    assert.equal(h.emails.length, 0);
    assert.equal(h.tables.shopping_queue[0].status, "suppressed");
  }
});
test("actual bookmark removal during email rendering is rechecked before reminder or price provider handoff", async () => {
  for (const kind of ["price_drop", "reminder"]) {
    let reached = false;
    const h = harness({
        beforeHandoff: (tables) => {
          reached = true;
          tables.saved_interests = [];
        },
      }),
      at = new Date(Date.now() - 3 * 86400000).toISOString();
    h.tables.shopping_events = [
      {
        id: randomUUID(),
        subject: "u:" + h.user,
        session_id: randomUUID(),
        kind: "save",
        listing_id: h.card.id,
        occurred_at: at,
        search: {},
        context: {},
      },
    ];
    h.tables.saved_interests = [{ listing_id: h.card.id, saved_at: at }];
    h.tables.shopping_queue[0].kind = kind;
    if (kind === "reminder")
      h.tables.shopping_queue[0].payload = { interest_at: Date.parse(at), step: 3 };
    await h.worker.deliverShoppingAlerts(h.db);
    assert.equal(reached, true);
    assert.equal(h.emails.length, 0);
    assert.equal(h.tables.shopping_queue[0].status, "suppressed");
  }
});
test("genuine browsing interest still qualifies a confirmed price change without a favorite", async () => {
  const h = harness();
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.emails.length, 1);
  assert.equal(h.tables.shopping_queue[0].status, "sent");
});

test("alert generation needs positive current interest for a price change, while a genuine view remains sufficient", async () => {
  for (const kind of ["unsave", "view"]) {
    const h = harness();
    h.tables.shopping_queue = [];
    h.tables.shopping_inventory[0].price_changed_at = new Date().toISOString();
    h.tables.shopping_events[0].kind = kind;
    await h.worker.generateShoppingAlerts(h.db);
    assert.equal(
      h.tables.shopping_queue.filter((q) => q.kind === "price_drop").length,
      kind === "view" ? 1 : 0,
    );
  }
});

test("withdrawal during the final history read cannot leave alternatives using stale permission flags", async () => {
  let rendered = false,
    withdrawn = false;
  const h = harness({
    beforeHandoff: () => {
      rendered = true;
    },
    duringActivity: (tables) => {
      if (rendered && !withdrawn) {
        withdrawn = true;
        tables.shopping_privacy[0].personalization = false;
      }
    },
  });
  h.tables.shopping_queue[0].kind = "alternative";
  h.tables.shopping_queue[0].payload = {};
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(rendered, true);
  assert.equal(withdrawn, true);
  assert.equal(h.emails.length, 0);
  assert.equal(h.tables.shopping_queue[0].status, "suppressed");
});

test("web views must stay half visible in the foreground for a full impression", () => {
  const text = readFileSync(new URL("../src/lib/shopping-client.ts", import.meta.url), "utf8");
  const parsed = ts.createSourceFile("shopping-client.ts", text, ts.ScriptTarget.Latest, true);
  const declaration = parsed.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === "observeShoppingCard",
  );
  const exports = {};
  const timers = new Map();
  const tracked = [];
  const visibilityListeners = new Set();
  const document = {
    visibilityState: "visible",
    addEventListener: (_name, listener) => visibilityListeners.add(listener),
    removeEventListener: (_name, listener) => visibilityListeners.delete(listener),
  };
  let change;
  let timerId = 0;
  const window = { IntersectionObserver: true };
  class Observer {
    constructor(callback) {
      change = callback;
    }
    observe() {}
    disconnect() {}
  }
  new Function(
    "exports",
    "document",
    "window",
    "IntersectionObserver",
    "setTimeout",
    "clearTimeout",
    "shoppingTrack",
    ts.transpileModule(declaration.getText(parsed), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  )(
    exports,
    document,
    window,
    Observer,
    (callback) => {
      timers.set(++timerId, callback);
      return timerId;
    },
    (id) => timers.delete(id),
    (...args) => tracked.push(args),
  );
  const stop = exports.observeShoppingCard({}, "listing-id", { rank_retrieval: 2 });
  const intersect = (ratio) => change([{ isIntersecting: true, intersectionRatio: ratio }]);
  const visibility = (state) => {
    document.visibilityState = state;
    for (const listener of visibilityListeners) listener();
  };
  intersect(0.6);
  assert.equal(timers.size, 1);
  intersect(0.4);
  assert.equal(timers.size, 0);
  intersect(0.7);
  visibility("hidden");
  assert.equal(timers.size, 0);
  visibility("visible");
  assert.equal(timers.size, 1);
  timers.values().next().value();
  assert.deepEqual(tracked, [["impression", "listing-id", { rank_retrieval: 2, visible: true }]]);
  stop();
  assert.equal(visibilityListeners.size, 0);
});

test("the scheduled inbox publishes a changed listing once with both saved-search reasons", async () => {
  const h = harness();
  const budget = { category: "cars-trucks", priceMax: 31000 };
  h.tables.shopping_queue = [];
  h.tables.saved_searches = ["Trucks under $31,000", "Boise trucks"].map((name) => ({
    ...h.tables.saved_searches[0],
    id: randomUUID(),
    name,
    search: budget,
  }));
  h.tables.shopping_inventory[0].saved_search_tracked = true;
  h.tables.shopping_saved_search_changes = [
    {
      id: randomUUID(),
      listing_id: h.card.id,
      observed_at: new Date().toISOString(),
      previous_card: { ...h.card, priceCents: 3_300_000 },
      current_card: h.card,
      new_listing: false,
      processed_at: null,
    },
  ];
  const first = await h.worker.processRequestedShoppingInbox(true);
  const second = await h.worker.processRequestedShoppingInbox(true);
  assert.equal(first.changed, 1);
  assert.equal(first.published, 1);
  assert.equal(second.changed, 0);
  assert.equal(second.published, 0);
  assert.equal(h.tables.notifications[0].title, "A listing now matches your search");
  assert.equal(h.tables.notifications[0].destination_url, "/listings/dealerfeed-a");
  assert.match(h.tables.notifications[0].body, /Trucks under \$31,000, Boise trucks/);
});

test("quiet hours defer requested email without delaying the inbox or claiming again immediately", async () => {
  const h = harness({ requested: true });
  const now = new Date();
  const clock = now.getUTCHours() * 60 + now.getUTCMinutes();
  h.tables.requested_alert_delivery_preferences = [
    {
      user_id: h.user,
      phone: true,
      email: true,
      frequency: "as_requested",
      time_zone: "UTC",
      quiet_start: (clock + 1439) % 1440,
      quiet_end: (clock + 15) % 1440,
      revision: randomUUID(),
    },
  ];
  await h.worker.deliverShoppingAlerts(h.db);
  assert.equal(h.tables.notifications.length, 1);
  assert.equal(h.emails.length, 0);
  assert.equal(h.tables.shopping_deliveries.length, 1);
  assert.equal(h.tables.shopping_queue[0].status, "pending");
  assert.ok(Date.parse(h.tables.shopping_queue[0].available_at) > Date.now());
});
