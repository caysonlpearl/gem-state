import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
const { chromium } = await import(
  new URL("../apps/mobile/node_modules/playwright/index.mjs", import.meta.url)
);
const output = resolve(process.env.BLUEBIRD_MOBILE_EVIDENCE || "/tmp/bluebird-mobile-auth-ui");
await mkdir(output, { recursive: true });
const port = 5190,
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
let browser;
const results = [],
  errors = [];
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
    { width: 440, height: 956 },
    { width: 768, height: 1024 },
    { width: 844, height: 390 },
  ]) {
    const page = await browser.newPage({ viewport });
    page.on("pageerror", (e) => errors.push(e.message));
    const calls = [];
    let failResend = true;
    await page.route("https://fixture.supabase.co/**", async (route) => {
      const request = route.request();
      const headers = {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Content-Type": "application/json",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const path = new URL(request.url()).pathname,
        body = request.postDataJSON();
      calls.push({
        path,
        body,
        redirectTo: new URL(request.url()).searchParams.get("redirect_to"),
      });
      // This fixture never reaches Supabase or sends an email.
      assert(
        ["/auth/v1/otp", "/auth/v1/recover", "/auth/v1/signup", "/auth/v1/resend"].includes(path),
        path,
      );
      if (path.endsWith("resend") && failResend) {
        failResend = false;
        return route.fulfill({
          status: 429,
          headers,
          body: JSON.stringify({
            code: "over_email_send_rate_limit",
            msg: "Please wait before requesting another confirmation link.",
          }),
        });
      }
      return route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify(
          path.endsWith("signup")
            ? {
                id: "11111111-1111-4111-8111-111111111111",
                email: "qa@example.invalid",
                identities: [],
              }
            : {},
        ),
      });
    });
    await page.route("https://fixture.bluebird.invalid/api/mobile/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname.split("/v1/")[1];
      const data =
        path === "bootstrap"
          ? {
              policyVersion: "2026-11-12",
              categories: [],
              features: { fullSearch: true, push: false, advertising: false, paidUpgrades: false },
              supabaseUrl: "https://fixture.supabase.co",
              supabaseKey: "sb_publishable_fixture",
            }
          : path === "home"
            ? { motors: [], recent: [] }
            : path === "shopping"
              ? {
                  personalization: false,
                  trackingAvailable: true,
                  recommendationsAvailable: true,
                  version: "2026-11-12",
                }
              : { items: [] };
      return route.fulfill({
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Headers": "*",
        },
        body: JSON.stringify({ data }),
      });
    });
    await page.goto(origin);
    await page.getByRole("region", { name: "Marketplace homepage", exact: true }).waitFor();
    const homeSearch = page.getByRole("combobox", { name: "Search for anything", exact: true });
    await page.evaluate(() => {
      document.documentElement.dataset.nativePlatform = "ios";
    });
    await homeSearch.focus();
    const iosHomeFieldSize = await homeSearch.evaluate((field) =>
      parseFloat(getComputedStyle(field).fontSize),
    );
    assert(iosHomeFieldSize >= 16, "Native iPhone search fields must avoid focus zoom");
    await homeSearch.blur();
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.equal(await page.getByRole("combobox").count(), 1, "The homepage has one search field");
    assert.equal(
      await page.locator(".classifieds-hero-shell, .homepage-featured-categories").count(),
      0,
    );
    assert.equal(await page.getByText("Buy and sell locally.", { exact: true }).count(), 0);
    const lead = page.getByRole("heading", {
      name: "Vehicles",
      exact: true,
    });
    await lead.waitFor();
    const leadBox = await lead.boundingBox();
    assert(
      leadBox && leadBox.y + leadBox.height < 300,
      "The inventory section starts near the top",
    );
    const shortcuts = page.getByRole("navigation", { name: "Shop by category", exact: true });
    const tagline = page.getByText("Good things are closer than you think.", { exact: true });
    const taglineBox = await tagline.boundingBox(),
      shortcutsBox = await shortcuts.boundingBox();
    assert(taglineBox && shortcutsBox && taglineBox.y >= shortcutsBox.y + shortcutsBox.height - 1);
    assert(
      taglineBox.y + taglineBox.height <= leadBox.y,
      "The quiet tagline sits in the category-to-inventory gap",
    );
    const taglineStyle = await tagline.evaluate((line) => ({
      size: parseFloat(getComputedStyle(line).fontSize),
      style: getComputedStyle(line).fontStyle,
    }));
    assert(taglineStyle.size >= 11 && taglineStyle.size <= 13 && taglineStyle.style === "normal");
    assert.equal(await shortcuts.getByRole("button").count(), 6);
    assert.equal(
      await shortcuts.getByRole("button", { name: "Recreational Vehicles", exact: true }).count(),
      0,
    );
    assert.equal(await shortcuts.getByRole("button", { name: /Firearms/ }).count(), 0);
    for (const chip of await shortcuts.getByRole("button").all()) {
      const box = await chip.boundingBox();
      assert(box && box.height >= 44 && box.width >= 44);
    }
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await page.screenshot({ path: resolve(output, `native-ios-search-${viewport.width}.png`) });
    await homeSearch.blur();
    const primary = page.getByRole("navigation", { name: "Primary", exact: true });
    assert.deepEqual(await primary.getByRole("link").allTextContents(), ["Home", "Search", "Sell"]);
    assert.deepEqual(
      await primary
        .locator(":scope > div > a, :scope > div > button, :scope > div > div > button")
        .allTextContents(),
      ["Home", "Account", "Search", "Sell", "Categories"],
    );
    const pinned = page.getByRole("banner", { name: "Search and saved listings" });
    const topSearch = pinned.getByRole("combobox", { name: "Search for anything", exact: true });
    await page.getByRole("link", { name: "Bluebird home", exact: true }).waitFor();
    const footerBefore = await primary.boundingBox();
    await page.evaluate(() => window.scrollTo(0, 700));
    await page.waitForTimeout(100);
    const headerAfter = await pinned.boundingBox();
    const logoAfter = await page
      .getByRole("link", { name: "Bluebird home", exact: true })
      .boundingBox();
    const footerAfter = await primary.boundingBox();
    assert(headerAfter && Math.abs(headerAfter.y) < 1, "Search remains pinned while scrolling");
    assert(logoAfter && logoAfter.y + logoAfter.height <= 0, "Logo scrolls away");
    assert(footerBefore && footerAfter && Math.abs(footerBefore.y - footerAfter.y) < 1);
    assert(
      footerAfter.x >= 8 && footerAfter.y + footerAfter.height <= viewport.height - 7,
      "Footer floats clear of screen edges",
    );
    assert(await pinned.getByRole("link", { name: "Saved listings", exact: true }).isVisible());
    await page.screenshot({ path: resolve(output, `floating-scrolled-${viewport.width}.png`) });
    await primary.getByRole("link", { name: "Search", exact: true }).click();
    await page.waitForURL(/#\/search\?state=ID$/);
    await page.getByRole("heading", { name: "All classifieds", exact: true }).waitFor();
    await topSearch.fill("desk lamp");
    await topSearch.press("Enter");
    await page.waitForFunction(
      () => new URLSearchParams(location.hash.split("?")[1]).get("q") === "desk lamp",
    );
    assert.equal(new URLSearchParams(new URL(page.url()).hash.split("?")[1]).get("state"), "ID");
    await page.evaluate(() => {
      location.hash = "/search?q=desk&sort=price_low&priceMin=100&futureScope=keep";
    });
    await topSearch.waitFor();
    await page.waitForFunction(
      () => document.getElementById("native-header-search")?.value === "desk",
    );
    await topSearch.fill("lamp");
    await topSearch.press("Enter");
    await page.waitForFunction(
      () => new URLSearchParams(location.hash.split("?")[1]).get("q") === "lamp",
    );
    const scope = await page.evaluate(() =>
      Object.fromEntries(new URLSearchParams(location.hash.split("?")[1])),
    );
    assert.equal(scope.sort, "price_low");
    assert.equal(scope.priceMin, "100");
    assert.equal(scope.futureScope, "keep");
    await primary.getByRole("link", { name: "Search", exact: true }).click();
    assert.equal(await page.evaluate(() => location.hash.includes("futureScope=keep")), true);
    await primary.getByRole("link", { name: "Home", exact: true }).click();
    await page.waitForFunction(() => document.getElementById("native-header-search")?.value === "");
    await topSearch.fill("garden chair");
    await page.getByRole("button", { name: "Change search area", exact: true }).click();
    await page
      .getByRole("combobox", { name: "City or ZIP code", exact: true })
      .fill("Boise, ID 83702");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Apply search area", exact: true }).click();
    await page.waitForFunction(
      () => new URLSearchParams(location.hash.split("?")[1]).get("postalCode") === "83702",
    );
    const manual = await page.evaluate(() =>
      Object.fromEntries(new URLSearchParams(location.hash.split("?")[1])),
    );
    assert.equal(manual.q, "garden chair");
    assert.equal(manual.city, "Boise");
    assert.equal(manual.state, "ID");
    await primary.getByRole("link", { name: "Home", exact: true }).click();
    for (const control of ["Open categories", "Account"]) {
      const button = primary.getByRole("button", { name: control, exact: true });
      assert(await button.isVisible(), `${control} is in persistent bottom navigation`);
      const box = await button.boundingBox();
      assert(
        box && box.width >= 44 && box.height >= 44,
        `${control} remains tappable on small phones`,
      );
      assert.equal(
        await page.locator("header").getByRole("button", { name: control, exact: true }).count(),
        0,
      );
    }
    await page.getByRole("button", { name: "Vehicles", exact: true }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Furniture & home", exact: true }).count(),
      0,
    );
    const featuredVehicleRequest = page.waitForRequest(
      (request) => new URL(request.url()).searchParams.get("category") === "cars-trucks",
    );
    await page.getByRole("button", { name: "Vehicles", exact: true }).click();
    await featuredVehicleRequest;
    await page
      .getByRole("heading", { name: "Find your next gem on wheels.", exact: true })
      .waitFor();
    await primary.getByRole("link", { name: "Home", exact: true }).click();
    await page.getByRole("region", { name: "Marketplace homepage", exact: true }).waitFor();
    await page.getByRole("button", { name: "Open categories", exact: true }).click();
    await page.getByRole("dialog", { name: "Marketplace categories", exact: true }).waitFor();
    await page.evaluate(async () => {
      const { dismissNativeOverlay } = await import("/src/native-back.ts");
      if (!dismissNativeOverlay()) throw Error("Category menu was not detected");
    });
    await page
      .getByRole("dialog", { name: "Marketplace categories", exact: true })
      .waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Open categories", exact: true }).click();
    assert.equal(await page.getByRole("link", { name: /Firearms/ }).count(), 0);
    const menu = page.getByRole("dialog", { name: "Marketplace categories", exact: true });
    assert.equal(await menu.getByRole("link", { name: /^Recreational Vehicles/ }).count(), 0);
    await menu.getByRole("link", { name: /^Vehicles/ }).click();
    const sections = page.getByRole("navigation", { name: "Vehicle sections", exact: true });
    await sections.getByRole("button", { name: "Cars", exact: true }).waitFor();
    assert.deepEqual(await sections.getByRole("button").allTextContents(), [
      "Cars",
      "Recreational Vehicles",
      "Industrial Vehicles",
    ]);
    const groupRequest = page.waitForRequest(
      (request) => new URL(request.url()).searchParams.get("group") === "recreational",
    );
    await sections.getByRole("button", { name: "Recreational Vehicles", exact: true }).click();
    await groupRequest;
    await page.waitForFunction(
      () =>
        location.hash.startsWith("#/search?") &&
        new URLSearchParams(location.hash.split("?")[1]).get("group") === "recreational",
    );
    await page.getByRole("heading", { name: "Recreational Vehicles", exact: true }).waitFor();
    await primary.getByRole("link", { name: "Sell", exact: true }).click();
    await page
      .getByRole("heading", { name: "Sign in to post your listing", exact: true })
      .waitFor();
    await primary.getByRole("button", { name: "Account", exact: true }).click();
    await page
      .getByRole("heading", { name: "Sign in to Bluebird Marketplace", exact: true })
      .waitFor();
    await page.screenshot({ path: resolve(output, `shared-signin-${viewport.width}.png`) });
    assert.equal(
      await page.getByRole("navigation", { name: "Primary" }).count(),
      1,
      "Native bottom controls stay available during authentication",
    );
    await page.getByRole("button", { name: "Email me a sign-in link", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Enter your email address first." }).waitFor();
    assert.equal(calls.length, 0);
    await page.getByLabel("Email", { exact: true }).fill("qa@example.invalid");
    await page.getByRole("button", { name: "Email me a sign-in link", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "a sign-in link is on its way" }).waitFor();
    assert.equal(calls[0].path, "/auth/v1/otp");
    assert.equal(
      calls[0].body.create_user,
      false,
      "Sign-in link cannot create an account without signup choices",
    );
    await page.getByRole("button", { name: "Forgot password?", exact: true }).click();
    await page.getByRole("heading", { name: "Reset your password", exact: true }).waitFor();
    await page.getByRole("button", { name: "Send reset email", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Password reset email sent." }).waitFor();
    assert.equal(calls[1].path, "/auth/v1/recover");
    await page.getByRole("button", { name: "Back to sign in", exact: true }).click();
    await page.getByRole("button", { name: "Need an account? Create one", exact: true }).click();
    assert.equal(await page.getByRole("checkbox").count(), 2);
    assert.equal(await page.getByRole("checkbox").nth(1).isChecked(), false);
    await page.getByRole("button", { name: "Continue with Google", exact: true }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Please agree to the Terms of Service" })
      .waitFor();
    assert.equal(calls.length, 2, "Social signup requires the same explicit terms choice");
    await page.getByLabel("Display name", { exact: true }).fill("Fixture shopper");
    await page.getByLabel("Password", { exact: true }).fill("fixture-only-password");
    await page.getByRole("checkbox").first().check();
    await page.screenshot({ path: resolve(output, `shared-signup-${viewport.width}.png`) });
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByText("Check your email", { exact: true }).waitFor();
    assert.equal(calls[2].path, "/auth/v1/signup");
    assert.equal(calls[2].body.data.display_name, "Fixture shopper");
    assert.equal(calls[2].body.data.shopping_terms_version, "2026-11-12");
    assert.equal(calls[2].body.data.shopping_signup_source, "mobile");
    assert.equal(calls[2].body.data.shopping_alerts, false);
    assert.equal(await page.getByText(/We sent a confirmation link/).count(), 0);
    await page.getByRole("button", { name: "Resend confirmation", exact: true }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Please wait before requesting another confirmation link." })
      .waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Back to sign in", exact: true }).isVisible(),
      true,
    );
    await page.getByRole("button", { name: "Resend confirmation", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "a new link has been requested" }).waitFor();
    assert.equal(calls[3].path, "/auth/v1/resend");
    assert.equal(calls[3].body.type, "signup");
    assert.equal(calls[3].body.email, "qa@example.invalid");
    assert.equal(
      calls[3].redirectTo,
      calls[2].redirectTo,
      "Resending keeps the same platform callback as signup",
    );
    assert.equal(calls[4].path, "/auth/v1/resend");
    assert.equal(calls[4].redirectTo, calls[2].redirectTo);
    await page.screenshot({ path: resolve(output, `confirmation-recovery-${viewport.width}.png`) });
    await page.getByRole("button", { name: "Back to sign in", exact: true }).click();
    await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
    assert.equal(
      await page.getByLabel("Email", { exact: true }).inputValue(),
      "qa@example.invalid",
    );
    await page.getByRole("button", { name: "Need an account? Create one", exact: true }).click();
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByRole("button", { name: "Use a different email", exact: true }).click();
    await page.getByRole("button", { name: "Create account", exact: true }).waitFor();
    assert.equal(await page.getByLabel("Email", { exact: true }).inputValue(), "");
    assert.equal(await page.getByLabel("Password", { exact: true }).inputValue(), "");
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    results.push({
      viewport,
      iosHomeFieldSize,
      compactHeroRemoved: true,
      singleHomeSearch: true,
      compactCategoryShortcuts: true,
      manualLocationKeepsQuery: true,
      persistentMenuAndAccount: true,
      pinnedSearchAndSaved: true,
      logoScrollsAway: true,
      headerSearchPreservesFilters: true,
      featuredVehiclesOpenCarsAndTrucks: true,
      categoryMenuBackDismissesOverlay: true,
      floatingFiveControls: true,
      recreationalMenuRetainsScope: true,
      appIneligibleCategoryAbsent: true,
      sellPreservesSignInIntent: true,
      sharedAuthModes: true,
      signInLinkDoesNotCreateAccount: true,
      requiredTermsForSocialSignup: true,
      optionalAlertsUnchecked: true,
      explicitSignupMetadata: true,
      confirmationRequired: true,
      confirmationResend: true,
      confirmationRateLimitRecovery: true,
      confirmationRedirectPreserved: true,
      confirmationCanReturnToSignIn: true,
      confirmationCanChangeEmail: true,
      horizontalOverflow: false,
    });
    await page.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    resolve(output, "auth-results.json"),
    JSON.stringify(
      {
        mode: "Synthetic browser fixture; no accounts/emails created",
        results,
        javascriptErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ results, javascriptErrors: errors }));
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}
