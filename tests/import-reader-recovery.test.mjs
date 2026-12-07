import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const load = (file) =>
  readFileSync(new URL("../tools/fb-import-extension/" + file, import.meta.url), "utf8");

test("Vinted waits for wardrobe hydration, keeps the first cards and parses current overlay metadata", async () => {
  let tick = 0,
    scrolled = false;
  const card = { querySelector: () => null };
  const link = (id, title, price) => ({
    href: `https://www.vinted.com/items/${id}`,
    parentElement: card,
    closest: (sel) => (sel.startsWith("header") ? null : card),
    getAttribute: (k) =>
      k === "title"
        ? `${title}, brand: Vintage, condition: Good, $${price}, $9.00 includes Vinted fee`
        : null,
  });
  const document = {
    body: {
      get innerText() {
        return tick < 2 ? "" : "2 items";
      },
      scrollHeight: 1500,
    },
    querySelector: () => null,
    querySelectorAll: () =>
      tick < 2
        ? []
        : scrolled
          ? [link(1, "Bowl", "6.00"), link(2, "Cup", "7.50")]
          : [link(1, "Bowl", "6.00")],
  };
  const window = {
    innerHeight: 1000,
    scrollY: 0,
    scrollTo() {},
    scrollBy() {
      scrolled = true;
      this.scrollY = 500;
    },
  };
  const c = vm.createContext({
    document,
    window,
    location: { pathname: "/member/123" },
    setTimeout: (fn) => {
      tick++;
      fn();
    },
  });
  vm.runInContext(load("vinted.js"), c);
  const r = await c.vintedCollectFromProfile();
  assert.equal(r.expected, 2);
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].title, "Bowl");
  assert.equal(r.items[0].priceCents, 600);
  assert.equal(r.items[1].priceCents, 750);
});

test("Facebook keeps the first cards and waits through delayed virtualized pages", async () => {
  let reads = 0;
  let detached = false;
  const counts = [];
  const profile = "https://www.facebook.com/marketplace/profile/1/";
  const c = vm.createContext({
    chrome: {
      debugger: {
        attach: async () => {},
        sendCommand: async () => {},
        detach: async () => {
          detached = true;
        },
      },
    },
    sleep: async () => {},
    collectListingsFromPage() {},
    exec: async () => {
      const n = reads++;
      const ids = n === 0 ? ["first", "second"] : n < 8 ? ["second", "third"] : ["fourth", "fifth"];
      return {
        sourceProfileUrl: profile,
        sellerName: n === 0 ? "Seller" : null,
        explicitEnd: n === 9,
        items: ids.map((id) => ({ id })),
        scroll: { x: 100, y: 200, top: 300, height: 800 },
      };
    },
  });
  const src = load("background.js");
  vm.runInContext(
    src.slice(
      src.indexOf("async function collectFacebookSeller"),
      src.indexOf("function whatnotShopStatus"),
    ),
    c,
  );
  const result = await c.collectFacebookSeller(1, (count) => counts.push(count));
  assert.deepEqual(
    Array.from(result.items, (item) => item.id),
    ["first", "second", "third", "fourth", "fifth"],
  );
  assert.equal(result.sellerName, "Seller");
  assert.equal(counts[0], 2);
  assert.equal(counts.at(-1), 5);
  assert.equal(detached, true);
});

test("Facebook discounted and decimal prices do not require a leaf with the current price", async () => {
  for (const [line, cents] of [
    ["$2,750$3,250", 275000],
    ["$12.50", 1250],
    ["$850/month", 85000],
  ]) {
    const text = `Commercial space\n${line}\nListed today\nDetails\nCondition\nNew\nA complete source description\nLocation is approximate`;
    const block = { innerText: text, parentElement: null };
    const leaf = {
      children: [{}],
      childNodes: [{ nodeType: 3, textContent: line.split("$").slice(0, 2).join("$") }],
      parentElement: block,
    };
    const c = vm.createContext({
      document: {
        body: { innerText: text },
        querySelectorAll: () => [leaf],
        querySelector: () => null,
      },
      setTimeout,
      Date,
    });
    const src = load("background.js");
    vm.runInContext(
      src.slice(
        src.indexOf("async function extractListingDetailsInPage"),
        src.indexOf("\nfunction listingIdFromUrl"),
      ),
      c,
    );
    const r = await c.extractListingDetailsInPage(false);
    assert.equal(r.priceCents, cents);
    assert.match(r.description, /complete source/);
  }
});

