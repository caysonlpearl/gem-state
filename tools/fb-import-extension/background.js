/**
 * GemList Facebook Marketplace import extension (service worker).
 *
 * Click the extension's icon while on a seller's Facebook Marketplace
 * profile page. It scrolls the listing grid, reads every listing's full
 * detail page (condition/description/photos), and copies GemList-ready
 * JSON to your clipboard to paste into the admin import tool.
 *
 * Why an extension instead of a plain bookmarklet: Facebook's lazy-loaded
 * listing grid ignores any script-driven scroll -- confirmed live that
 * neither direct scrollTop assignment nor dispatched scroll/wheel events
 * (trusted-looking or not) ever load more than the first page, while a
 * genuine mouse-wheel scroll does every time. Plain injected page JS has no
 * way to produce that; this extension's one privileged capability
 * (`chrome.debugger`, the same primitive tools like Puppeteer use for
 * page.mouse.wheel()) can.
 *
 * This still never stores, transmits, or has standing access to your
 * Facebook session -- it only runs when you click it, reads whatever your
 * own already-signed-in browser renders, and the one privileged action
 * (debugger attach) is visible to you via Chrome's own infobar each time
 * and is detached again immediately after scrolling. Nothing here runs on
 * a schedule unless you enable daily scans for Bluebird's own groups.
 */

const PROFILE_RE = /\/marketplace\/profile\//;

// Paced readers for KSL, Vinted and Whatnot (runKsl/kslRefresh, runVinted/
// vintedRefresh, runWhatnot/whatnotRefresh and their URL patterns).
// Guarded so tests can load this file outside a service worker.
if (typeof importScripts === "function") {
  importScripts(
    "paced-reader.js",
    "ksl.js",
    "vinted.js",
    "whatnot.js",
    "dealer.js",
    "profile-scan.js",
    "refresh-journal.js",
    "group-import.js",
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function exec(tabId, func, args) {
  const [injected] = await chrome.scripting.executeScript({
    target: { tabId },
    func,
    args: args || [],
  });
  return injected && injected.result;
}

function overlay(tabId, html) {
  updateImportRun({
    message: html
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 220),
  });
  return exec(
    tabId,
    (innerHtml) => {
      const ID = "gemlist-fb-import-overlay";
      let el = document.getElementById(ID);
      if (!el) {
        el = document.createElement("div");
        el.id = ID;
        el.style.cssText =
          "position:fixed;top:16px;right:16px;z-index:2147483647;width:300px;" +
          "background:#111;color:#fff;font:12px/1.5 -apple-system,BlinkMacSystemFont,sans-serif;" +
          "border-radius:10px;padding:14px;box-shadow:0 8px 30px rgba(0,0,0,.45)";
        document.body.appendChild(el);
      }
      el.innerHTML = innerHtml;
    },
    [html],
  );
}

async function collectFacebookSeller(tabId, onProgress) {
  const items = new Map();
  let previous;
  let sellerName;
  let stationary = 0;
  await chrome.debugger.attach({ tabId }, "1.3");
  try {
    for (let step = 0; step < 240; step++) {
      const page = await exec(tabId, collectListingsFromPage);
      if (!page || (previous && page.sourceProfileUrl !== previous.sourceProfileUrl))
        throw new Error("Facebook navigated away from the seller profile.");
      sellerName ||= page.sellerName;
      const size = items.size;
      for (const item of page.items) items.set(item.id, item);
      const position = page.scroll;
      stationary =
        items.size === size &&
        position.top === previous?.scroll.top &&
        position.height === previous?.scroll.height
          ? stationary + 1
          : 0;
      await onProgress?.(items.size);
      previous = page;
      // Facebook may recycle cards or pause several seconds at the bottom before it appends a page.
      if (page.explicitEnd || stationary >= 12) break;
      await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: position.x,
        y: position.y,
        deltaX: 0,
        deltaY: 700,
      });
      await sleep(850);
    }
  } finally {
    await chrome.debugger.detach({ tabId }).catch(() => {});
  }
  return { ...previous, sellerName, items: [...items.values()] };
}

function whatnotShopStatus(tabId) {
  return exec(tabId, () => {
    const expected =
      Number(
        (document.body.innerText.match(/Products\s*\((\d[\d,]*)\)/) || [])[1]?.replace(/,/g, ""),
      ) || 0;
    const selector = "a[href^='/listing/'], a[href*='whatnot.com/listing/']";
    const count = new Set(
      Array.from(document.querySelectorAll(selector))
        .filter((a) => !a.closest("header, nav, footer"))
        .map((a) => a.href.split("?")[0]),
    ).size;
    return {
      expected,
      count,
      y: window.scrollY,
      max: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
      width: window.innerWidth,
      height: window.innerHeight,
    };
  });
}

/** Whatnot's shop advances only after real wheel input reaches its lazy-load sentinel. */
async function autoScrollWhatnot(tabId, onProgress) {
  let status = await whatnotShopStatus(tabId);
  if (status.expected > 0 && status.count >= status.expected) return { ...status, complete: true };

  await chrome.debugger.attach({ tabId }, "1.3");
  let stagnantAtEnd = 0;
  try {
    for (let i = 0; i < 160; i++) {
      // At the end of the currently loaded page, move away and back so each
      // page of results gets a fresh trusted scroll event after it is appended.
      if (status.y >= status.max - 12) {
        await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
          type: "mouseWheel",
          x: Math.max(80, Math.min(400, status.width - 40)),
          y: Math.max(100, Math.min(400, status.height - 40)),
          deltaX: 0,
          deltaY: -500,
        });
        await sleep(150);
      }
      await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: Math.max(80, Math.min(400, status.width - 40)),
        y: Math.max(100, Math.min(400, status.height - 40)),
        deltaX: 0,
        deltaY: 700,
      });
      await sleep(850);

      const next = await whatnotShopStatus(tabId);
      if (next.count > status.count) stagnantAtEnd = 0;
      else if (next.y >= next.max - 12) stagnantAtEnd++;
      else stagnantAtEnd = 0;
      status = next;
      if (onProgress) await onProgress(status);

      if (status.expected > 0 && status.count >= status.expected)
        return { ...status, complete: true };
      if (stagnantAtEnd >= 5) break;
    }
  } finally {
    await chrome.debugger.detach({ tabId }).catch(() => {});
  }

  return {
    ...status,
    complete: status.expected > 0 ? status.count >= status.expected : stagnantAtEnd >= 5,
  };
}

