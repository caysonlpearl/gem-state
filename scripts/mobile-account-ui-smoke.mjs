import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
const { chromium } = await import(
  new URL("../apps/mobile/node_modules/playwright/index.mjs", import.meta.url)
);
const output = resolve(process.env.BLUEBIRD_MOBILE_EVIDENCE || "/tmp/bluebird-mobile-account-ui");
await mkdir(output, { recursive: true });
const port = 5193,
  origin = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
  {
    cwd: resolve("apps/mobile"),
    env: { ...process.env, VITE_MOBILE_API_ORIGIN: "https://fixture.bluebird.invalid" },
    stdio: "ignore",
  },
);
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222";
function session(actor) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token:
      [
        { alg: "HS256", typ: "JWT" },
        { sub: actor, aud: "authenticated", role: "authenticated", exp },
      ]
        .map((v) => Buffer.from(JSON.stringify(v)).toString("base64url"))
        .join(".") + ".fixture",
    refresh_token: "fixture-refresh",
    token_type: "bearer",
    expires_at: exp,
    expires_in: 3600,
    user: {
      id: actor,
      aud: "authenticated",
      email: `${actor === a ? "first" : "second"}@example.invalid`,
      app_metadata: { provider: "email" },
      user_metadata: { display_name: "Fixture shopper" },
    },
  };
}
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
let browser;
const errors = [],
  results = [];