test("Facebook group imports use the listing's heading instead of the Notifications heading", async () => {
  const title = { innerText: "Girls All in Motion Purple Snow Bibs", getClientRects: () => [{}] };
  const notifications = { innerText: "Notifications", getClientRects: () => [{}] };
  const block = {
    innerText: `${title.innerText}\n$12$20\nDetails\nCondition\nUsed - like new\nSnow bibs in good condition.\nTwin Falls, ID · Location is approximate`,
    parentElement: null,
    querySelectorAll: () => [title],
  };
  const price = {
    children: [{}],
    childNodes: [{ nodeType: 3, textContent: "$12" }],
    parentElement: block,
  };
  const seller = {
    innerText: "Seller details",
    href: "https://www.facebook.com/marketplace/profile/111/",
    pathname: "/marketplace/profile/111/",
    getClientRects: () => [{}],
  };
  const document = {
    body: { innerText: `Notifications\n${block.innerText}` },
    querySelector: (selector) =>
      selector.includes("Product photo")
        ? { src: "https://example.test/bibs.jpg" }
        : selector.includes("h1")
          ? notifications
          : null,
    querySelectorAll: (selector) =>
      selector === "*"
        ? [price]
        : selector.includes("/marketplace/profile/")
          ? [seller]
          : selector.includes("Product photo")
            ? [{
                src: "https://example.test/listing.jpg",
                getAttribute: () => `Product photo of ${title.innerText}`,
                getClientRects: () => [{}],
              }]
            : [],
  };
  const c = vm.createContext({ document, URL, setTimeout, Date });
  const src = load("background.js");
  vm.runInContext(
    src.slice(
      src.indexOf("async function extractListingDetailsInPage"),
      src.indexOf("\nfunction listingIdFromUrl"),
    ),
    c,
  );
  const result = await c.extractListingDetailsInPage(true, ["111"]);
  assert.equal(result.title, title.innerText);
  assert.equal(result.priceCents, 1200);
  block.querySelectorAll = () => [];
  const missing = await c.extractListingDetailsInPage(true, ["111"]);
  assert.equal(missing.unreadableReason, "listing_title_missing");
});

async function readFacebookCarousel(photoSlots) {
  const title = {
    innerText: "Holiday portrait session",
    getClientRects: () => [{}],
  };
  const block = {
    innerText: `${title.innerText}\n$50\nDetails\nCondition\nNew\nIdaho Falls, ID · Location is approximate`,
    querySelectorAll: () => [title],
  };
  const price = { children: [], textContent: "$50", parentElement: block };
  const seller = {
    innerText: "Seller details",
    href: "https://www.facebook.com/marketplace/profile/111/",
    getClientRects: () => [{}],
  };
  const body = { innerText: block.innerText };
  const clicks = [];
  const image = (url, width, height) => ({
    src: url,
    getBoundingClientRect: () => ({ width, height }),
  });
  const listingPhoto = () =>
    image(clicks.length ? `https://example.test/listing-${clicks.at(-1)}.jpg` : "", 353, 627);
  const recommendation = image("https://example.test/recommendation.jpg", 658, 658);
  const carousel = {
    querySelector: () => null,
    querySelectorAll: (selector) => selector === "img" ? [listingPhoto()] : [],
    contains: () => false,
    parentElement: body,
  };
  const buttons = photoSlots.map((slot) => ({
    getAttribute: () => `View photo ${slot}`,
    getClientRects: () => [{}],
    click: () => clicks.push(slot),
    parentElement: carousel,
  }));
  const document = {
    body,
    querySelector: () => null,
    querySelectorAll: (selector) => {
      if (selector === "*") return [price];
      if (selector === "img") return [recommendation, listingPhoto()];
      if (selector === "[aria-label]") return buttons;
      return selector.includes("/marketplace/profile/") ? [seller] : [];
    },
  };
  const c = vm.createContext({ document, URL, setTimeout, Date });
  const src = load("background.js");
  vm.runInContext(
    src.slice(
      src.indexOf("async function extractListingDetailsInPage"),
      src.indexOf("\nfunction listingIdFromUrl"),
    ),
    c,
  );
  const result = await c.extractListingDetailsInPage(true, ["111"]);
  return { clicks, photoUrls: Array.from(result.photoUrls) };
}