// Runs inside the profile page. Facebook mixes unrelated recommendations
// into the same grid once you scroll past a seller's real listings, but
// tags them apart in the link itself (confirmed live): the seller's own
// items carry ref=marketplace_profile.
function collectListingsFromPage() {
  function isOwn(a) {
    return /[?&]ref=marketplace_profile\b/.test(a.getAttribute("href") || "");
  }
  function parseLink(a) {
    const label = a.getAttribute("aria-label") || "";
    const m = label.match(
      /^(.*), \$([\d,]+), (?:reduced from \$[\d,]+, )?([^,]+), ([A-Za-z]{2}), listing (\d+)$/,
    );
    if (!m) return null;
    const [, title, priceStr, city, state, id] = m;
    return {
      id,
      sourceUrl: `https://www.facebook.com/marketplace/item/${id}/`,
      title: title.trim(),
      priceCents: Math.round(parseFloat(priceStr.replace(/,/g, "")) * 100) || 0,
      city: city.trim(),
      state: state.trim().toUpperCase(),
    };
  }
  function findSellerName() {
    const ownLink = Array.from(document.querySelectorAll('a[href*="/marketplace/item/"]')).find(
      isOwn,
    );
    let node = ownLink || null;
    let listingsSection = null;
    while (node && node !== document.body) {
      if (/'s listings/i.test(node.textContent || "")) {
        listingsSection = node;
        break;
      }
      node = node.parentElement;
    }
    const scope =
      (listingsSection &&
        listingsSection.parentElement &&
        listingsSection.parentElement.parentElement) ||
      document.querySelector('[role="dialog"]') ||
      document.body;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    let best = null;
    let bestSize = 0;
    let n;
    while ((n = walker.nextNode())) {
      const text = n.textContent.trim();
      if (!text || text.length > 60) continue;
      const el = n.parentElement;
      if (!el) continue;
      const size = parseFloat(getComputedStyle(el).fontSize) || 0;
      if (size >= 20 && size > bestSize) {
        bestSize = size;
        best = text;
      }
    }
    return best;
  }
  const links = Array.from(document.querySelectorAll('a[href*="/marketplace/item/"]')).filter(
    isOwn,
  );
  const byId = new Map();
  for (const a of links) {
    const parsed = parseLink(a);
    if (parsed && !byId.has(parsed.id)) byId.set(parsed.id, parsed);
  }
  let pane = links[0]?.parentElement;
  while (pane && !/^(auto|scroll)$/.test(getComputedStyle(pane).overflowY))
    pane = pane.parentElement;
  const rect = pane?.getBoundingClientRect();
  const scroller = pane || document.scrollingElement;
  return {
    explicitEnd: /no more listings|has no listings/i.test((pane || document.body)?.innerText || ""),
    sellerName: findSellerName(),
    sourceProfileUrl: location.href.split("?")[0],
    items: Array.from(byId.values()),
    scroll: {
      x: Math.round(
        Math.max(
          1,
          Math.min(
            window.innerWidth - 2,
            rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
          ),
        ),
      ),
      y: Math.round(
        Math.max(
          1,
          Math.min(
            window.innerHeight - 2,
            rect ? rect.top + rect.height / 2 : window.innerHeight / 2,
          ),
        ),
      ),
      top: scroller?.scrollTop ?? 0,
      height: scroller?.scrollHeight ?? 0,
    },
  };
}

// Runs inside each listing's own detail tab. Returns null if the page
// never settles (caller keeps whatever card-level data it already had).
function inferCategory(title, description) {
  const fitness =
    /\b(?:treadmills?|nordic[ -]?track?|elliptical(?: trainer)?|exercise bike|rowing machine)\b/i;
  if (fitness.test(title ?? "")) return "outdoor-sporting";
  if (
    /\b(?:roof (?:cargo )?(?:box|rack)|truck(?: bed)? tool ?box|tool ?box for (?:a )?truck|(?:truck|car|suv|snow|trailer) tires?|tires?|tyres?|rims?)\b/i.test(
      title ?? "",
    ) &&
    !/\b(?:with|includes)\b.{0,45}\b(?:tires?|tyres?|rims?)\b/i.test(title ?? "")
  )
    return "auto-parts";
  if (title && description) {
    const primary = inferCategory(title, "");
    if (primary !== "general") return primary;
  }
  const text = `${title || ""} ${description || ""}`.toLowerCase();
  const matches = (pattern) => pattern.test(text);
  if (
    matches(
      /\b(industrial|forklift|heavy equipment|heavy machinery|cnc|lathe|milling machine|scissor lift|pallet jack)\b/,
    )
  )
    return "industrial";
  if (matches(/\b(car seat|stroller|crib|baby carrier)\b/)) return "baby-kids";
  if (matches(/\b(rv|camper|motorhome|fifth wheel|travel trailer)\b/)) return "rvs-campers";
  if (matches(/\b(bicycle|mountain bike|road bike)\b/)) return "outdoor-sporting";
  if (matches(/\b(?:pontoon|jon|jet|fishing|utility) boats?\b(?!\s+trailers?\b)|\b(?:powerboats?|outboard motors?)\b/))
    return "boats";
  if (
    matches(
      /\b(car parts?|auto parts?|brake|bumper|alternator|engine|transmission|tire|tyre|wheel|rim|catalytic converter)\b/,
    )
  )
    return "auto-parts";
  if (matches(/\b(trailer|utility trailer|cargo trailer|boat trailer|enclosed trailer)\b/))
    return "trailers";
  if (matches(/\b(rv|r\.v\.|camper|motorhome|fifth wheel|travel trailer)\b/)) return "rvs-campers";
  if (matches(/\b(atv|utv|side[- ]by[- ]side|dirt bike|snowmobile|jet ski|pwc|go[- ]kart)\b/))
    return "powersports";
  if (matches(/\b(motorcycle|motorbike|scooter|vespa)\b/)) return "motorcycles";
  if (
    matches(
      /\b(?:19|20)\d{2}\s+(?:toyota|ford|chevrolet|chevy|dodge|ram|honda|subaru|nissan|gmc|jeep|hyundai|kia|mazda|bmw|mercedes|audi|volkswagen|lexus|buick|cadillac|volvo|tesla)\b/,
    )
  )
    return "cars-trucks";
  if (
    matches(
      /\b(car|truck|suv|sedan|coupe|convertible|van|vehicle|automobile|hatchback|wagon|toyota pickup)\b/,
    )
  )
    return "cars-trucks";
  if (
    matches(
      /\b(smart ?watch|apple watch|galaxy watch|mechanical keyboard|gaming keyboard|computer keyboard|ring light|iphone|ipad|android|laptop|computer|desktop|television|tv|camera|headphones|earbuds|speaker|monitor|printer|gaming console|playstation|xbox|nintendo|electronics?)\b/,
    )
  )
    return "electronics";
  if (
    !/\b(doorbell|ring camera)\b/.test(text) &&
    matches(
      /\b(jewelry|jewellery|jewelry\s*&?\s*watches?|watch(?:es)?|rings?|necklace|bracelet|earrings?|pendant|brooch|anklet|tiara|gemstone|diamond|moissanite|sterling silver|(?:14|18|24)k\s*(?:gold)?|925\s+sterling)\b/,
    )
  )
    return "jewelry-watches";
  if (
    matches(
      /\b(stroller|crib|car seat|high chair|diaper|baby|toddler|kids?|children|playpen|nursery|lego|barbie)\b/,
    )
  )
    return "baby-kids";
  if (
    matches(
      /\b(book|books|novel|textbook|comic|magazine|vinyl|record|cd|dvd|blu[- ]?ray|video game)\b/,
    )
  )
    return "books-media";
  if (
    matches(
      /\b(collectible|trading card|sports card|coin collection|memorabilia|figurine|action figure)\b/,
    )
  )
    return "collectibles";
  if (
    matches(
      /\b(yarn|sewing|crochet|knitting|scrapbook|craft|hobby|model kit|art supplies|paint supplies)\b/,
    )
  )
    return "crafts-hobbies";
  if (
    matches(
      /\b(makeup|cosmetic|skincare|skin care|shampoo|conditioner|lotion|perfume|cologne|beauty|nail|hair extension)\b/,
    )
  )
    return "health-beauty";
  if (
    matches(
      /\b(dress|shirt|jeans|pants|shoes|boots|jacket|coat|purse|handbag|clothing|apparel|fashion|sunglasses)\b/,
    )
  )
    return "apparel-accessories";
  if (
    matches(
      /\b(guitar|drums?|piano|keyboard|violin|cello|trumpet|amplifier|microphone|music\s+instrument)\b/,
    )
  )
    return "musical-instruments";
  if (
    matches(
      /\b(office|business|commercial|point of sale|pos system|cash register|filing cabinet|warehouse|restaurant equipment)\b/,
    )
  )
    return "office-business";
  if (matches(/\b(ticket|tickets|concert|festival|event pass|sports game|season pass|theater)\b/))
    return "tickets-events";
  if (
    matches(
      /\b(power tool|hand tool|drill|saw|sander|welder|compressor|toolbox|tool set|generator)\b/,
    )
  )
    return "tools-equipment";
  if (
    matches(
      /\b(firearms?|rifles?|handguns?|pistols?|revolvers?|shotguns?|ammunition|ammo|holsters?)\b|\bgun\s+(safe|case|lock|vault|cabinet)\b/,
    )
  )
    return "firearms";
  if (
    matches(
      /\b(camping|tent|sleeping bag|fishing|tackle|hunting|rifle|bow|archery|golf|skis?|snowboard|kayak|canoe|bicycle|bike|fitness|exercise)\b/,
    )
  )
    return "outdoor-sporting";
  if (
    matches(
      /\b(tractor|tiller|harvester|livestock|chicken coop|chickens?|goat|horse|cow|hay|seed|seeds|plant nursery|greenhouse|farm equipment)\b/,
    )
  )
    return "farm-garden";
  if (
    matches(
      /\b(sofa|couch|dresser|nightstand|dining table|bookshelf|bed frame|mattress|furniture)\b/,
    )
  )
    return "furniture";
  if (
    matches(
      /\b(home decor|decor|candles?|kitchen|bathroom|lamp|lighting|curtain|rug|patio|grill|lawn|garden|houseplant|appliance|vacuum)\b/,
    )
  )
    return "home-garden";
  if (
    matches(
      /\b(dog|puppy|cat|kitten|bird|parrot|fish|reptile|hamster|rabbit|pet|kennel|aquarium)\b/,
    )
  )
    return "pets";
  if (matches(/\b(job|jobs|hiring|employment|career|work from home|position available)\b/))
    return "jobs";
  if (
    matches(
      /\b(service|services|repair|cleaning|landscaping|photography|tutoring|handyman|moving|plumbing|electrician|contractor)\b/,
    )
  )
    return "services";
  if (
    matches(
      /\b(home for sale|house for sale|apartment|condo|townhouse|property|real estate|rent|rental|room for rent|land for sale)\b/,
    )
  )
    return "other-real-estate";
  if (matches(/\b(antique|vintage)\b/)) return "collectibles";
  return "general";
}

