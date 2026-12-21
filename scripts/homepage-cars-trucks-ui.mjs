#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const repo = fileURLToPath(new URL("../", import.meta.url));
const evidenceDir = resolve(
  process.env.BLUEBIRD_UI_EVIDENCE_DIR || join(tmpdir(), "bluebird-homepage-ui"),
);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const server = await createServer({
  configFile: resolve(repo, "tests/homepage-ui/vite.config.ts"),
});
const report = {
  mounted:
    "production homepage, SiteHeader and Cars & Trucks server query; synthetic data and real TanStack router/query cache",
  viewports: [],
  blockedRequests: [],
  browserErrors: [],
  localDevSockets: 0,
  consoleWarnings: [],
};
let browser;
try {
  await mkdir(evidenceDir, { recursive: true });
  await server.listen();
  const origin = "http://127.0.0.1:4179";
  browser = await chromium.launch({ headless: true });
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 320, height: 740 },
  ]) {
    const context = await browser.newContext({ viewport, serviceWorkers: "block" });
    // Install before opening any page; even accidental backend imports cannot make external requests.
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin === origin &&
        !/^\/(api|_server)/.test(url.pathname) &&
        !["xhr", "fetch", "eventsource"].includes(route.request().resourceType())
      )
        return route.continue();
      report.blockedRequests.push(url.origin + url.pathname);
      await route.abort("blockedbyclient");
    });
    await context.routeWebSocket("**/*", (socket) => {
      const url = new URL(socket.url());
      // Vite's local development/error-reporting transport; no proxy or API is hosted.
      if (url.protocol === "ws:" && url.host === new URL(origin).host && url.pathname === "/") {
        report.localDevSockets++;
        socket.connectToServer();
        return;
      }
      report.blockedRequests.push(url.origin + url.pathname);
      socket.close();
    });
    await context.exposeBinding("__bluebirdReportCspViolation", (_source, violation) => {
      report.blockedRequests.push(`CSP ${String(violation).split("?")[0]}`);
    });
    await context.addInitScript(() => {
      addEventListener("securitypolicyviolation", (event) => {
        window.__bluebirdReportCspViolation(`${event.effectiveDirective}: ${event.blockedURI}`);
      });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      if (error.message !== "Synthetic offline request failure")
        report.browserErrors.push(error.message);
    });
    page.on("console", (message) => {
      if (
        ["error", "warning"].includes(message.type()) &&
        !report.consoleWarnings.includes(message.text())
      )
        report.consoleWarnings.push(message.text());
    });
    const check = { viewport, checks: [], screenshots: [] };
    report.viewports.push(check);
    const lead = page.locator(".homepage-lead-vehicles");
    const cards = () => lead.getByRole("link", { name: /^View listing: Synthetic car/ });
    const capture = async (name) => {
      const path = join(evidenceDir, `${viewport.width}-${name}.png`);
      await page.screenshot({ path, fullPage: false });
      check.screenshots.push(path);
    };
    const noOverflow = async () =>
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
    const assertRail = async (rail) => {
      const geometry = await rail.evaluate((el) => {
        const { right } = el.getBoundingClientRect();
        const boxes = [...el.querySelectorAll("article")].map((card) =>
          card.getBoundingClientRect(),
        );
        return {
          heights: boxes.map((box) => box.height),
          fourthFullyVisible: boxes[3].right <= right,
          visibleFifthFraction: (right - boxes[4].left) / boxes[4].width,
          canScroll: el.scrollWidth > el.clientWidth,
        };
      });
      assert.ok(geometry.canScroll, "listing previews overflow inside their own rail");
      assert.ok(geometry.heights.every((height) => height === geometry.heights[0]));
      if (viewport.width >= 1024) {
        assert.ok(geometry.fourthFullyVisible);
        assert.ok(Math.abs(geometry.visibleFifthFraction - 0.5) < 0.02);
      }
      await rail.evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: "instant" }));
      assert.ok(await rail.evaluate((el) => el.scrollLeft > 0));
      await rail.evaluate((el) => el.scrollTo({ left: 0, behavior: "instant" }));
    };
    const readyCars = async () => {
      await page.waitForFunction(
        () =>
          document.querySelectorAll(
            '.homepage-lead-vehicles a[aria-label^="View listing: Synthetic car"]',
          ).length === 6,
      );
      assert.equal(await cards().count(), 6);
      assert.equal(
        await lead.getByRole("link", { name: /View listing: Synthetic noise/ }).count(),
        0,
      );
      await lead.getByRole("heading", { name: "Vehicles in Idaho", exact: true }).waitFor();
      const calls = await page.evaluate(() => window.__bluebirdHomepageFixture.calls);
      assert.ok(calls.length > 0);
      assert.ok(
        calls.every(
          (input) => input.category === "cars-trucks" && !input.group && input.state === "ID",
        ),
      );
      const hrefs = await cards().evaluateAll((links) =>
        links.map((link) => link.getAttribute("href")),
      );
      assert.equal(new Set(hrefs).size, 6);
      // The later rows do not repeat any featured card.
      for (let i = 1; i <= 6; i++)
        assert.equal(
          await page
            .getByRole("link", { name: `View listing: Synthetic car ${i}`, exact: true })
            .count(),
          1,
        );
      const all = new URL(
        await lead
          .getByRole("link", { name: "All cars & trucks", exact: true })
          .getAttribute("href"),
        origin,
      );
      assert.equal(all.searchParams.get("category"), "cars-trucks");
      assert.doesNotMatch(await lead.innerText(), /Bluebird Motors/i);
      assert.equal(
        await lead.getByRole("link", { name: /^(Auto Parts|Trailers|Motorcycles)/ }).count(),
        0,
      );
      const shortcuts = page.getByRole("region", { name: "Browse other classifieds" });
      const freshRow = page.getByRole("region", { name: "Fresh local finds" });
      await freshRow.waitFor();
      const links = await shortcuts.getByRole("link").evaluateAll((elements) =>
        elements.map((link) => {
          const { top, bottom, left, right, height } = link.getBoundingClientRect();
          const art = link.querySelector("img").getBoundingClientRect();
          const label = link.lastElementChild.getBoundingClientRect();
          return {
            top,
            bottom,
            left,
            right,
            height,
            artRight: art.right,
            artCenter: (art.top + art.bottom) / 2,
            labelRight: label.right,
            labelLeft: label.left,
            labelCenter: (label.top + label.bottom) / 2,
          };
        }),
      );
      assert.equal(links.length, 6);
      for (const link of links) {
        assert.ok(
          link.artRight <= link.labelLeft && Math.abs(link.artCenter - link.labelCenter) < 2,
          "art and label share one line",
        );
        assert.ok(
          link.labelRight <= link.right && link.height >= 44 && link.height <= 52,
          "shortcut stays compact with room for the full label and a usable tap area",
        );
      }
      assert.ok(
        (await shortcuts.boundingBox()).y -
          ((await lead.boundingBox()).y + (await lead.boundingBox()).height) <=
          24,
      );
      assert.ok(
        (await freshRow.boundingBox()).y - Math.max(...links.map((link) => link.bottom)) <= 24,
      );
      await noOverflow();
    };
    if (process.env.BLUEBIRD_UI_ALLOCATION_ONLY !== "1") {
      await page.clock.install();
      await page.goto(origin + "/?fixture=loading");
      await lead.getByRole("status").waitFor();
      assert.match(await lead.innerText(), /Loading Idaho cars and trucks/);
      assert.doesNotMatch(await lead.innerText(), /just getting started|couldn’t load/);
      await page.clock.fastForward(8100);
      await lead.getByText("Still loading cars and trucks.", { exact: false }).waitFor();
      await noOverflow();
      await capture("loading");
      await page.evaluate(() => window.__bluebirdHomepageFixture.release());
      await readyCars();
      const heroSearch = page
        .locator("form")
        .filter({ has: page.getByRole("combobox", { name: "Search listings", exact: true }) });
      await heroSearch.getByRole("button", { name: "Search", exact: true }).waitFor();
      await page.getByText("2,700 listings on Bluebird", { exact: true }).waitFor();
      await page.evaluate(() => window.__bluebirdHomepageFixture.setListingCount(2701));
      await page.clock.fastForward(60_000);
      await page.getByText("2,701 listings on Bluebird", { exact: true }).waitFor();
      await noOverflow();
      check.checks.push("the visible marketplace count refreshes without reloading the page");
      const vehicle = lead.locator("article").filter({
        has: page.getByRole("heading", { name: "Synthetic car 1", exact: true }),
      });
      const body = vehicle.locator(".listing-preview-body");
      const rows = await body
        .locator(":scope > *")
        .evaluateAll((children) => children.map((row) => row.innerText.replace(/\s*·\s*/g, "·")));
      const age = body.locator("time");
      const location = body.getByText("Boise, ID", { exact: true });
      assert.deepEqual(rows, [
        "Synthetic car 1",
        `Boise, ID·${await age.innerText()}`,
        "Synthetic Motors",
        "$25,000",
      ]);
      assert.equal(await age.getAttribute("datetime"), "2026-10-20T00:00:00Z");
      assert.ok((await age.innerText()).trim());
      assert.ok(Math.abs((await age.boundingBox()).y - (await location.boundingBox()).y) < 2);
      assert.ok((await body.boundingBox()).height <= 120, "vehicle preview body stays compact");
      assert.equal(await body.getByRole("img", { name: "Verified dealership" }).count(), 1);
      await assertRail(lead.getByRole("list", { name: "Vehicles in Idaho" }));
      check.checks.push(
        "compact vehicle cards in a scrollable row with a partial fifth card on desktop",
      );
      await lead.scrollIntoViewIfNeeded();
      await capture("cars-trucks");
      await page.evaluate(() => scrollTo(0, 0));
      await capture("homepage");
      check.checks.push(
        "40 newer parts/trailers cannot displace 6 featured cars; original cards and category links remain; no repeated featured cards",
      );
      check.checks.push(
        "pending and slow loading are honest; success replaces skeleton without false empty state",
      );
      if (viewport.width < 640) {
        const hero = page.locator(".homepage-hero-shell");
        assert.equal(await hero.getByRole("combobox", { name: "Category" }).isVisible(), false);
        assert.equal(
          await page.getByRole("navigation", { name: "Shop by category" }).isVisible(),
          true,
        );
        for (let rotation = 0; rotation < 9; rotation++) {
          await page.clock.runFor(6501);
          await page.waitForFunction(() => {
            const heading = document.querySelector(".homepage-hero-headline");
            return heading.scrollHeight <= heading.clientHeight + 1;
          });
        }
        const boxes = await hero.evaluate((el) => ({
          hero: el.getBoundingClientRect().height,
          field: el.querySelector("input[type=search]").getBoundingClientRect().top,
          submit: el.querySelector("button[type=submit]").getBoundingClientRect().top,
        }));
        assert.ok(boxes.hero < 270, "closed mobile hero stays compact");
        assert.ok(Math.abs(boxes.field - boxes.submit) < 2, "search field and action share a row");
        check.checks.push(
          "compact category pills; two-line rotating headline; single search row; hero under 270px",
        );
      }
      if (viewport.width >= 1024) {
        const categories = page.getByRole("navigation", { name: "Categories", exact: true });
        const vehicles = categories.getByRole("link", { name: "Vehicles", exact: true });
        await vehicles.waitFor();
        const boxes = await categories
          .getByRole("link")
          .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON()));
        assert.equal(boxes.length, 5);
        assert.ok(boxes[4].right - boxes[0].left < 920, "category links stay grouped");
        assert.ok(Math.abs((boxes[0].left + boxes[4].right) / 2 - viewport.width / 2) < 2);
        const target = new URL(await vehicles.getAttribute("href"), origin);
        assert.equal(target.searchParams.get("category"), "cars-trucks");
        assert.equal(target.searchParams.get("vehicleSection"), "cars");
        check.checks.push("five desktop categories stay centered and Vehicles opens the cars tab");
      } else {
        assert.equal(await page.locator('nav[aria-label="Categories"]').isVisible(), false);
      }
      const beforeLocation = await cards().evaluateAll((links) =>
        links.map((link) => link.getAttribute("href")),
      );
      await page.getByRole("button", { name: "City or ZIP", exact: true }).click();
      await page
        .getByRole("combobox", { name: "City or ZIP code", exact: true })
        .fill("Twin Falls");
      await page.getByRole("combobox", { name: "City or ZIP code", exact: true }).press("Tab");
      await page.getByRole("button", { name: "Use search area", exact: true }).click();
      const local = new URL(
        await lead
          .getByRole("link", { name: "All cars & trucks", exact: true })
          .getAttribute("href"),
        origin,
      );
      assert.equal(local.searchParams.get("state"), "ID");
      assert.equal(local.searchParams.has("city"), false);
      assert.equal(local.searchParams.has("radiusMiles"), false);
      assert.deepEqual(
        await cards().evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
        beforeLocation,
      );
      await readyCars();
      check.checks.push(
        "choosing Twin Falls does not filter homepage cards or category destinations",
      );

      await page
        .locator("form")
        .filter({ has: page.getByRole("combobox", { name: "Search listings", exact: true }) })
        .getByRole("button", { name: "Search", exact: true })
        .click();
      await page.waitForURL((url) => url.pathname === "/browse");
      const submitted = new URL(page.url());
      assert.equal(submitted.searchParams.get("city"), "Twin Falls");
      assert.equal(submitted.searchParams.get("radiusMiles"), "25");
      check.checks.push("only submitting the hero search applies the city and radius");

      await page.goto(origin + "/?fixture=empty");
      await page.waitForFunction(() => window.__bluebirdHomepageFixture.calls.length > 0);
      await lead.waitFor({ state: "hidden" });
      assert.equal(await cards().count(), 0);
      await noOverflow();
      await capture("empty");
      check.checks.push(
        "successful empty car query hides the row even though broader Motors contains parts/trailers",
      );

      await page.goto(origin + "/?fixture=error");
      await lead.getByText("Cars and trucks couldn’t load.", { exact: true }).waitFor();
      assert.equal(await cards().count(), 0);
      assert.doesNotMatch(await lead.innerText(), /just getting started/);
      await noOverflow();
      await lead.scrollIntoViewIfNeeded();
      await capture("error");
      await lead.getByRole("button", { name: "Try again", exact: true }).click();
      await readyCars();
      assert.equal((await page.evaluate(() => window.__bluebirdHomepageFixture.calls)).length, 2);
      check.checks.push(
        "request failure is distinct from empty; Try again recovers to real synthetic car results",
      );
      await page.goto(origin + "/?fixture=card-layout");
      const vehicleRail = lead.getByRole("list", { name: "Vehicles in Idaho" });
      await vehicleRail.locator(".listing-preview-price").last().waitFor();
      const vehicleLayout = await vehicleRail.locator("article").evaluateAll((cards) =>
        cards.map((card) => ({
          titleHeight: card.querySelector("h3").getBoundingClientRect().height,
          priceBottom: card.querySelector(".listing-preview-price").getBoundingClientRect().bottom,
        })),
      );
      assert.ok(new Set(vehicleLayout.map(({ titleHeight }) => titleHeight)).size > 1);
      assert.ok(
        vehicleLayout.every(({ priceBottom }) => priceBottom === vehicleLayout[0].priceBottom),
        "vehicle prices share a baseline across different title lengths",
      );
      check.checks.push("one- and two-line vehicle titles keep prices aligned");
      const recommendations = page
        .getByRole("heading", { name: "Recommended for you", exact: true })
        .locator("..");
      await recommendations.waitFor();
      const previewCopy = await recommendations.innerText();
      assert.doesNotMatch(
        previewCopy,
        /A124890|medium coat|Rabbit · Longhaired Rabbit|Jobs by|Logo.dev|RescueGroups.org/,
      );
      assert.equal((previewCopy.match(/Adoption/g) || []).length, 1);
      assert.equal(await recommendations.locator("article").count(), 6);
      const freshRail = page.getByRole("list", { name: "Fresh local finds" });
      await assertRail(freshRail);
      await assertRail(recommendations.getByRole("list"));
      for (const [title, town] of [
        ["Vintage Leaf Saucer", "Star, ID"],
        ["Occupational Therapist — Paying up to $129k", "Boise, ID"],
        ["Legacy Utility Trailer", "Aberdeen, ID"],
      ]) {
        const card = recommendations
          .locator("article")
          .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
        const location = card.locator(".listing-preview-location");
        assert.doesNotMatch(
          await card.innerText(),
          /Local pickup|Used — good|Apply now|Contact seller/,
        );
        const city = location.getByText(town, { exact: true });
        const age = location.locator("time");
        assert.ok((await age.innerText()).trim());
        assert.ok(Math.abs((await city.boundingBox()).y - (await age.boundingBox()).y) < 2);
        const priceGap = await card
          .locator(".numeric")
          .evaluate(
            (price) =>
              price.getBoundingClientRect().top -
              price.previousElementSibling.getBoundingClientRect().bottom,
          );
        assert.ok(priceGap <= 4, "price follows metadata without an empty row");
      }
      if (viewport.width < 640) {
        const boxes = await recommendations.locator("article").evaluateAll((cards) =>
          cards.map((card) => ({
            top: card.getBoundingClientRect().top,
            width: card.getBoundingClientRect().width,
            height: card.getBoundingClientRect().height,
          })),
        );
        assert.ok(
          boxes.every((box) => Math.abs(box.top - boxes[0].top) < 1),
          "recommendations stay on one row",
        );
        const railWidth = await recommendations
          .locator(".shopping-listing-rail")
          .evaluate((el) => el.clientWidth);
        assert.ok(
          railWidth / boxes[0].width > 2.5 && railWidth / boxes[0].width < 2.8,
          "two cards and part of the third invite scrolling",
        );
        assert.ok(
          Math.max(...boxes.map((box) => box.height)) < 260,
          "mixed preview cards stay compact",
        );
      }
      await noOverflow();
      await capture("compact-cards");
      check.checks.push(
        "mixed recommendations form one compact mobile rail with a partial third card; no provider IDs, repeated adoption copy, or row credits",
      );
    }

    const feed = page.locator('section[aria-labelledby="keep-browsing-heading"]');
    const feedIds = () =>
      feed
        .getByRole("link", { name: /^View listing: Synthetic car/ })
        .evaluateAll((links) =>
          links.map((link) => Number(link.getAttribute("aria-label").match(/car (\d+)$/)[1])),
        );
    const assertAllCars = async (expected) => {
      const ids = await page
        .getByRole("link", { name: /^View listing: Synthetic car/ })
        .evaluateAll((links) =>
          links.map((link) => Number(link.getAttribute("aria-label").match(/car (\d+)$/)[1])),
        );
      assert.equal(
        ids.length,
        expected,
        `Expected ${expected} total car cards, received ${ids.length}: ${ids}`,
      );
      assert.equal(new Set(ids).size, expected, `Duplicate car cards: ${ids}`);
      assert.deepEqual(
        [...new Set(ids)].sort((a, b) => a - b),
        Array.from({ length: expected }, (_, i) => i + 1),
        "Unique inventory disappeared",
      );
    };
    for (const mode of ["allocation", "allocation-pagination", "allocation-inflight"]) {
      await page.goto(origin + "/?fixture=" + mode);
      await page.waitForFunction(
        () =>
          document.querySelectorAll(
            'section[aria-labelledby="keep-browsing-heading"] a[aria-label^="View listing: Synthetic car"]',
          ).length === 8,
      );
      assert.deepEqual(await feedIds(), [25, 26, 27, 28, 29, 30, 31, 32]);
      await assertAllCars(32);
      const allocationCheck = { viewport, mode, beforeFeed: await feedIds() };
      if (mode !== "allocation") {
        await feed.getByRole("button", { name: "Load more", exact: true }).click();
        if (mode === "allocation-pagination") {
          await page.waitForFunction(
            () =>
              document.querySelectorAll(
                'section[aria-labelledby="keep-browsing-heading"] a[aria-label^="View listing: Synthetic car"]',
              ).length === 24,
          );
          await assertAllCars(48);
        } else {
          await page.waitForFunction(() =>
            window.__bluebirdHomepageFixture.pendingFeedPages().includes(2),
          );
        }
      }
      await page.evaluate(() => window.__bluebirdHomepageFixture.release());
      await page.waitForFunction(
        () =>
          document.querySelectorAll(
            '.homepage-lead-vehicles a[aria-label^="View listing: Synthetic car"]',
          ).length === 6 &&
          document.querySelectorAll('a[aria-label="View listing: Synthetic car 30"]').length > 0,
      );
      // Wait for the secondary rows to move c25-c30 above Keep browsing.
      await page.waitForFunction(() =>
        [...document.querySelectorAll("section")]
          .filter(
            (section) => section.querySelector("h2")?.textContent === "More from local sellers",
          )
          .some((section) =>
            section.querySelector('a[aria-label="View listing: Synthetic car 30"]'),
          ),
      );
      allocationCheck.afterFeed = await feedIds();
      allocationCheck.allIds = await page
        .getByRole("link", { name: /^View listing: Synthetic car/ })
        .evaluateAll((links) => links.map((link) => link.getAttribute("aria-label")));
      await writeFile(
        join(evidenceDir, `${viewport.width}-${mode}.json`),
        JSON.stringify(allocationCheck, null, 2),
      );
      await feed.scrollIntoViewIfNeeded();
      await capture(mode);
      if (mode === "allocation-inflight") {
        await assertAllCars(32);
        await page.evaluate(() => window.__bluebirdHomepageFixture.releaseFeedPage(2));
        await page.waitForFunction(
          () =>
            document.querySelectorAll(
              'section[aria-labelledby="keep-browsing-heading"] a[aria-label^="View listing: Synthetic car"]',
            ).length === 18,
        );
      }
      await assertAllCars(mode === "allocation" ? 32 : 48);
      assert.deepEqual(
        await feedIds(),
        Array.from({ length: mode === "allocation" ? 2 : 18 }, (_, i) => i + 31),
      );
      if (mode !== "allocation") {
        await feed.getByRole("button", { name: "Load more", exact: true }).click();
        await page.waitForFunction(
          () =>
            document.querySelectorAll(
              'section[aria-labelledby="keep-browsing-heading"] a[aria-label^="View listing: Synthetic car"]',
            ).length === 42,
        );
        await assertAllCars(72);
        assert.deepEqual(
          await page.evaluate(() => window.__bluebirdHomepageFixture.feedCalls),
          [2, 3],
        );
        assert.equal(await feed.getByRole("button", { name: "Load more", exact: true }).count(), 0);
      }
      allocationCheck.finalFeed = await feedIds();
      allocationCheck.feedCalls = await page.evaluate(
        () => window.__bluebirdHomepageFixture.feedCalls,
      );
      await writeFile(
        join(evidenceDir, `${viewport.width}-${mode}.json`),
        JSON.stringify(allocationCheck, null, 2),
      );
      await noOverflow();
      check.checks.push(
        `${mode}: full secondary-row allocation updates without duplicates or missing unique inventory; pagination retained`,
      );
    }
    await page.goto(origin + "/?fixture=cached-pagination");
    for (const expected of [54, 78, 80]) {
      await page.waitForFunction(
        (n) =>
          document.querySelectorAll('a[aria-label^="View listing: Synthetic car"]').length === n,
        expected,
      );
      await assertAllCars(expected);
      if (expected < 80) await feed.getByRole("button", { name: "Load more", exact: true }).click();
    }
    assert.equal(await feed.getByRole("button", { name: "Load more", exact: true }).count(), 0);
    const cachedProof = await page.evaluate(() => ({
      calls: window.__bluebirdHomepageFixture.cacheCalls,
      browse: window.__bluebirdHomepageFixture.feedCalls,
    }));
    assert.deepEqual(cachedProof.calls, [54, 78]);
    assert.deepEqual(cachedProof.browse, []);
    await noOverflow();
    check.checks.push(
      "initial transport renders 54 unique cars; two cached pages reach all 80 with zero browse requests or duplicate cards",
    );
    await context.close();
  }
  assert.deepEqual(report.browserErrors, []);
  assert.deepEqual(
    report.blockedRequests,
    [],
    "Offline fixture attempted an external/backend request; it was blocked",
  );
  report.passed = true;
  console.log(JSON.stringify(report, null, 2));
} finally {
  await writeFile(join(evidenceDir, "report.json"), JSON.stringify(report, null, 2));
  await browser?.close();
  await server.close();
}