test("Facebook carousels keep the listing photos when a recommendation is larger", async () => {
  const { clicks, photoUrls } = await readFacebookCarousel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(clicks, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(photoUrls, clicks.map((n) => `https://example.test/listing-${n}.jpg`));
});

test("Facebook carousels read the photo when the first slot is a video", async () => {
  const { clicks, photoUrls } = await readFacebookCarousel([2]);
  assert.deepEqual(clicks, [2]);
  assert.deepEqual(photoUrls, ["https://example.test/listing-2.jpg"]);
});

test("Facebook skips a train recommendation when the washer photo cannot be identified", async () => {
  const origin = "https://www.facebook.com";
  const href = origin + "/marketplace/item/123/";
  const location = new URL(href);
  const title = { innerText: "SAMSUNG FRONT LOAD WASHER", getClientRects: () => [{}] };
  const block = {
    innerText: title.innerText + "\n$100\nDetails\nCondition\nUsed\nTwin Falls, ID · Location is approximate",
    querySelectorAll: () => [title],
  };
  const price = { children: [], textContent: "$100", parentElement: block };
  const seller = {
    innerText: "Seller details",
    href: origin + "/marketplace/profile/111/",
    getClientRects: () => [{}],
  };
  const train = {
    src: "https://example.test/train.jpg",
    getAttribute: () => "Product photo of Frozen train set",
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ width: 680, height: 680 }),
    closest: () => ({ pathname: "/marketplace/item/456/" }),
  };
  const washer = {
    src: "https://example.test/washer.jpg",
    getAttribute: () => "",
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ width: 250, height: 400 }),
  };
  let images = [train];
  let canonical = origin + "/marketplace/item/456/";
  let preview = train.src;
  const document = {
    location,
    body: { innerText: block.innerText },
    querySelector: (selector) =>
      selector.includes("og:url") ? { content: canonical }
      : selector.includes("og:image") ? { content: preview }
      : selector.includes("Product photo") ? train : null,
    querySelectorAll: (selector) =>
      selector === "*" ? [price]
      : selector.includes("/marketplace/profile/") ? [seller]
      : selector.includes("Product photo") ? [train]
      : selector === "img" ? images : [],
  };
  let time = 0;
  const c = vm.createContext({
    document, URL, Date: { now: () => time += 1000 }, setTimeout: (fn) => fn(),
  });
  const src = load("background.js");
  vm.runInContext(
    src.slice(src.indexOf("async function extractListingDetailsInPage"),
              src.indexOf("\nfunction listingIdFromUrl")),
    c,
  );

  const missing = await c.extractListingDetailsInPage(true, ["111"]);
  assert.equal(missing.incomplete, true);
  assert.equal(missing.unreadableReason, "photos_missing");
  assert.equal(missing.photoUrls, undefined);

  canonical = href;
  assert.equal((await c.extractListingDetailsInPage(true, ["111"])).unreadableReason, "photos_missing");
  images = [train, washer];
  preview = washer.src;
  const matched = await c.extractListingDetailsInPage(true, ["111"]);
  assert.equal(matched.title, title.innerText);
  assert.deepEqual(Array.from(matched.photoUrls), [washer.src]);

  // The stock badge can be in a visible header separate from the extracted details block.
  const header = {
    innerText: title.innerText + "\n$100 Out of Stock",
    querySelectorAll: (selector) => selector.startsWith("h1") ? [title] : [],
  };
  title.parentElement = header;
  const heldUnavailable = await c.extractListingDetailsInPage(true, ["111"], true);
  assert.equal(heldUnavailable.unavailable, true);
  assert.equal(heldUnavailable.photoUrls, undefined);

  header.innerText = title.innerText + "\n$100";
  const heldUnconfirmed = await c.extractListingDetailsInPage(true, ["111"], true);
  assert.equal(heldUnconfirmed.unreadableReason, "availability_unconfirmed");

  header.innerText = title.innerText + "\n$100 In stock";
  const heldAvailable = await c.extractListingDetailsInPage(true, ["111"], true);
  assert.deepEqual(Array.from(heldAvailable.photoUrls), [washer.src]);

  block.innerText = block.innerText.replace("$100", "$100 Out of Stock");
  const outOfStock = await c.extractListingDetailsInPage(true, ["111"]);
  assert.equal(outOfStock.unavailable, true);
  assert.equal(outOfStock.sold, undefined);
  assert.equal(outOfStock.photoUrls, undefined);
});