async function extractListingDetailsInPage(withPhotos = true, groupPosters, restorePhotos = false) {
  const errorHeading = document.querySelector("h1");
  if (
    /^sorry, something went wrong[.!]?$/i.test(errorHeading?.innerText?.trim() || "") &&
    errorHeading.getClientRects().length > 0 &&
    /we['’]re working on getting this fixed as soon as we can/i.test(document.body?.innerText || "")
  ) {
    return { incomplete: true, unreadableReason: "source_page_error" };
  }
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  const vehicleHeading = /^About this vehicle[ \t]*$/im;
  const sellerDescription = /^Seller['’]s description[ \t]*$/im;
  function hasVehicleDetails(text) {
    return (
      vehicleHeading.test(text) &&
      sellerDescription.test(text) &&
      /Location is approximate/i.test(text)
    );
  }
  function findDetailsBlock() {
    const candidates = Array.from(document.querySelectorAll("*")).filter((el) =>
      (groupPosters
        ? /^(?:free|\$[\d,]+(?:\.\d{1,2})?(?:\s*\/\s*(?:month|mo|week|day))?)$/i
        : /^\$[\d,]+(?:\.\d{1,2})?(?:\s*\/\s*(?:month|mo|week|day))?$/i
      ).test(
        Array.from(el.childNodes || [])
          .filter((n) => n.nodeType === 3)
          .map((n) => n.textContent)
          .join("")
          .trim() || (el.children.length === 0 ? (el.textContent || "").trim() : ""),
      ),
    );
    for (const leaf of candidates) {
      let node = leaf;
      while (node) {
        const text = node.innerText || "";
        if (
          (/Condition/.test(text) && /Details/.test(text)) ||
          (/(?:Unit|Property) Details/i.test(text) && /Description/.test(text)) ||
          hasVehicleDetails(text) ||
          (/^Details$/m.test(text) && /Location is approximate/.test(text))
        )
          return node;
        node = node.parentElement;
      }
    }
    return null;
  }
  function conditionLineValue(block) {
    const lines = (block.innerText || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const inline = lines.find((line) => /^condition\s*:/i.test(line));
    if (inline) return inline.replace(/^condition\s*:\s*/i, "").trim();
    const idx = lines.findIndex((l) => /^condition\s*:?$/i.test(l));
    return idx >= 0 ? lines[idx + 1] : null;
  }

  let block = null;
  const start = Date.now();
  while (Date.now() - start < 15000) {
    block = findDetailsBlock();
    if (
      block &&
      (conditionLineValue(block) ||
        /(?:Unit|Property) Details/i.test(block.innerText) ||
        hasVehicleDetails(block.innerText) ||
        (/^Details$/m.test(block.innerText) && /Location is approximate/.test(block.innerText)))
    )
      break;
    await sleep(400);
  }
  if (!block) block = findDetailsBlock();
  if (!block) {
    // Only an explicit "gone" page counts as unavailable -- a page that is
    // merely slow or odd returns null, which callers treat as "unknown".
    return /isn.t available right now/i.test(document.body.innerText || "")
      ? { unavailable: true }
      : null;
  }

  const lines = (block.innerText || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const inlineCondition = lines.find((line) => /^condition\s*:/i.test(line));
  const conditionIdx = lines.findIndex((l) => /^condition\s*:?$/i.test(l));
  const conditionLineIdx =
    conditionIdx >= 0 ? conditionIdx : lines.findIndex((line) => /^condition\s*:/i.test(line));
  const condition = inlineCondition
    ? inlineCondition.replace(/^condition\s*:\s*/i, "").trim()
    : conditionIdx >= 0
      ? lines[conditionIdx + 1]
      : "";
  const locationIdx = lines.findIndex((l) => /Location is approximate/i.test(l));
  const vehicleDescriptionIdx = hasVehicleDetails(block.innerText)
    ? lines.findIndex((line) => sellerDescription.test(line))
    : -1;
  const descLines =
    vehicleDescriptionIdx >= 0
      ? lines.slice(
          vehicleDescriptionIdx + 1,
          locationIdx > vehicleDescriptionIdx ? locationIdx : lines.length,
        )
      : conditionLineIdx >= 0
        ? lines.slice(
            conditionLineIdx + (inlineCondition ? 1 : 2),
            locationIdx >= 0 ? locationIdx : lines.length,
          )
        : (() => {
            const propertyStart = lines.findIndex((l) => /^(?:Unit|Property) Details$/i.test(l));
            const detailsStart = lines.findIndex((l) => /^Details$/i.test(l));
            const start =
              propertyStart >= 0 ? propertyStart : detailsStart >= 0 ? detailsStart + 1 : -1;
            if (start < 0) return [];
            const stop = lines.findIndex(
              (l, i) =>
                i > start &&
                /^(?:Getting Around|Nearby Schools|Seller information|Seller details|See more)$/i.test(
                  l,
                ),
            );
            const end = stop < 0 ? lines.length : stop;
            return lines.slice(
              start,
              propertyStart < 0 && locationIdx >= start ? Math.min(end, locationIdx) : end,
            );
          })();
  const description = descLines.join("\n\n").trim();

  // A sold listing shows a standalone "Sold" badge at the top of this block
  // (confirmed live), with the title pushed to the line after it. Only the
  // header lines above "Details" are checked, so a description that happens
  // to contain the word "sold" can't trigger this. It's no longer for sale,
  // and Bluebird marks its copy sold rather than just taking it down.
  const detailsIdx = lines.findIndex((l) => l === "Details" || vehicleHeading.test(l));
  const headerLines = detailsIdx >= 0 ? lines.slice(0, detailsIdx) : lines.slice(0, 6);
  if (headerLines.some((l) => /^sold$/i.test(l))) return { unavailable: true, sold: true };
  if (headerLines.some((l) => /^(?:\$[\d,.]+\s+)?out of stock$/i.test(l)))
    return { unavailable: true };
  if (restorePhotos && headerLines.some((line) => /^(?:\$[\d,.]+\s+)?pending$/i.test(line)))
    return { unavailable: true };

  const sourceCategories = [
    ...(document
      .querySelector('[aria-label="Breadcrumb"]')
      ?.querySelectorAll('a[href*="/marketplace/category/"]') || []),
  ];
  const sourceSubcategory =
    sourceCategories
      .map((link) => link.textContent.trim())
      .filter(Boolean)
      .at(-1) || "";
  if (
    groupPosters &&
    (vehicleHeading.test(block.innerText) ||
      (!/\b(?:parts|accessories)\b/i.test(sourceSubcategory) &&
        sourceCategories.some((link) =>
          /^(?:vehicles|cars(?: (?:and|&) trucks)?|motorcycles?|powersports|atvs? (?:and|&) utvs?|trailers?|boats?(?: (?:and|&) watercraft)?|rvs?(?: (?:and|&) campers)?|campers?(?: (?:and|&) rvs?)?|(?:other|commercial) vehicles)$/i.test(
            link.textContent.trim(),
          ),
        )))
  ) {
    return { vehicleExcluded: true };
  }
  let groupDetails;
  if (groupPosters) {
    const seller = [...document.querySelectorAll('a[href*="/marketplace/profile/"]')].find(
      (link) => link.getClientRects().length && link.innerText.trim() === "Seller details",
    );
    const sellerId =
      seller && new URL(seller.href).pathname.match(/^\/marketplace\/profile\/(\d+)\/?$/)?.[1];
    if (!sellerId) return { incomplete: true, unreadableReason: "seller_profile_missing" };
    if (!groupPosters.includes(sellerId)) return { sellerMismatch: true };
    const priceIndex = lines.findIndex((line) =>
      /^(?:\$[\d,]+(?:\.\d{1,2})?(?:\s*\$[\d,.]+)?(?:\s*\/\s*(?:month|mo|week|day))?|free)$/i.test(
        line,
      ),
    );
    const price = lines[priceIndex];
    // Facebook's navigation can contain a heading before the listing. Use
    // the heading immediately associated with the price in the details block.
    const beforePrice = lines.slice(0, priceIndex).join("\n");
    const title = [...block.querySelectorAll('h1, [role="heading"][aria-level="1"]')]
      .filter((heading) => heading.getClientRects().length)
      .map((heading) => heading.innerText.trim())
      .findLast((label) => label && beforePrice.includes(label));
    if (!price || !title) return { incomplete: true, unreadableReason: "listing_title_missing" };
    const locationLine = lines.find((line) => /Location is approximate/i.test(line));
    const place = locationLine?.match(/^(.+?),\s*([a-z]{2})(?:\s+·|$)/i);
    const sellerName = [...document.querySelectorAll('a[href*="/marketplace/profile/"]')]
      .find(
        (link) =>
          link !== seller &&
          link.pathname === seller.pathname &&
          link.getClientRects().length &&
          link.innerText.trim(),
      )
      ?.innerText.trim();
    if (restorePhotos) {
      const itemHeading = [...block.querySelectorAll('h1, [role="heading"][aria-level="1"]')].find(
        (heading) => heading.getClientRects().length && heading.innerText.trim() === title,
      );
      let availability = null;
      for (
        let header = itemHeading?.parentElement, step = 0;
        header && step < 7;
        header = header.parentElement, step++
      ) {
        const headingCount = header.querySelectorAll('h1, [role="heading"][aria-level="1"]').length;
        const currentPath = document.location.pathname.replace(/\/$/, "");
        const unrelatedListing = [...header.querySelectorAll('a[href*="/marketplace/item/"]')].some(
          (link) => link.pathname.replace(/\/$/, "") !== currentPath,
        );
        if (headingCount !== 1 || unrelatedListing) break;
        const text = header.innerText || "";
        const titlePosition = text.indexOf(title);
        if (titlePosition < 0) continue;
        const label = text
          .slice(titlePosition + title.length)
          .split(/(?:^|\n)(?:Listed in|Details|About this vehicle|Seller information)\b/i)[0];
        if (/out of stock|\bsold\b|\bpending\b/i.test(label)) return { unavailable: true };
        if (/\bin stock\b/i.test(label)) availability = "in_stock";
      }
      if (!availability) return { incomplete: true, unreadableReason: "availability_unconfirmed" };
    }
    groupDetails = {
      title,
      priceCents: /^free$/i.test(price)
        ? 0
        : Math.round(Number(price.match(/^\$([\d,]+(?:\.\d{1,2})?)/)[1].replace(/,/g, "")) * 100),
      sourceProfileUrl: `https://www.facebook.com/marketplace/profile/${sellerId}/`,
      sellerName,
      city: place?.[1],
      state: place?.[2],
    };
  }
  if (!withPhotos) {
    const priceLine = lines.find((l) =>
      /^\$[\d,]+(?:\.\d{1,2})?(?:\s*\$[\d,.]+)?(?:\s*\/\s*(?:month|mo|week|day))?$/i.test(l),
    );
    if (!priceLine || !lines[0]) return null;
    return {
      title: lines[0],
      priceCents:
        Math.round(
          Number(priceLine.match(/^\$([\d,]+(?:\.\d{1,2})?)/)[1].replace(/,/g, "")) * 100,
        ) || 0,
      description,
      sourceSubcategory,
    };
  }

  const photoScope = block.closest?.('[role="dialog"]') || document;
  const itemId = (pathname) => (pathname || "").match(/^\/marketplace\/item\/(\d+)(?:\/|$)/)?.[1];
  const listingId = itemId(document.location?.pathname);
  const normalizedTitle = (value) =>
    value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const titleKey = normalizedTitle(groupDetails?.title || lines[0] || "");
  const productPhotoSelector = 'img[alt^="Product photo of " i]';

  function belongsToListing(element) {
    const link = element.closest?.('a[href*="/marketplace/item/"]');
    return !link || (listingId && itemId(link.pathname) === listingId);
  }
  function photoButtons() {
    return Array.from(photoScope.querySelectorAll("[aria-label]")).filter(
      (el) =>
        /^View photo \d+$/i.test(el.getAttribute("aria-label") || "") &&
        el.getClientRects().length &&
        belongsToListing(el),
    );
  }
  function photoSource(image) {
    return image && belongsToListing(image) ? image.currentSrc || image.src || "" : "";
  }
  function taggedPhoto(root) {
    for (const image of root.querySelectorAll(productPhotoSelector)) {
      const subject = (image.getAttribute("alt") || "").replace(/^Product photo of /i, "");
      if (titleKey && normalizedTitle(subject) === titleKey && image.getClientRects().length) {
        const url = photoSource(image);
        if (url) return url;
      }
    }
    return "";
  }
  function largestCarouselPhoto(root) {
    let best = "";
    let bestArea = 0;
    for (const img of root.querySelectorAll("img")) {
      // A photo explicitly tagged for some product belongs only to that product.
      if (/^Product photo of /i.test(img.getAttribute?.("alt") || "")) continue;
      const rect = img.getBoundingClientRect();
      const area = rect.width * rect.height;
      const url = photoSource(img);
      if (url && rect.width > 160 && rect.height > 160 && area > bestArea) {
        bestArea = area;
        best = url;
      }
    }
    return best;
  }
  function galleryPhoto(button) {
    // Stop before reaching the details pane or a section with another listing.
    for (
      let root = button.parentElement;
      root && root !== document.body;
      root = root.parentElement
    ) {
      if (root.contains(block) || root === photoScope) break;
      if (
        Array.from(root.querySelectorAll('a[href*="/marketplace/item/"]')).some(
          (link) => itemId(link.pathname) !== listingId,
        )
      )
        break;
      const url = taggedPhoto(root) || largestCarouselPhoto(root);
      if (url) return url;
    }
    return "";
  }
  function singlePhoto() {
    const tagged = taggedPhoto(photoScope);
    if (tagged) return tagged;
    const canonical = document.querySelector('meta[property="og:url"]')?.content;
    const preview = document.querySelector('meta[property="og:image"]')?.content;
    if (!listingId || !canonical || !preview) return "";
    try {
      const url = new URL(canonical, document.location.href);
      if (url.origin !== document.location.origin || itemId(url.pathname) !== listingId) return "";
    } catch {
      return "";
    }
    // The matching Marketplace permalink must advertise this image, and the
    // image must also be present in the rendered listing itself.
    return Array.from(photoScope.querySelectorAll("img")).some(
      (image) =>
        image.getBoundingClientRect().width > 160 &&
        image.getBoundingClientRect().height > 160 &&
        photoSource(image) === preview &&
        !/^Product photo of /i.test(image.getAttribute("alt") || ""),
    )
      ? preview
      : "";
  }
  const buttons = photoButtons();
  const photoUrls = new Set();
  if (!buttons.length) {
    let url = singlePhoto();
    const photoStart = Date.now();
    while (!url && Date.now() - photoStart < 9000) {
      await sleep(300);
      url = singlePhoto();
    }
    if (url) photoUrls.add(url);
  } else {
    let previous = "";
    // A video can occupy slot one. Use the actual photo controls rather than
    // assuming the photo buttons are numbered consecutively from one.
    const labels = buttons.map((button) => button.getAttribute("aria-label"));
    for (const label of labels) {
      if (photoUrls.size >= 8) break;
      const btn = photoButtons().find((el) => el.getAttribute("aria-label") === label);
      if (!btn) continue;
      btn.click();
      let url = galleryPhoto(btn);
      const clickStart = Date.now();
      while ((!url || url === previous) && Date.now() - clickStart < 8000) {
        await sleep(250);
        const current = photoButtons().find((el) => el.getAttribute("aria-label") === label);
        url = current ? galleryPhoto(current) : "";
      }
      if (!url && !photoUrls.size) break;
      if (url) {
        photoUrls.add(url);
        previous = url;
      }
    }
  }

  if (groupDetails && !photoUrls.size)
    return { ...groupDetails, incomplete: true, unreadableReason: "photos_missing" };

  function mapCondition(raw) {
    const t = (raw || "").toLowerCase();
    if (t.includes("like new") || t.includes("excellent")) return "used_excellent";
    if (t.includes("used")) return "used_good";
    if (t.includes("new")) return /with\s*tags?/.test(t) ? "new_with_tags" : "new_without_tags";
    return "used_good";
  }

  return {
    ...groupDetails,
    condition: mapCondition(condition),
    sourceSubcategory,
    description,
    photoUrls: [...photoUrls],
  };
}

function listingIdFromUrl(url) {
  const m = (url || "").match(/\/marketplace\/item\/(\d+)/);
  return m ? m[1] : null;
}

// Worker tabs get reused across navigations (chrome.tabs.update, not a
// fresh chrome.tabs.create each time) to keep the concurrent pool small,
// which reintroduces the same stale-read race the bookmarklet hit: a
// tab's PREVIOUS page can still report status "complete" for a beat after
// a new navigation starts. Confirming the tab's own URL matches the
// listing we just navigated to -- not just "complete" -- is what the
// bookmarklet's fix for that race relies on too.
function waitForTabReady(tabId, expectedUrl, timeoutMs) {
  const expectedId = listingIdFromUrl(expectedUrl);
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(finish, timeoutMs || 20000);
    function check() {
      if (settled) return;
      chrome.tabs.get(tabId, (t) => {
        if (settled || !t) return;
        const currentId = listingIdFromUrl(t.url);
        if (t.status === "complete" && (!expectedId || currentId === expectedId)) finish();
      });
    }
    function listener(id, info) {
      if (id === tabId && info.status === "complete") check();
    }
    function finish() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }
    chrome.tabs.onUpdated.addListener(listener);
    check();
  });
}

// Each worker gets its own small popup window rather than a background
// tab in the shared window: a window's single active tab counts as
// "visible" to Chrome's own throttling regardless of whether the window
// itself has OS focus, so several of these can run genuinely concurrently
// without hitting the background-tab throttling that caused missing
// photos before. `focused: false` keeps them from stealing your attention
// while they work.
async function runWorker(queue, onItemDone, withPhotos = true) {
  const win = await chrome.windows.create({
    url: "about:blank",
    focused: false,
    type: "popup",
    width: 900,
    height: 1000,
  });
  const tabId = win.tabs[0].id;
  trackImportReader(tabId, true);
  try {
    while (queue.length) {
      const item = queue.shift();
      try {
        await chrome.tabs.update(tabId, { url: item.sourceUrl });
        await waitForTabReady(tabId, item.sourceUrl, 20000);
        const details = await exec(tabId, extractListingDetailsInPage, [withPhotos]);
        if (details) Object.assign(item, details);
      } catch {
        // Leave this item with whatever card-level data it already has.
      }
      onItemDone();
    }
  } finally {
    trackImportReader(tabId, false);
    await chrome.windows.remove(win.id).catch(() => {});
  }
}

// 4 concurrent workers caused real, repeated misses (wrong photos, then
// missing photos) under resource contention -- both traced back to the
// same cause: a real hero photo taking longer to finish loading than
// expected while several tabs compete for network/CPU at once. 2 is a
// deliberate trade of some speed for reliability.
const DETAIL_FETCH_CONCURRENCY = 2;

async function fetchAllDetails(items, tabId, sellerName) {
  const queue = items.slice();
  const total = queue.length;
  let done = 0;
  const onItemDone = () => {
    done += 1;
    overlay(
      tabId,
      `<strong>GemList import</strong>
       <div style="margin-top:6px">${sellerName ? "Seller: " + sellerName + "<br/>" : ""}${total} listing(s) found.</div>
       <div style="margin-top:6px">Fetching details… ${done}/${total}</div>`,
    );
  };
  const workerCount = Math.min(DETAIL_FETCH_CONCURRENCY, queue.length) || 1;
  await Promise.all(Array.from({ length: workerCount }, () => runWorker(queue, onItemDone)));
}

// Hands the finished batch to the open GemList admin import page, which
// stages it on its own -- GemList's page, not Facebook's, so none of the
// Facebook-side caution applies here. Returns false if that page isn't
// open (the clipboard copy is the fallback).
const ADMIN_PAGE_PATTERNS = [
  "https://onbluebird.com/admin/fb-import*",
  "https://www.onbluebird.com/admin/fb-import*",
  "https://gem-state.lovable.app/admin/fb-import*",
  "https://gemstateclassifieds.lovable.app/admin/fb-import*",
];

async function handoffToAdmin(json) {
  const tabs = await chrome.tabs.query({ url: ADMIN_PAGE_PATTERNS });
  if (!tabs.length) return false;
  const adminTab = tabs[0];
  await chrome.tabs.update(adminTab.id, { active: true });
  await chrome.windows.update(adminTab.windowId, { focused: true }).catch(() => {});
  for (let attempt = 0; attempt < 3; attempt++) {
    const received = await exec(
      adminTab.id,
      async (text) => {
        if (!document.querySelector("textarea")) return false;
        const requestId = crypto.randomUUID();
        return new Promise((resolve) => {
          const timer = setTimeout(() => finish(false), 2500);
          function finish(value) {
            clearTimeout(timer);
            window.removeEventListener("message", acknowledge);
            resolve(value);
          }
          function acknowledge(event) {
            if (
              event.source === window &&
              event.origin === window.location.origin &&
              event.data?.type === "gemlist-fb-import-received" &&
              event.data.requestId === requestId
            )
              finish(true);
          }
          window.addEventListener("message", acknowledge);
          window.postMessage(
            { type: "gemlist-fb-import", text, requestId },
            window.location.origin,
          );
        });
      },
      [json],
    ).catch(() => false);
    if (received) return true;
    await sleep(1000);
  }
  return false;
}

const LISTING_URL_RE = /^https:\/\/www\.facebook\.com\/marketplace\/item\/\d+/;

// Re-reads price and description for listings that are already imported.
// Started by the admin clicking Refresh on the GemList page; no profile
// scrolling and no debugger needed since the listing URLs are already known.
function readerForSource(sourceUrl) {
  if (LISTING_URL_RE.test(sourceUrl))
    return {
      siteName: "Facebook",
      extract: extractListingDetailsInPage,
      idOf: listingIdFromUrl,
      settleMs: 500,
    };
  if (KSL_LISTING_RE.test(sourceUrl))
    return { siteName: "KSL", extract: kslExtractListingInPage, idOf: kslListingId, settleMs: 500 };
  if (VINTED_ITEM_RE.test(sourceUrl))
    return {
      siteName: "Vinted",
      extract: vintedExtractItemInPage,
      idOf: vintedItemId,
      settleMs: 1800,
    };
  if (WHATNOT_LISTING_RE.test(sourceUrl))
    return {
      siteName: "Whatnot",
      extract: whatnotExtractListingInPage,
      idOf: whatnotListingId,
      settleMs: 2000,
    };
  const dealer = supportedDealerCatalog(sourceUrl);
  if (dealer && dealerListingId(sourceUrl))
    return {
      siteName: dealer.name,
      extract: dealerExtractListingInPage,
      idOf: (value) => dealerListingId(value, dealer.sourceProfileUrl),
      settleMs: 500,
    };
  return null;
}

/** Grouped counts by source site and reason code only -- no listing text,
 * URLs, or page content leave the extension in diagnostics. */
function refreshUnreadableReasons(unique, jobs) {
  const counts = new Map();
  const add = (site, reason) => {
    const key = `${site}|${reason}`;
    counts.set(key, { site, reason, count: (counts.get(key)?.count || 0) + 1 });
  };
  const jobUrls = new Set(jobs.map((job) => job.item.sourceUrl));
  for (const url of unique) if (!jobUrls.has(url)) add("Unknown site", "unsupported_url");
  for (const { item, siteName } of jobs) {
    if (item.unreadable) add(siteName, item.unreadableReason || "read_failed");
    else if (item.priceUnknown) add(siteName, "price_or_details_missing");
  }
  return [...counts.values()];
}

async function refreshListings(adminTabId, requestId, targets, restorePhotos = false) {
  const send = (payload) => {
    recordImportProgress(payload);
    return chrome.tabs
      .sendMessage(adminTabId, { type: "gemlist-ext-event", payload })
      .catch(() => {});
  };
  const unique = [
    ...new Set((Array.isArray(targets) ? targets : []).map((t) => String(t?.sourceUrl || ""))),
  ];
  const recoverySellerIds = new Map(
    (Array.isArray(targets) ? targets : []).map((target) => [
      target?.sourceUrl,
      /^https:\/\/www\.facebook\.com\/marketplace\/profile\/(\d+)\/$/.exec(
        target?.sourceProfileUrl || "",
      )?.[1],
    ]),
  );
  const jobs = unique.flatMap((sourceUrl) => {
    const reader = readerForSource(sourceUrl);
    const sellerId = recoverySellerIds.get(sourceUrl);
    if (restorePhotos && (reader?.siteName !== "Facebook" || !sellerId)) return [];
    return reader
      ? [
          {
            item: { sourceUrl },
            ...reader,
            withPhotos: restorePhotos,
            ...(restorePhotos
              ? { extractArgs: [[sellerId], true], sourceAccessCheck: facebookGroupAccessIssue }
              : {}),
            notify: (message) =>
              send({
                type: "gemlist-fb-refresh-progress",
                requestId,
                done,
                total: unique.length,
                message,
              }),
          },
        ]
      : [];
  });
  if (!jobs.length)
    throw new Error("These source URLs are not supported. Reload the updated extension and retry.");
  let done = unique.length - jobs.length;
  await readListingJobs(jobs, {
    onItemDone: () =>
      send({ type: "gemlist-fb-refresh-progress", requestId, done: ++done, total: unique.length }),
  });
  const results = jobs
    .filter(({ item }) => !item.unreadable && !item.priceUnknown)
    .map(({ item, siteName }) => ({
      sourceUrl: item.sourceUrl,
      title: item.title
        ? siteName === "KSL"
          ? kslCleanTitle(item.title, item.city)
          : item.title
        : undefined,
      priceCents: item.priceCents,
      description: item.description,
      subcategory:
        item.kslSubCategory ||
        item.vintedCategories?.at(-1) ||
        item.dealerCategory ||
        item.sourceSubcategory ||
        "",
      unavailable: item.unavailable === true,
      sold: item.sold === true,
      ...(restorePhotos ? { photoUrls: item.photoUrls ?? [] } : {}),
    }));
  send({
    type: "gemlist-fb-refresh-result",
    requestId,
    results,
    unreadable: unique.length - results.length,
    unreadableReasons: refreshUnreadableReasons(unique, jobs),
  });
}

let importInProgress = false;
let activeImportRun = null;
let importVerification = null;
const importReaderTabs = new Set();
let importKeepAlive;

function beginImportRun(ownerTabId, label, requestId = null) {
  importInProgress = true;
  importReaderTabs.clear();
  // Manifest V3 can suspend the worker during a quiet navigation or scan.
  // Keep it awake only while an operator-started import is doing work.
  if (typeof setInterval === "function" && chrome.runtime.getPlatformInfo) {
    importKeepAlive = setInterval(() => {
      chrome.runtime.getPlatformInfo().catch(() => {});
      if (requestId)
        sendImportEvent(ownerTabId, { type: "gemlist-fb-refresh-heartbeat", requestId });
    }, 20000);
  }
  activeImportRun = {
    ownerTabId,
    requestId,
    label,
    startedAt: Date.now(),
    message: "Starting…",
    done: null,
    total: null,
  };
}
function updateImportRun(update) {
  if (activeImportRun) Object.assign(activeImportRun, update);
}
function finishImportRun() {
  if (importKeepAlive != null) clearInterval(importKeepAlive);
  importKeepAlive = undefined;
  importInProgress = false;
  activeImportRun = null;
  importVerification = null;
  importReaderTabs.clear();
}
function trackImportReader(tabId, open) {
  if (!activeImportRun) return;
  if (open) importReaderTabs.add(tabId);
  else importReaderTabs.delete(tabId);
}
function recordImportProgress(payload) {
  if (payload.type !== "gemlist-fb-refresh-progress") return;
  updateImportRun({
    ...(payload.sourceProfileUrl ? { sourceProfileUrl: payload.sourceProfileUrl } : {}),
    message:
      typeof payload.message === "string"
        ? payload.message.slice(0, 220)
        : "Reading listing details…",
    done: Number.isFinite(payload.done) ? payload.done : null,
    total: Number.isFinite(payload.total) ? payload.total : null,
  });
}
function setImportVerification(tabId, siteName) {
  if (!activeImportRun) return;
  if (siteName) importVerification = { tabId, siteName };
  else if (importVerification?.tabId === tabId) importVerification = null;
}
function importRunStatus() {
  if (!activeImportRun) return null;
  const { ownerTabId, ...status } = activeImportRun;
  if (importVerification)
    status.message = `${importVerification.siteName} asked for human verification. Use Show running importer to open the check.`;
  return status;
}
async function showImportRun() {
  if (!activeImportRun) return false;
  // Focus existing windows only. Never launch another scan or reopen a closed source.
  const tabs = new Set([
    importVerification?.tabId,
    ...importReaderTabs,
    activeImportRun.ownerTabId,
  ]);
  for (const tabId of tabs) {
    if (tabId == null) continue;
    try {
      const tab = await chrome.tabs.get(tabId);
      await chrome.tabs.update(tabId, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      return true;
    } catch {
      /* A reader may close between the status check and the click. */
    }
  }
  return false;
}
function trustedImportPage(sender) {
  try {
    const url = new URL(sender.url || sender.tab?.url);
    return (
      url.protocol === "https:" &&
      [
        "onbluebird.com",
        "www.onbluebird.com",
        "gem-state.lovable.app",
        "gemstateclassifieds.lovable.app",
      ].includes(url.hostname)
    );
  } catch {
    return false;
  }
}

function sendImportEvent(tabId, payload) {
  return chrome.tabs.sendMessage(tabId, { type: "gemlist-ext-event", payload }).catch(() => {});
}

function refreshPageOrigin(sender) {
  if (!trustedImportPage(sender) || (sender.frameId != null && sender.frameId !== 0)) return null;
  try {
    const source = new URL(sender.url || sender.tab?.url);
    // Client-side routing can change the tab URL without replacing the
    // document that originally loaded the content script.
    const tab = new URL(sender.tab?.url || source);
    return source.origin === tab.origin && /^\/admin\/fb-import\/?$/.test(tab.pathname)
      ? tab.origin
      : null;
  } catch {
    return null;
  }
}

async function runSellerRefresh(tabId, origin, message) {
  const { profiles, requestId, streamReports } = message;
  const last = {
    requestId,
    phase: "running",
    startedAt: Date.now(),
    done: 0,
    total: profiles.length,
    incomplete: 0,
    readIssues: [],
  };
  await refreshJournal(origin, (journal) => {
    journal.last = last;
  });
  try {
    await refreshSellerProfiles(tabId, requestId, profiles, {
      streamReports,
      async saveReport(report) {
        last.done++;
        if (!report.scan.complete || report.scan.challenged) last.incomplete++;
        if (report.scan.unreadable || report.sourceIssue) {
          last.readIssues.push({
            sourceProfileUrl: report.sourceProfileUrl,
            unreadable: report.scan.unreadable,
            unreadableReasons: report.unreadableReasons,
            sourceIssue: report.sourceIssue,
          });
        }
        await refreshJournal(origin, (journal) => {
          journal.last = { ...journal.last, ...last };
          if (!report.results.length) return;
          journal.pending = journal.pending.filter(
            (entry) => entry.report.sourceProfileUrl !== report.sourceProfileUrl,
          );
          journal.pending.push({ requestId, report });
        });
      },
    });
    last.phase = last.incomplete ? "partial" : "completed";
  } catch (error) {
    last.phase = "failed";
    last.message = "The seller scan stopped early.";
    throw error;
  } finally {
    await refreshJournal(origin, (journal) => {
      journal.last = { ...journal.last, ...last };
    });
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!message || message.type !== "refresh" || !sender.tab?.id) return;
  const origin = refreshPageOrigin(sender);
  if (!origin) {
    respond({ error: "Open the Bluebird seller import page directly and try again." });
    return;
  }
  const restorePhotos = message.restorePhotos === true;
  if (
    restorePhotos &&
    (new URL(sender.tab.url).searchParams.get("restore") !== "photos" ||
      message.profiles ||
      !Array.isArray(message.targets) ||
      message.targets.length > 75)
  ) {
    respond({ error: "Open the Facebook photo recovery page and select up to 75 held listings." });
    return;
  }
  const sendError = (error) =>
    sendImportEvent(sender.tab.id, {
      type: "gemlist-fb-refresh-result",
      requestId: message.requestId,
      results: [],
      error,
    });
  if (importInProgress) {
    const error = "An import or refresh is already running. Let it finish before starting another.";
    respond({ error });
    return;
  }
  beginImportRun(
    sender.tab.id,
    message.profiles ? "Seller refresh" : "Listing refresh",
    message.requestId,
  );
  respond({ accepted: true });
  (message.profiles
    ? runSellerRefresh(sender.tab.id, origin, message)
    : refreshListings(sender.tab.id, message.requestId, message.targets, restorePhotos)
  )
    .catch((error) =>
      sendError(String(error?.message || "Refresh failed. Reload the extension and retry.")),
    )
    .finally(finishImportRun);
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    !message ||
    !["import-status", "show-import", "import-report", "import-saved"].includes(message.type)
  )
    return;
  if (!sender.tab?.id || !trustedImportPage(sender)) return;
  const origin = refreshPageOrigin(sender);
  if (message.type === "import-status") {
    if (!origin || typeof refreshJournalStatus !== "function") {
      respond({ run: importRunStatus() });
      return;
    }
    refreshJournalStatus(origin).then(
      (journal) => respond({ run: importRunStatus(), ...journal }),
      () => respond({ run: importRunStatus(), journalError: true }),
    );
    return true;
  }
  if (message.type === "show-import") {
    showImportRun().then((shown) => respond({ shown, run: importRunStatus() }));
    return true;
  }
  if (!origin) return;
  const matchesReport = ({ requestId, report }) =>
    requestId === message.requestId && report.sourceProfileUrl === message.sourceProfileUrl;
  const operation =
    message.type === "import-report"
      ? refreshJournal(origin).then(({ pending }) => ({
          report: pending.find(matchesReport)?.report ?? null,
        }))
      : refreshJournal(origin, (journal) => {
          const entry = journal.pending.find(matchesReport);
          if (!entry) return;
          journal.pending = journal.pending.filter((pending) => pending !== entry);
          if (journal.last?.requestId === entry.requestId) {
            for (const field of ["staged", "updated"]) {
              if (Number.isSafeInteger(message[field]) && message[field] >= 0)
                journal.last[field] = (journal.last[field] ?? 0) + message[field];
            }
          }
        }).then(() => ({ saved: true }));
  operation.then(respond, () => respond({ journalError: true }));
  return true;
});