try {
  const deadline = Date.now() + 30000;
  for (;;) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    if (Date.now() > deadline) throw Error("Preview did not start");
    await pause(150);
  }
  browser = await chromium.launch(
    process.env.BLUEBIRD_BROWSER_CHANNEL ? { channel: process.env.BLUEBIRD_BROWSER_CHANNEL } : {},
  );
  for (const viewport of [
    { width: 320, height: 740 },
    { width: 390, height: 844 },
    { width: 1280, height: 900 },
  ]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.addInitScript(
      ({ sessions, first }) => {
        if (sessionStorage.getItem("fixture.loggedout") !== "true")
          localStorage.setItem(
            "bluebird-mobile-auth",
            JSON.stringify(sessions[sessionStorage.getItem("fixture.actor") || first]),
          );
      },
      { sessions: { [a]: session(a), [b]: session(b) }, first: a },
    );
    if (process.env.BLUEBIRD_RUNTIME_COMPAT_MODE === "true")
      await page.addInitScript(() => {
        Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true });
        Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true });
      });
    const headers = {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    };
    const profile = (actor) => ({
      userId: actor,
      email: session(actor).user.email,
      emailVerified: true,
      phoneVerified: false,
      googleConnected: true,
      lastSignInAt: "2026-11-12T10:00:00Z",
      displayName: actor === a ? "First fixture" : "Second fixture",
      avatarUrl: null,
      homeResortCode: "ID",
      primaryIntent: "buying",
      onboardedAt: "2026-11-01T00:00:00Z",
      createdAt: "2026-09-01T00:00:00Z",
      roles: ["user"],
      completion: 1,
    });
    const members = new Map([
        [a, profile(a)],
        [b, profile(b)],
      ]),
      contacts = new Map(),
      preferences = new Map(),
      consents = new Map(),
      deletions = new Set(),
      requestedAlerts = new Map();
    const defaultContact = {
      allowEmail: true,
      allowPhone: false,
      allowText: false,
      showContactButtons: true,
      allowInternalMessages: true,
    };
    const defaultPrefs = {
      messageAlerts: true,
      listingActivity: true,
      savedSearchMatches: true,
      reviewRequests: true,
      listingUpgradeReceipts: true,
      productUpdates: false,
      marketingEmail: false,
    };
    for (const actor of [a, b]) {
      contacts.set(actor, { ...defaultContact });
      preferences.set(actor, { ...defaultPrefs });
      consents.set(actor, { terms_version: "2026-11-12", shopping_alerts: false });
    }
    let accountControls = false,
      overviewReady = false,
      savedReady = false,
      reviewsReady = false,
      reviewsOutage = false,
      reviewsEmpty = false,
      reviewSlug = "fixture-shop",
      reviewsWrongOwner = false,
      deferReview = false,
      reviewStarted = false,
      releaseReview,
      savedOutage = false,
      savedRemovalFailure = true,
      deferRemoval = false,
      removalStarted = false,
      releaseRemoval,
      overviewOutage = false,
      activityOutage = false,
      preferenceReads = 0,
      contactOutage = true,
      profileFailure = true,
      contactFailure = true,
      alertFailure = true;
    const watched = (n, name, active = true, category = "Furniture") => ({
      variantId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      listingId: active ? `10000000-0000-4000-8000-${String(n).padStart(12, "0")}` : null,
      productSlug: "fixture-" + n,
      productName: name,
      categoryName: category,
      variantLabel: "One variation",
      createdAt: "2026-11-12T10:00:00Z",
      lowestAskCents: active ? n * 1000 : null,
      highestBidCents: null,
      activeAskCount: active ? 1 : 0,
      activeBidCount: 0,
      sightingCount: 0,
    });
    const savedItems = new Map([
      [
        a,
        [
          watched(1, "Saved desk"),
          watched(2, "Sold chair", false),
          watched(3, "Blue coupe", true, "Vehicles"),
        ],
      ],
      [b, [watched(4, "Second private save")]],
    ]);
    const savedDeletes = [];
    const removedPartners = new Set();
    const partnerCard = (id, title, category) => ({
      id,
      productId: "",
      title,
      categorySlug: category,
      categoryName: category,
      priceCents: 30000,
      currency: "USD",
      city: "Boise",
      state: "ID",
      imageUrl: null,
      createdAt: "2026-11-12T10:00:00Z",
      canSave: true,
    });
    const uploads = [],
      writes = [],
      authCalls = [],
      revocations = [],
      activity = [];
    await page.route("https://fixture.supabase.co/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const path = decodeURIComponent(url.pathname);
      if (path.startsWith("/storage/v1/object/public/profile-avatars/"))
        return route.fulfill({ status: 200, contentType: "image/png", body: png });
      if (path.startsWith("/storage/v1/object/profile-avatars/")) {
        uploads.push(path.split("profile-avatars/")[1]);
        return route.fulfill({
          status: 200,
          headers,
          body: JSON.stringify({ Key: path, Id: "fixture-upload" }),
        });
      }
      if (path === "/auth/v1/recover") {
        authCalls.push({
          path,
          body: req.postDataJSON(),
          redirect: url.searchParams.get("redirect_to"),
        });
        return route.fulfill({ status: 200, headers, body: "{}" });
      }
      if (path === "/auth/v1/logout") {
        authCalls.push({ path, scope: url.searchParams.get("scope") });
        await page.evaluate(() => sessionStorage.setItem("fixture.loggedout", "true"));
        return route.fulfill({ status: 200, headers, body: "{}" });
      }
      if (path === "/auth/v1/user") {
        const actor = JSON.parse(
          Buffer.from(
            req.headers().authorization.split(" ")[1].split(".")[1],
            "base64url",
          ).toString(),
        ).sub;
        return route.fulfill({ status: 200, headers, body: JSON.stringify(session(actor).user) });
      }
      throw Error("Unexpected Supabase fixture " + path);
    });
    await page.route("https://fixture.bluebird.invalid/api/mobile/v1/**", async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const path = new URL(req.url()).pathname.split("/v1/")[1],
        method = req.method(),
        body = req.postData() ? req.postDataJSON() : null;
      const authorization = req.headers().authorization,
        actor = authorization
          ? JSON.parse(
              Buffer.from(authorization.split(" ")[1].split(".")[1], "base64url").toString(),
            ).sub
          : null;
      const fail = (status, message) =>
        route.fulfill({
          status,
          headers,
          body: JSON.stringify({ error: { code: "unavailable", message } }),
        });
      let data;
      if (path === "bootstrap")
        data = {
          policyVersion: "2026-11-12",
          supabaseUrl: "https://fixture.supabase.co",
          supabaseKey: "sb_publishable_fixture",
          categories: [],
          features: {
            accountControls,
            accountOverview: overviewReady,
            accountSaved: savedReady,
            accountReviews: reviewsReady,
            storefronts: reviewsReady,
            notificationCenter: overviewReady,
            listingAlerts: true,
            push: false,
            advertising: false,
            paidUpgrades: false,
            conversationAttachments: false,
            durablePosting: false,
          },
        };
      else if (path === "account")
        data = { account: members.get(actor), consent: consents.get(actor) };
      else if (path === "account/overview") {
        if (overviewOutage) return fail(503, "Fixture overview unavailable.");
        data = {
          ownerId: actor,
          watchlistCount: actor === a ? 3 : 8,
          activeListings: 2,
          pendingListings: 1,
          completedSalesCount: 4,
        };
      } else if (path === "account/reviews" && method === "GET") {
        if (reviewsOutage) return fail(503, "Fixture reviews unavailable.");
        data = {
          ownerId: reviewsWrongOwner ? b : actor,
          sellerSlug: reviewSlug,
          ratingAverage: reviewsEmpty ? null : 4.5,
          reviews: reviewsEmpty
            ? []
            : [
                {
                  id: "fixture-review-one",
                  rating: 5,
                  comment:
                    actor === a
                      ? "First account private review."
                      : "Second account private review.",
                  createdAt: "2026-11-12T10:00:00Z",
                },
                {
                  id: "fixture-review-two",
                  rating: 4,
                  comment: null,
                  createdAt: "2026-11-11T10:00:00Z",
                },
              ],
        };
        if (deferReview) {
          deferReview = false;
          reviewStarted = true;
          await new Promise((resolve) => (releaseReview = resolve));
        }
      } else if (path === "account/saved" && method === "GET") {
        if (savedOutage) return fail(503, "Fixture saved listings unavailable.");
        data = {
          ownerId: actor,
          watched: savedItems.get(actor) || [],
          jobs: [partnerCard("adzuna-12", "Saved job", "jobs")],
          homes: [partnerCard("mashvisor-12", "Saved home", "other-real-estate")],
          vehicles: [partnerCard("marketcheck-dealer-fixture", "Saved partner car", "cars-trucks")],
        };
        for (const key of ["jobs", "homes", "vehicles"])
          data[key] = data[key].filter((c) => !removedPartners.has(actor + ":" + c.id));
      } else if (path === "account/saved/partner" && method === "DELETE") {
        removedPartners.add(actor + ":" + body.listingId);
        data = { removed: true };
      } else if (path === "account/saved" && method === "DELETE") {
        savedDeletes.push({ actor, ids: body.variantIds });
        savedItems.set(
          actor,
          (savedItems.get(actor) || []).filter((item) => !body.variantIds.includes(item.variantId)),
        );
        if (deferRemoval) {
          deferRemoval = false;
          removalStarted = true;
          await new Promise((resolve) => (releaseRemoval = resolve));
        }
        if (savedRemovalFailure) {
          savedRemovalFailure = false;
          return fail(503, "Fixture saved removal unconfirmed.");
        }
        data = { removed: true };
      } else if (path === "account/listing-alerts") {
        if (method === "PUT") {
          const actorAlerts = requestedAlerts.get(actor) ?? new Map();
          const key = `${body.listingId}:${body.kind}`;
          const prior = actorAlerts.get(key);
          if ((prior?.revision ?? null) !== body.previous) return fail(409, "Alert changed.");
          actorAlerts.set(key, { ...body, title: "Fixture road bike", delivered: false });
          requestedAlerts.set(actor, actorAlerts);
          data = { ok: true };
        } else {
          const listing = new URL(req.url()).searchParams.get("listing");
          data = {
            items: [...(requestedAlerts.get(actor)?.values() ?? [])],
            listing: listing
              ? { id: listing, title: "Fixture road bike", priceCents: 55000 }
              : null,
          };
        }
      } else if (path === "saved-searches")
        data = {
          items: [
            {
              id: "fixture-search",
              name: "Fixture vehicle search",
              search: {},
              paused: false,
              emailAlerts: true,
            },
          ],
        };
      else if (path === "notifications") {
        if (activityOutage) return fail(503, "Fixture activity unavailable.");
        data = {
          ownerId: actor,
          unread: 2,
          unreadMessages: 1,
          items: [
            {
              id: "fixture-notice",
              title: actor === a ? "First account activity" : "Second account activity",
              body: "Fixture update",
              readAt: null,
              createdAt: "2026-11-12T12:00:00Z",
            },
          ],
        };
      } else if (path === "account/contact-preferences" && method === "GET") {
        preferenceReads++;
        if (contactOutage) return fail(503, "Fixture contact settings unavailable.");
        data = contacts.get(actor);
      } else if (path === "account/notification-preferences" && method === "GET")
        data = preferences.get(actor);
      else if (path === "seller")
        data = {
          exists: true,
          termsAccepted: true,
          displayName: "Fixture shop",
          slug: "fixture-shop",
          bio: "A fixture seller profile.",
          avatarUrl: "",
          defaultHandlingDays: 3,
        };
      else if (path === "shopping")
        data = {
          personalization: Boolean(actor),
          trackingAvailable: true,
          recommendationsAvailable: true,
        };
      else if (path === "recommendations")
        data = { recent: [], continuing: [], recommended: [], model: "fixture" };
      else if (path === "home") data = { motors: [], recent: [] };
      else if (path === "search" && method === "GET") {
        const params = Object.fromEntries(new URL(req.url()).searchParams);
        assert(["jobs", "pets"].includes(params.category));
        assert.deepEqual(params, {
          category: params.category,
          state: "ID",
          page: "1",
        });
        data = { items: [], total: 0, page: 1, nextPage: null, incomplete: false };
      } else if (path === "saved") data = { items: [] };
      else if (path === "conversations") data = [];
      else if (path === "activity") {
        activity.push(body);
        data = {};
      } else if (path === "account/deletion" && method === "GET")
        data = deletions.has(actor) ? { status: "requested" } : null;
      else if (path === "account/deletion" && method === "POST") {
        assert.equal(body.confirm, "DELETE");
        deletions.add(actor);
        writes.push({ path, actor, body });
        data = { status: "requested" };
      } else if (path === "account/profile" && method === "PUT") {
        if (profileFailure) {
          profileFailure = false;
          return fail(400, "Fixture profile save failed.");
        }
        members.set(actor, {
          ...members.get(actor),
          displayName: body.displayName,
          homeResortCode: body.homeResortCode,
          primaryIntent: body.primaryIntent,
        });
        writes.push({ path, actor, body });
        data = { ok: true };
      } else if (path === "account/avatar" && method === "PUT") {
        members.set(actor, {
          ...members.get(actor),
          avatarUrl: body.path
            ? "https://fixture.supabase.co/storage/v1/object/public/profile-avatars/" + body.path
            : null,
        });
        writes.push({ path, actor, body });
        data = { ok: true, avatarUrl: members.get(actor).avatarUrl };
      } else if (path === "account/contact-preferences" && method === "PUT") {
        if (contactFailure) {
          contactFailure = false;
          return fail(503, "Fixture contact save failed.");
        }
        contacts.set(actor, body);
        writes.push({ path, actor, body });
        data = { ok: true };
      } else if (path === "account/notification-preferences" && method === "PUT") {
        preferences.set(actor, body);
        writes.push({ path, actor, body });
        data = { ok: true };
      } else if (path === "consent" && method === "PUT") {
        if (alertFailure) {
          alertFailure = false;
          return fail(503, "Fixture shopping preference failed.");
        }
        consents.set(actor, { terms_version: body.version, shopping_alerts: body.shoppingAlerts });
        writes.push({ path, actor, body });
        data = consents.get(actor);
      } else if (path === "devices/all" && method === "DELETE") {
        revocations.push(actor);
        data = { removed: true };
      } else throw Error("Unexpected API fixture " + method + " " + path);
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ data }) });
    });
    await page.goto(origin + "/#/account");
    await page
      .getByRole("alert")
      .filter({ hasText: "Account controls are temporarily unavailable." })
      .waitFor();
    assert.equal(preferenceReads, 0);
    accountControls = true;
    await page.reload();
    await page
      .getByRole("alert")
      .filter({ hasText: "Fixture contact settings unavailable." })
      .waitFor();
    assert.equal(await page.getByRole("button", { name: "Save profile", exact: true }).count(), 0);
    assert.equal(writes.length, 0);
    contactOutage = false;
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await page
      .getByRole("heading", { name: "Build trust before the first message", exact: true })
      .waitFor();
    assert.equal(
      await page.getByLabel("Display name", { exact: true }).inputValue(),
      "First fixture",
    );
    await page.getByLabel("Display name", { exact: true }).fill("Updated fixture");
    await page.getByRole("checkbox", { name: /^Allow phone calls/ }).check();
    await page
      .locator("#profile-photo-upload")
      .setInputFiles({ name: "avatar.png", mimeType: "image/png", buffer: png });
    await page.getByRole("status").filter({ hasText: "Profile picture updated." }).waitFor();
    assert.equal(uploads.length, 1);
    assert(uploads[0].startsWith(a + "/avatar-"));
    assert.equal(
      await page.getByLabel("Display name", { exact: true }).inputValue(),
      "Updated fixture",
    );
    assert.equal(
      await page.getByRole("checkbox", { name: /^Allow phone calls/ }).isChecked(),
      true,
    );
    await page.getByRole("button", { name: "Save profile", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Fixture profile save failed." }).waitFor();
    assert.equal(
      await page.getByLabel("Display name", { exact: true }).inputValue(),
      "Updated fixture",
    );
    await page.getByRole("button", { name: "Save profile", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Profile saved." }).waitFor();
    const savedProfile = writes.find((w) => w.path === "account/profile");
    assert.deepEqual(savedProfile.body, {
      displayName: "Updated fixture",
      homeResortCode: "ID",
      primaryIntent: "buying",
    });
    assert.equal(savedProfile.actor, a);
    await page.getByRole("button", { name: "Save contact settings", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Fixture contact save failed." }).waitFor();
    assert.equal(
      await page.getByRole("checkbox", { name: /^Allow phone calls/ }).isChecked(),
      true,
    );
    await page.getByRole("button", { name: "Save contact settings", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Contact preferences saved." }).waitFor();
    assert.equal(contacts.get(a).allowPhone, true);
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Profile picture removed." }).waitFor();
    assert.equal(members.get(a).avatarUrl, null);
    assert.equal(
      await page.getByRole("link", { name: "View public profile", exact: true }).count(),
      0,
      "Unfiltered website storefront is not an app destination",
    );
    await page.getByRole("link", { name: "Edit seller profile", exact: true }).click();
    await page.getByRole("heading", { name: "Set up your shop", exact: true }).waitFor();
    assert.equal(new URL(page.url()).hash, "#/post/profile");
    await page.goto(origin + "/#/account/profile");
    await page
      .getByRole("heading", { name: "Build trust before the first message", exact: true })
      .waitFor();
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: resolve(output, `shared-profile-${viewport.width}.png`),
      fullPage: true,
    });
    async function selectSettings() {
      const select = page.getByRole("combobox", { name: "Account section", exact: true });
      if (await select.isVisible()) await select.selectOption("settings");
      else
        await page
          .getByRole("navigation", { name: "Account sections", exact: true })
          .getByRole("button", { name: "Account & security", exact: true })
          .click();
      await page.getByRole("heading", { name: "Account details", exact: true }).waitFor();
      assert.equal(await page.getByText("Control your account", { exact: true }).count(), 0);
      assert.equal(await page.getByText("Member center", { exact: true }).count(), 0);
    }
    await selectSettings();
    assert.equal(
      await page.getByRole("checkbox", { name: /^Allow phone calls/ }).isChecked(),
      true,
    );
    assert.equal(
      await page.getByRole("checkbox", { name: "Listing upgrade receipts", exact: true }).count(),
      0,
    );
    const emailCard = page
      .getByRole("heading", { name: "Email notifications", exact: true })
      .locator("..");
    await emailCard
      .getByRole("checkbox", { name: "Bluebird product updates", exact: true })
      .check();
    await emailCard.getByRole("button", { name: "Save changes", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Email preferences saved." }).waitFor();
    assert.equal(preferences.get(a).productUpdates, true);
    assert.equal(preferences.get(a).listingUpgradeReceipts, true);
    assert.equal(consents.get(a).shopping_alerts, false);
    const alerts = page.getByRole("checkbox", {
      name: "Send me personalized emails, notifications and recommendations.",
      exact: true,
    });
    await alerts.click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Fixture shopping preference failed." })
      .waitFor();
    assert.equal(await alerts.isChecked(), false);
    await alerts.click();
    await page.getByRole("status").filter({ hasText: "Shopping preference saved." }).waitFor();
    assert.equal(await alerts.isChecked(), true);
    await alerts.click();
    await page.getByRole("status").filter({ hasText: "Shopping preference saved." }).waitFor();
    assert.equal(await alerts.isChecked(), false);
    await page.getByRole("button", { name: "Reset password", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Password reset email sent." }).waitFor();
    assert.equal(authCalls[0].body.email, "first@example.invalid");
    assert.equal(authCalls[0].redirect, origin + "/#/auth/callback");
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: resolve(output, `settings-top-${viewport.width}.png`),
      animations: "disabled",
    });
    await page.screenshot({
      path: resolve(output, `shared-settings-${viewport.width}.png`),
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    overviewReady = true;
    overviewOutage = true;
    await page.goto(origin + "/#/account");
    await page.reload();
    await page.getByRole("alert").filter({ hasText: "Fixture overview unavailable." }).waitFor();
    assert.equal(
      await page.getByRole("heading", { name: "Seller snapshot", exact: true }).count(),
      0,
    );
    overviewOutage = false;
    await page.getByRole("button", { name: "Retry overview", exact: true }).click();
    await page
      .getByRole("heading", { name: "Welcome back, Updated fixture", exact: true })
      .waitFor();
    await page.getByText("First account activity", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Billing", exact: true }).count(), 0);
    assert.equal(
      await page.getByRole("button", { name: "Manage billing", exact: true }).count(),
      0,
    );
    assert.equal(
      await page.getByRole("link", { name: /Post a listing/ }).getAttribute("href"),
      "#/post",
    );
    assert.equal(
      await page
        .getByRole("link", { name: "Browse classifieds", exact: true })
        .getAttribute("href"),
      "#/search",
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await page.screenshot({
      path: resolve(output, `shared-overview-${viewport.width}.png`),
      fullPage: true,
    });
    await page.getByRole("button", { name: "View saved listings", exact: true }).click();
    await page.waitForURL((url) => url.hash === "#/saved");
    assert.equal(new URL(page.url()).hash, "#/saved");
    await page.getByRole("heading", { name: "Saved for later", exact: true }).waitFor();
    savedReady = true;
    savedOutage = true;
    await page.reload();
    await page
      .getByRole("alert")
      .filter({ hasText: "Fixture saved listings unavailable." })
      .waitFor();
    assert.equal(await page.getByText("Nothing saved yet", { exact: true }).count(), 0);
    savedOutage = false;
    await page.getByRole("button", { name: "Retry saved listings", exact: true }).click();
    await page.getByRole("heading", { name: "3 saved listings", exact: true }).waitFor();
    await page
      .getByRole("heading", { name: "1 saved home from partner listings", exact: true })
      .waitFor();
    assert.equal(
      await page.getByRole("link", { name: "Find listing", exact: true }).getAttribute("href"),
      "#/search?q=Sold+chair",
    );
    await page.getByLabel("Saved listing section", { exact: true }).selectOption("Furniture");
    await page.getByRole("heading", { name: "2 saved listings", exact: true }).waitFor();
    await page.getByLabel("Saved listing status", { exact: true }).selectOption("unavailable");
    await page.getByRole("heading", { name: "1 saved listing", exact: true }).waitFor();
    await page.getByLabel("Saved listing status", { exact: true }).selectOption("all");
    await page.getByLabel("Saved listing section", { exact: true }).selectOption("all");
    await page.getByRole("checkbox", { name: "Select Sold chair", exact: true }).check();
    await page.getByRole("textbox", { name: "Search saved listings", exact: true }).fill("desk");
    await page.getByRole("heading", { name: "1 saved listing", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: /Remove .* visible selected/ }).count(), 0);
    await page.getByRole("textbox", { name: "Search saved listings", exact: true }).fill("");
    await page.getByLabel("Sort saved listings", { exact: true }).selectOption("price-high");
    await page.getByRole("button", { name: "List", exact: true }).click();
    assert.equal(
      await page.getByRole("button", { name: "List", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
    await page.screenshot({
      path: resolve(output, `shared-saved-${viewport.width}.png`),
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await page
      .getByRole("button", { name: "Remove Sold chair from saved listings", exact: true })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Fixture saved removal unconfirmed." })
      .waitFor();
    await page.getByRole("heading", { name: "2 saved listings", exact: true }).waitFor();
    await page.getByRole("checkbox", { name: "Select all visible", exact: true }).check();
    await page.getByRole("button", { name: "Remove 2 visible selected", exact: true }).click();
    await page.getByText("Nothing saved yet", { exact: true }).waitFor();
    assert.equal(savedDeletes[0].actor, a);
    assert.equal(savedDeletes[0].ids.length, 1);
    assert.equal(savedDeletes[1].ids.length, 2);
    await page
      .getByRole("button", { name: "Remove Saved partner car from saved listings", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "1 saved vehicle from partner listings", exact: true })
      .waitFor({ state: "detached" });
    assert(removedPartners.has(a + ":marketcheck-dealer-fixture"));
    await page
      .getByRole("heading", { name: "1 saved home from partner listings", exact: true })
      .waitFor();
    savedItems.set(a, [watched(5, "First delayed save")]);
    await page.evaluate(() => window.dispatchEvent(new Event("bluebird-saved-changed")));
    await page.getByText("First delayed save", { exact: true }).waitFor();
    deferRemoval = true;
    await page
      .getByRole("button", { name: "Remove First delayed save from saved listings", exact: true })
      .click();
    for (let n = 0; !removalStarted && n < 100; n++) await pause(10);
    assert.equal(removalStarted, true);
    await page.evaluate(async (next) => {
      sessionStorage.setItem("fixture.actor", next.user.id);
      const { auth } = await import("/src/client.ts");
      await auth.auth.setSession(next);
    }, session(b));
    await page.getByText("Second private save", { exact: true }).waitFor();
    releaseRemoval();
    await page
      .getByRole("button", { name: "Remove Second private save from saved listings", exact: true })
      .waitFor();
    assert.equal(await page.getByText("First delayed save", { exact: true }).count(), 0);
    assert.equal(
      await page
        .getByRole("alert")
        .filter({ hasText: "Fixture saved removal unconfirmed." })
        .count(),
      0,
    );
    await page.evaluate(async (next) => {
      sessionStorage.setItem("fixture.actor", next.user.id);
      const { auth } = await import("/src/client.ts");
      await auth.auth.setSession(next);
    }, session(a));
    await page.getByText("Nothing saved yet", { exact: true }).waitFor();
    await page.goto(origin + "/#/account/searches?alertListing=fixture-bike&alertKind=price");
    const alertPanel = page.getByRole("region", { name: "My Alerts" });
    await alertPanel.getByLabel("Target price (USD)").fill("475");
    await alertPanel.getByRole("button", { name: "Save price watch" }).click();
    await alertPanel.getByText("Target $475.00 · Active").waitFor();
    await alertPanel.getByRole("button", { name: "Cancel alert" }).click();
    await alertPanel.getByText("Target $475.00 · Canceled").waitFor();
    assert.equal(requestedAlerts.get(a).get("fixture-bike:price").enabled, false);

    // New review data is scoped to the current account and never becomes shopper activity.
    reviewsReady = true;
    await page.goto(origin + "/#/account/reviews");
    await page.reload();
    await page.getByRole("heading", { name: "Reviews & reputation", exact: true }).waitFor();
    await page.getByText("First account private review.", { exact: true }).waitFor();
    await page.getByText("4.5", { exact: true }).waitFor();
    await page.getByText("2 received", { exact: true }).waitFor();
    assert.equal(await page.getByText("No written comment.", { exact: true }).count(), 1);
    assert.equal(
      await page
        .getByRole("link", { name: "View public profile", exact: true })
        .getAttribute("href"),
      "#/sellers/fixture-shop",
    );
    await page.evaluate(() => {
      window.fixtureShares = [];
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async (value) => window.fixtureShares.push(value),
      });
    });
    await page.getByRole("button", { name: "Share review link", exact: true }).click();
    await page.waitForFunction(() => window.fixtureShares.length === 1);
    assert.equal(
      (await page.evaluate(() => window.fixtureShares[0])).url,
      "https://fixture.bluebird.invalid/sellers/fixture-shop?review=1",
    );
    await page.evaluate(() => scrollTo(0, 0));
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await page.screenshot({
      path: resolve(output, `shared-reviews-${viewport.width}.png`),
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    const reviewNav = page.getByRole("combobox", { name: "Account section", exact: true });
    if (await reviewNav.isVisible()) assert.equal(await reviewNav.inputValue(), "reviews");
    else {
      await page
        .getByRole("navigation", { name: "Account sections", exact: true })
        .getByRole("button", { name: "Reviews & reputation", exact: true })
        .click();
      assert.equal(new URL(page.url()).hash, "#/account/reviews");
    }
    reviewsOutage = true;
    await page.reload();
    await page.getByRole("alert").filter({ hasText: "Fixture reviews unavailable." }).waitFor();
    assert.equal(await page.getByText("No reviews yet.", { exact: true }).count(), 0);
    reviewsOutage = false;
    await page.getByRole("button", { name: "Retry reviews", exact: true }).click();
    await page.getByText("First account private review.", { exact: true }).waitFor();
    reviewsEmpty = true;
    reviewSlug = null;
    await page.reload();
    await page.getByText("No reviews yet.", { exact: true }).waitFor();
    assert.equal(
      await page.getByRole("link", { name: "View public profile", exact: true }).count(),
      0,
    );
    await page.getByRole("button", { name: "Share review link", exact: true }).click();
    await page
      .getByText("Complete seller setup before sharing your review link.", { exact: true })
      .waitFor();
    reviewsEmpty = false;
    reviewSlug = "fixture-shop";
    reviewsWrongOwner = true;
    await page.reload();
    await page.getByRole("alert").filter({ hasText: "Your account changed." }).waitFor();
    assert.equal(await page.getByText("First account private review.", { exact: true }).count(), 0);
    reviewsWrongOwner = false;
    deferReview = true;
    await page.getByRole("button", { name: "Retry reviews", exact: true }).click();
    for (let n = 0; !reviewStarted && n < 100; n++) await pause(10);
    assert.equal(reviewStarted, true);
    await page.evaluate(async (next) => {
      sessionStorage.setItem("fixture.actor", next.user.id);
      const { auth } = await import("/src/client.ts");
      await auth.auth.setSession(next);
    }, session(b));
    await page.getByText("Second account private review.", { exact: true }).waitFor();
    releaseReview();
    await pause(100);
    assert.equal(await page.getByText("First account private review.", { exact: true }).count(), 0);
    await page.evaluate(async (next) => {
      sessionStorage.setItem("fixture.actor", next.user.id);
      const { auth } = await import("/src/client.ts");
      await auth.auth.setSession(next);
    }, session(a));
    await page.getByText("First account private review.", { exact: true }).waitFor();
    activityOutage = true;
    await page.goto(origin + "/#/account");
    await page.reload();
    await page.getByText("Activity unavailable", { exact: true }).waitFor();
    activityOutage = false;
    await page.getByRole("button", { name: "Retry activity", exact: true }).click();
    await page.getByText("First account activity", { exact: true }).waitFor();
    await selectSettings();
    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    await page.getByLabel("Type DELETE to confirm", { exact: true }).fill("NO");
    await page.getByRole("button", { name: "Request account deletion", exact: true }).click();
    assert.equal(deletions.size, 0);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(deletions.size, 0);
    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    await page.getByLabel("Type DELETE to confirm", { exact: true }).fill("DELETE");
    await page.getByRole("button", { name: "Request account deletion", exact: true }).click();
    await page
      .getByRole("status")
      .filter({ hasText: "Bluebird will confirm completion." })
      .waitFor();
    assert.deepEqual([...deletions], [a]);
    await page.getByRole("button", { name: "Sign out of all devices", exact: true }).click();
    await page.getByRole("region", { name: "Marketplace homepage", exact: true }).waitFor();
    assert.deepEqual(revocations, [a]);
    assert.equal(authCalls.find((c) => c.path === "/auth/v1/logout").scope, "global");
    await page.evaluate((actor) => {
      sessionStorage.setItem("fixture.actor", actor);
      sessionStorage.removeItem("fixture.loggedout");
    }, b);
    await page.reload();
    await page.goto(origin + "/#/account");
    await page
      .getByRole("heading", { name: "Welcome back, Second fixture", exact: true })
      .waitFor();
    await page.getByText("Second account activity", { exact: true }).waitFor();
    assert.equal(await page.getByText("First account activity", { exact: true }).count(), 0);
    await page.goto(origin + "/#/account/profile");
    await page
      .getByRole("heading", { name: "Build trust before the first message", exact: true })
      .waitFor();
    assert.equal(
      await page.getByLabel("Display name", { exact: true }).inputValue(),
      "Second fixture",
    );
    assert.equal(
      await page.getByRole("checkbox", { name: /^Allow phone calls/ }).isChecked(),
      false,
    );
    await selectSettings();
    assert.equal(await page.getByText("second@example.invalid", { exact: true }).count(), 1);
    const phoneSignout = page.getByRole("button", { name: "Sign out", exact: true });
    await phoneSignout.last().click();
    await page.getByRole("region", { name: "Marketplace homepage", exact: true }).waitFor();
    assert.equal(authCalls.at(-1).scope, "local");
    assert.deepEqual(revocations, [a]);
    assert(
      activity.every((batch) =>
        batch.events.every(
          (event) =>
            event.kind === "unsave" &&
            !event.search &&
            Object.keys(event.context || {}).length === 0,
        ),
      ),
      "Only explicit listing removals can be shopping events; private account content is excluded.",
    );
    results.push({
      viewport,
      sharedProfileAndSettings: true,
      sharedOverview: true,
      sharedSavedControls: true,
      sharedReviewsAndNativeShare: true,
      reviewRetryEmptyAndAccountSwitchIsolation: true,
      soldSavedRemovalAndLostAcknowledgement: true,
      savedLateAccountSwitchIsolation: true,
      overviewFailureAndActivityRetry: true,
      preferenceReadFailurePreventsOverwrite: true,
      profileAndContactFailurePreserveDrafts: true,
      avatarUploadAndRemoval: true,
      avatarRefreshPreservesUnsavedFields: true,
      sellerProfileLinkWorks: true,
      unfilteredStorefrontAbsent: true,
      paidControlsAbsent: true,
      shoppingConsentIndependent: true,
      failedConsentNotAcknowledged: true,
      passwordRecoveryCallback: true,
      deletionRequestRequiresConfirmation: true,
      deletionCompletionNotClaimed: true,
      globalPushRevocation: true,
      localAndGlobalSignoutDistinct: true,
      accountIsolation: true,
      privateShoppingExports: 0,
      horizontalOverflow: false,
    });
    await page.close();
  }
  assert.deepEqual(errors, []);
  const report = {
    mode: "Synthetic authenticated browser fixtures; no real accounts, profiles, files, emails or deletion requests",
    results,
    javascriptErrors: errors,
  };
  await writeFile(resolve(output, "account-results.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}