test("Facebook group scans skip vehicles and seller refreshes still read them", async () => {
  const title = { innerText: "2027 Honda crf 110f", getClientRects: () => [{}] };
  const description = "Brand new Honda dirt bike.";
  const block = {
    innerText: [
      title.innerText,
      "$3,099",
      "Listed today",
      "About this vehicle",
      "Exterior color: Red",
      "Seller’s description",
      description,
      "Rupert, ID · Location is approximate",
    ].join("\n"),
    parentElement: null,
    querySelectorAll: () => [title],
  };
  const price = { children: [], textContent: "$3,099", parentElement: block };
  const seller = {
    innerText: "Seller details",
    href: "https://www.facebook.com/marketplace/profile/111/",
    getClientRects: () => [{}],
  };
  const document = {
    body: { innerText: `Notifications\n${block.innerText}` },
    querySelector: (selector) =>
      selector.includes("Product photo") ? { src: "https://example.test/honda.jpg" } : null,
    querySelectorAll: (selector) =>
      selector === "*"
        ? [price]
        : selector.includes("/marketplace/profile/")
          ? [seller]
          : selector.includes("Product photo")
            ? [{
                src: "https://example.test/listing.jpg",
                getAttribute: () => `Product photo of ${title.innerText}`,
                getClientRects: () => [{}],
              }]
            : [],
  };
  const c = vm.createContext({ document, URL, setTimeout, Date });
  const src = load("background.js");
  vm.runInContext(
    src.slice(
      src.indexOf("async function extractListingDetailsInPage"),
      src.indexOf("\nfunction listingIdFromUrl"),
    ),
    c,
  );
  const group = await c.extractListingDetailsInPage(true, ["111"]);
  assert.equal(group.vehicleExcluded, true);
  assert.equal(group.photoUrls, undefined);

  block.innerText = block.innerText.replace("Seller’s description", "Seller's description");
  const refresh = await c.extractListingDetailsInPage(false);
  assert.equal(refresh.title, title.innerText);
  assert.equal(refresh.priceCents, 309900);
  assert.equal(refresh.description, description);
  block.innerText = `Sold\n${block.innerText}`;
  assert.equal((await c.extractListingDetailsInPage(false)).sold, true);
});

test("Facebook vehicles identified by a breadcrumb are skipped but vehicle parts are read", async () => {
  const title = { innerText: "Marketplace listing", getClientRects: () => [{}] };
  const block = {
    innerText: `${title.innerText}\n$40\nDetails\nCondition\nUsed\nSource description\nBoise, ID · Location is approximate`,
    querySelectorAll: () => [title],
  };
  const price = { children: [], textContent: "$40", parentElement: block };
  const categories = [{ textContent: "Vehicles" }];
  const seller = {
    innerText: "Seller details",
    href: "https://www.facebook.com/marketplace/profile/111/",
    getClientRects: () => [{}],
  };
  const document = {
    body: { innerText: block.innerText },
    querySelector: (selector) =>
      selector.includes("Breadcrumb")
        ? { querySelectorAll: () => categories }
        : selector.includes("Product photo")
          ? { src: "https://example.test/listing.jpg" }
          : null,
    querySelectorAll: (selector) =>
      selector === "*" ? [price] : selector.includes("/marketplace/profile/") ? [seller] : [],
  };
  const c = vm.createContext({ document, URL, setTimeout, Date });
  const src = load("background.js");
  vm.runInContext(
    src.slice(
      src.indexOf("async function extractListingDetailsInPage"),
      src.indexOf("\nfunction listingIdFromUrl"),
    ),
    c,
  );
  assert.equal((await c.extractListingDetailsInPage(true, ["111"])).vehicleExcluded, true);
  categories.push({ textContent: "Vehicle parts & accessories" });
  const parts = await c.extractListingDetailsInPage(true, ["111"]);
  assert.equal(parts.title, title.innerText);
  assert.equal(parts.vehicleExcluded, undefined);
});

test("a matching interactive document is readable even if ads keep the Chrome tab loading", async () => {
  for (const sameDocument of [true, false]) {
    let listeners = 0;
    const c = vm.createContext({
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      exec: async () => ({
        url: sameDocument ? "https://test/listing/new" : "https://test/listing/old",
        ready: "interactive",
        hasBody: true,
      }),
      chrome: {
        tabs: {
          get: (_id, cb) => cb({ status: "loading", url: "https://test/listing/new" }),
          onUpdated: { addListener: () => listeners++, removeListener: () => listeners-- },
        },
      },
    });
    vm.runInContext(load("paced-reader.js"), c);
    assert.equal(await c.waitForPage(1, (u) => u.endsWith("/new"), 40, 1, true), sameDocument);
    assert.equal(listeners, 0);
  }
});