async function run(tabId) {
  await overlay(
    tabId,
    "<strong>GemList import</strong><div style='margin-top:6px'>Scrolling to load every listing…</div>",
  );
  const { sellerName, sourceProfileUrl, items } = await collectFacebookSeller(tabId, (count) =>
    overlay(
      tabId,
      `<strong>GemList import</strong><div style="margin-top:6px">Scrolling… ${count} found</div>`,
    ),
  );
  if (!items.length) {
    await overlay(
      tabId,
      "<strong>GemList import</strong><div style='margin-top:6px'>No listings found on this page.</div>",
    );
    return;
  }

  await overlay(
    tabId,
    `<strong>GemList import</strong>
     <div style="margin-top:6px">${sellerName ? "Seller: " + sellerName + "<br/>" : ""}${items.length} listing(s) found.</div>
     <div style="margin-top:6px">Fetching details… 0/${items.length}</div>`,
  );
  await fetchAllDetails(items, tabId, sellerName);

  const payload = {
    sourceProfileUrl,
    sellerName: sellerName || undefined,
    items: items.map((item) => ({
      sourceUrl: item.sourceUrl,
      title: item.title,
      description: item.description || "",
      priceCents: item.priceCents,
      condition: item.condition || "used_good",
      categorySlug: inferCategory(item.title, item.description),
      subcategory: item.sourceSubcategory || "",
      city: item.city || "",
      state: item.state || "",
      photoUrls: item.photoUrls || [],
    })),
  };
  await deliverImport(
    tabId,
    (body) =>
      overlay(
        tabId,
        `<strong>Bluebird import · Facebook</strong><div style="margin-top:6px">${body}</div>`,
      ),
    "",
    payload,
    [],
  );
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  if (importInProgress) {
    await overlay(
      tab.id,
      "<strong>Bluebird import</strong><div>An import or refresh is already running. Let it finish first.</div>",
    );
    return;
  }
  const dealer = tab.url && supportedDealerCatalog(tab.url);
  const paced = tab.url
    ? KSL_MEMBER_RE.test(tab.url)
      ? ["KSL", () => runKsl(tab.id)]
      : VINTED_MEMBER_RE.test(tab.url)
        ? ["Vinted", () => runVinted(tab.id)]
        : WHATNOT_USER_RE.test(tab.url)
          ? ["Whatnot", () => runWhatnot(tab.id, tab.url)]
          : dealer && (new URL(tab.url).pathname === "/inventory/" || isDealerCatalogHome(tab.url))
            ? [dealer.name, () => runDealer(tab.id, dealer)]
            : null
    : null;
  if (paced) {
    beginImportRun(tab.id, `${paced[0]} import`);
    try {
      await paced[1]();
    } catch (e) {
      await overlay(
        tab.id,
        `<strong>Bluebird import · ${paced[0]}</strong><div style="margin-top:6px;color:#f87171">Failed: ${String((e && e.message) || e)}</div>`,
      );
    } finally {
      finishImportRun();
    }
    return;
  }
  if (!tab.url || !PROFILE_RE.test(tab.url)) {
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () =>
        alert(
          "Open the seller's Facebook Marketplace profile, KSL listings page (classifieds.ksl.com/search/member/...), Vinted profile (vinted.com/member/...) or Whatnot profile (whatnot.com/user/...), or a supported dealer inventory page first, then click this extension's icon.",
        ),
    });
    return;
  }
  beginImportRun(tab.id, "Facebook seller import");
  try {
    await run(tab.id);
  } catch (e) {
    await overlay(
      tab.id,
      `<strong>GemList import</strong><div style="margin-top:6px;color:#f87171">Failed: ${String((e && e.message) || e)}</div>`,
    );
  } finally {
    finishImportRun();
  }
});