test("Facebook rental and home-sale details do not require a Condition field", async () => {
  for (const kind of ["Unit", "Property"]) {
    const text = `3 Beds 2.5 Baths - House\n$2,700 / Month\n${kind} Details\nHouse\n3 beds · 2 baths\nParking available\nDescription\nFully furnished home with flexible lease terms.\nGetting Around\nUnrelated walk scores`;
    const block = { innerText: text, parentElement: null };
    const leaf = {
      children: [],
      childNodes: [{ nodeType: 3, textContent: "$2,700 / Month" }],
      textContent: "$2,700 / Month",
      parentElement: block,
    };
    const c = vm.createContext({
      document: {
        body: { innerText: text },
        querySelectorAll: () => [leaf],
        querySelector: () => null,
      },
      setTimeout,
      Date,
    });
    const src = load("background.js");
    vm.runInContext(
      src.slice(
        src.indexOf("async function extractListingDetailsInPage"),
        src.indexOf("\nfunction listingIdFromUrl"),
      ),
      c,
    );
    const result = await c.extractListingDetailsInPage(false);
    assert.equal(result.priceCents, 270000);
    assert.match(result.description, /3 beds/);
    assert.match(result.description, /Fully furnished/);
    assert.doesNotMatch(result.description, /walk scores/);
  }
});

test("Facebook's explicit error page stays unread with a source error", async () => {
  const c = vm.createContext({
    document: {
      body: {
        innerText:
          "Sorry, something went wrong.\nWe're working on getting this fixed as soon as we can.",
      },
      querySelector: () => ({
        innerText: "Sorry, something went wrong.",
        getClientRects: () => [{}],
      }),
    },
  });
  const src = load("background.js");
  vm.runInContext(
    src.slice(
      src.indexOf("async function extractListingDetailsInPage"),
      src.indexOf("\nfunction listingIdFromUrl"),
    ),
    c,
  );
  const result = await c.extractListingDetailsInPage(false);
  assert.equal(result.incomplete, true);
  assert.equal(result.unreadableReason, "source_page_error");
  assert.equal(result.unavailable, undefined);
});

test("Facebook jewelry descriptions remain readable when the seller omitted Condition", async () => {
  const text =
    "8mm Blue Goldstone Bracelet\n$12\nDetails\nBeautiful natural blue goldstone bracelet.\nEagle, ID · Location is approximate\nSeller information";
  const block = { innerText: text, parentElement: null };
  const leaf = {
    children: [],
    childNodes: [{ nodeType: 3, textContent: "$12" }],
    textContent: "$12",
    parentElement: block,
  };
  const c = vm.createContext({
    document: {
      body: { innerText: text },
      querySelectorAll: () => [leaf],
      querySelector: () => null,
    },
    setTimeout,
    Date,
  });
  const src = load("background.js");
  vm.runInContext(
    src.slice(
      src.indexOf("async function extractListingDetailsInPage"),
      src.indexOf("\nfunction listingIdFromUrl"),
    ),
    c,
  );
  const r = await c.extractListingDetailsInPage(false);
  assert.equal(r.priceCents, 1200);
  assert.equal(r.description, "Beautiful natural blue goldstone bracelet.");
});

test("Whatnot positive quantities ending in zero are available; only an actual zero or explicit notice marks unavailable", () => {
  for (const quantity of ["1", "10", "20", "80", "100", "1,000", "0"]) {
    const product = {
      "@type": "Product",
      name: "Collector card",
      description: "A physical card, not a sold out status notice",
      offers: { price: 10 },
    };
    const text = `Collector card\n${quantity} Available • New\n$10.00 + shipping\n612\nSold\nProduct Details\nA description mentioning sold out\nMore from the Seller\n0 available`;
    const c = vm.createContext({
      document: {
        querySelector: () => ({ innerText: text }),
        body: { innerText: text },
        querySelectorAll: () => [{ textContent: JSON.stringify(product) }],
      },
    });
    vm.runInContext(load("whatnot.js"), c);
    const result = c.whatnotExtractListingInPage(false);
    if (quantity === "0") assert.equal(result.unavailable, true);
    else {
      assert.equal(result.unavailable, undefined);
      assert.equal(result.title, product.name);
      assert.equal(result.priceCents, 1000);
    }
  }
});
