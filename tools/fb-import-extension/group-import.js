// The three groups covered by Bluebird's listing repost rules.
const BLUEBIRD_IMPORT_GROUPS = ["197750413694400", "411251512316609", "159795574202176"];
const GROUP_IMPORT_ALARM = "bluebird-group-import";
const GROUP_LISTING_LIMIT = 50;
const GROUP_FEED_SCAN_TIMEOUT_MS = 5 * 60_000;
const GROUP_FEED_STALL_TIMEOUT_MS = 20_000;

function groupImportClock(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Boise",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

// Only rendered posts in the feed. Member lists, highlights, comments and
// recommendations are outside these card boundaries.
function readFacebookGroupPage(groupId, action = "read") {
  const visible = (node) =>
    node.getClientRects().length && getComputedStyle(node).visibility === "visible";
  const path = location.pathname.replace(/\/$/, "");
  if (location.hostname !== "www.facebook.com" || path !== `/groups/${groupId}`)
    return { issue: "access" };
  const feed = document.querySelector('[role="feed"]');
  if (!feed) return null;
  const heading = [...feed.querySelectorAll('h2, [role="heading"]')].find((node) =>
    node.parentElement?.parentElement
      ?.closest('[role="button"], button')
      ?.innerText?.includes("sort group feed by"),
  );
  const sortButton = [...feed.querySelectorAll('[role="button"], button')].find(
    (button) =>
      button.innerText?.trim().startsWith("sort group feed by") && button.getClientRects().length,
  );
  if (action === "open-sort") {
    sortButton?.click();
    return Boolean(sortButton);
  }
  if (action === "new-posts") {
    const sort = [...document.querySelectorAll('[role="menuitemradio"]')].find(
      (node) => /^New posts\b/i.test(node.innerText) && node.getClientRects().length,
    );
    sort?.click();
    return Boolean(sort);
  }
  // The scroll surface can be the document or a feed column inside it.
  // Use the same surface for moving down and measuring whether it moved.
  let scrollArea = feed;
  while (
    scrollArea &&
    !(
      scrollArea.clientHeight > 0 &&
      scrollArea.scrollHeight > scrollArea.clientHeight &&
      /^(auto|scroll|overlay)$/.test(getComputedStyle(scrollArea).overflowY)
    )
  ) {
    scrollArea = scrollArea.parentElement;
  }
  const scrollHeight = scrollArea?.clientHeight || innerHeight;
  if (action === "scroll") {
    (scrollArea || window).scrollBy(0, Math.round(scrollHeight * 0.8));
    return true;
  }
  const posts = [];
  const actionSelector = '[aria-label^="Actions for this post"]';
  for (const menu of feed.querySelectorAll(actionSelector)) {
    if (!visible(menu)) continue;
    let card = menu;
    while (
      card.parentElement &&
      card.parentElement !== feed &&
      card.parentElement.querySelectorAll(actionSelector).length === 1
    ) {
      card = card.parentElement;
    }
    // The first menu's surrounding header identifies the person who posted.
    // Commenters and shared authors are never used for identity.
    let header = menu.parentElement;
    while (header && header !== card && !header.querySelector('a[href*="/user/"]')) {
      header = header.parentElement;
    }
    const author = [...(header?.querySelectorAll('a[href*="/user/"]') || [])]
      .map(
        (link) =>
          new URL(link.href).pathname.match(new RegExp(`^/groups/${groupId}/user/(\\d+)/?$`))?.[1],
      )
      .find(Boolean);
    const listings = new Set();
    for (const link of card.querySelectorAll(
      'a[href*="/commerce/listing/"], a[href*="/marketplace/item/"]',
    )) {
      if (!visible(link) || link.closest('[aria-label^="Comment by"]')) continue;
      const url = new URL(link.href);
      const id =
        url.hostname === "www.facebook.com" &&
        url.pathname.match(/^\/(?:commerce\/listing|marketplace\/item)\/(\d+)\/?$/)?.[1];
      if (id) listings.add(id);
    }
    if (listings.size) posts.push({ author, listings: [...listings] });
  }
  const sortLabel = heading?.innerText || sortButton?.innerText;
  return {
    sorted: sortLabel ? /New posts/i.test(sortLabel) : null,
    sorting: Boolean(sortButton?.matches(':disabled, [aria-disabled="true"]')),
    y: scrollArea?.scrollTop ?? window.scrollY,
    height: (scrollArea || document.scrollingElement)?.scrollHeight,
    end: /^(?:no more posts|you['’]re all caught up)[.!]?$/im.test(feed.innerText || ""),
    posts,
  };
}

function facebookTemporaryBlockInPage() {
  const heading = document.querySelector('h1, [role="heading"][aria-level="1"]')?.innerText || "";
  return [document.title, heading].some((text) =>
    /^(?:you(?:'|’)re|you(?:'|’)ve been|you are) temporarily blocked\b/i.test(text.trim()),
  );
}

async function facebookGroupAccessIssue(tabId) {
  const rateLimited = await exec(tabId, readerAccessRestriction).catch(() => null);
  if (rateLimited || (await exec(tabId, facebookTemporaryBlockInPage).catch(() => false)))
    return "rate_limited";
  const current = await chrome.tabs.get(tabId);
  if (
    /^https:\/\/www\.facebook\.com\/(?:checkpoint|login)(?:[/?]|$)/.test(current.url || "") ||
    (await exec(tabId, isBotCheckPage).catch(() => false))
  )
    return "verification";
  return null;
}

async function scanFacebookGroup(tabId, groupId, excluded, inspectListings) {
  const url = `https://www.facebook.com/groups/${groupId}/`;
  await chrome.tabs.update(tabId, { url });
  const ready = await waitForPage(
    tabId,
    (current) => current?.split("?")[0] === url,
    25000,
    500,
    true,
  );
  let page;
  for (let n = 0; ready && n < 10 && !page; n++) {
    page = await exec(tabId, readFacebookGroupPage, [groupId]);
    if (!page) await sleep(600);
  }
  const access = await facebookGroupAccessIssue(tabId);
  if (!page || page.issue || access) {
    return { complete: false, issue: access || "access", listingCount: 0 };
  }
  if (!page.sorted) {
    await exec(tabId, readFacebookGroupPage, [groupId, "open-sort"]);
    await sleep(500);
    await exec(tabId, readFacebookGroupPage, [groupId, "new-posts"]);
    await sleep(1300);
  }

  const seenShares = new Set();
  const selected = new Set();
  const pending = [];
  let previous;
  let confirmedSort = false;
  const started = Date.now();
  let readTime = 0;
  let lastProgress = started;
  while (selected.size < GROUP_LISTING_LIMIT) {
    const stopped = await facebookGroupAccessIssue(tabId);
    if (stopped) return { complete: false, issue: stopped, listingCount: selected.size };
    page = await exec(tabId, readFacebookGroupPage, [groupId]);
    if (page?.sorted === false || page?.sorting) confirmedSort = false;
    if (page?.sorted === true && !page.sorting) confirmedSort = true;
    if (!page || page.issue || !confirmedSort) {
      if (Date.now() - lastProgress >= GROUP_FEED_STALL_TIMEOUT_MS)
        return { complete: false, issue: "feed_sort_unconfirmed", listingCount: selected.size };
      await sleep(650);
      continue;
    }
    const size = seenShares.size;
    for (const { author, listings } of page.posts) {
      if (!author || excluded.has(author)) continue;
      for (const id of listings) {
        const share = `${id}:${author}`;
        if (seenShares.has(share)) continue;
        seenShares.add(share);
        pending.push({ id, author });
      }
    }
    if (previous?.y !== page.y || previous?.height !== page.height || size !== seenShares.size)
      lastProgress = Date.now();
    previous = page;
    const feedStopped =
      page.end ||
      Date.now() - lastProgress >= GROUP_FEED_STALL_TIMEOUT_MS ||
      Date.now() - started - readTime >= GROUP_FEED_SCAN_TIMEOUT_MS;
    const remaining = GROUP_LISTING_LIMIT - selected.size;
    if (pending.length && (pending.length >= remaining || feedStopped)) {
      const batch = new Map();
      for (const { id, author } of pending.splice(0, remaining)) {
        if (selected.has(id)) continue;
        if (!batch.has(id)) batch.set(id, new Set());
        batch.get(id).add(author);
      }
      if (batch.size) {
        const readingStarted = Date.now();
        const result = await inspectListings(batch, selected.size);
        const elapsed = Date.now() - readingStarted;
        readTime += elapsed;
        lastProgress += elapsed;
        for (const id of result.accepted) selected.add(id);
        if (result.issue)
          return { complete: false, issue: result.issue, listingCount: selected.size };
      }
      continue;
    }
    if (feedStopped)
      return {
        complete: Boolean(page.end),
        issue: page.end ? null : "feed_short",
        listingCount: selected.size,
      };
    await exec(tabId, readFacebookGroupPage, [groupId, "scroll"]);
    await sleep(650);
  }
  return { complete: true, issue: null, listingCount: selected.size };
}

function groupAccessPause(last) {
  return (
    last?.accessIssue ??
    last?.groups?.find((group) => ["rate_limited", "verification"].includes(group.issue))?.issue ??
    null
  );
}

async function runFacebookGroupImport(origin, requestId, exclusions, last) {
  const journalKey = origin + "/groups";
  const startedAt = Date.now();
  const run = {
    requestId,
    startedAt,
    phase: "running",
    day: groupImportClock(new Date(startedAt)).day,
    targetPerGroup: GROUP_LISTING_LIMIT,
    groups: [],
    staged: 0,
    updated: 0,
    found: 0,
    retryListings: [],
    vehicles: 0,
    unmatched: 0,
    unavailable: 0,
    accessIssue: groupAccessPause(last),
  };
  const excluded = new Set(exclusions);
  const details = new Map();
  const blockedSites = new Map();
  const saveStatus = () =>
    refreshJournal(journalKey, (journal) => {
      journal.last = run;
    });

  async function inspectListings(candidates, groupIndex, selected) {
    const jobs = [];
    for (const [id, authors] of candidates) {
      const prior = details.get(id);
      if (
        prior?.vehicleExcluded ||
        prior?.unavailable ||
        (prior?.sourceProfileUrl && !prior.unreadable)
      )
        continue;
      const sourceUrl = `https://www.facebook.com/marketplace/item/${id}/`;
      jobs.push({
        ...readerForSource(sourceUrl),
        item: { sourceUrl },
        withPhotos: true,
        extractArgs: [[...authors]],
        sourceAccessCheck: facebookGroupAccessIssue,
      });
    }
    updateImportRun({
      message: `Checking Marketplace listings for group ${groupIndex + 1} of 3…`,
      done: selected,
      total: GROUP_LISTING_LIMIT,
    });

    if (jobs.length) {
      let checked = 0;
      await readListingJobs(jobs, {
        concurrency: 1,
        blockedSites,
        onItemDone() {
          updateImportRun({ done: ++checked, total: jobs.length });
        },
      });
    }
    const reports = new Map();
    for (const { item } of jobs) {
      const id = listingIdFromUrl(item.sourceUrl);
      if (!item.vehicleExcluded && !item.unavailable && !item.sellerMismatch) {
        if (!item.sourceProfileUrl || !item.photoUrls?.length) {
          item.unreadable = true;
          item.unreadableReason ||= item.sourceProfileUrl
            ? "photos_missing"
            : "seller_profile_missing";
        }
      }
      details.set(id, item);
      if (item.vehicleExcluded || item.unavailable || item.sellerMismatch || item.unreadable)
        continue;
      const {
        sourceProfileUrl,
        sellerName,
        sourceUrl,
        title,
        description,
        priceCents,
        condition,
        city,
        state,
        photoUrls,
        sourceSubcategory,
      } = item;
      const report = reports.get(sourceProfileUrl) || { sourceProfileUrl, sellerName, results: [] };
      report.sellerName ||= sellerName;
      report.results.push({
        sourceUrl,
        title,
        description,
        priceCents,
        condition,
        city,
        state,
        photoUrls,
        categorySlug: inferCategory(title, description || ""),
        subcategory: sourceSubcategory || "",
      });
      reports.set(sourceProfileUrl, report);
    }
    const checked = [...details];
    run.found = checked.length;
    run.vehicles = checked.filter(([, item]) => item.vehicleExcluded).length;
    run.unavailable = checked.filter(([, item]) => item.unavailable).length;
    run.unmatched = checked.filter(([, item]) => item.sellerMismatch).length;
    run.retryListings = checked
      .filter(([, item]) => item.unreadable)
      .map(([id, item]) => ({ id, reason: item.unreadableReason }));
    run.unread = run.retryListings.length;
    await refreshJournal(journalKey, (journal) => {
      journal.last = run;
      for (const report of reports.values()) {
        const freshUrls = new Set(report.results.map((item) => item.sourceUrl));
        let current;
        journal.pending = journal.pending.filter((entry) => {
          if (entry.report.sourceProfileUrl !== report.sourceProfileUrl) return true;
          if (entry.requestId === requestId) {
            current = entry;
            return true;
          }
          entry.report.results = entry.report.results.filter(
            (item) => !freshUrls.has(item.sourceUrl),
          );
          return entry.report.results.length > 0;
        });
        if (current) {
          current.report.sellerName ||= report.sellerName;
          current.report.results.push(...report.results);
        } else {
          journal.pending.push({ requestId, report, vehicleFilterApplied: true });
        }
      }
    });
    const accepted = [...candidates].flatMap(([id, authors]) => {
      const item = details.get(id);
      const sellerId = item?.sourceProfileUrl?.split("/").at(-2);
      return item && !item.unreadable && authors.has(sellerId) ? [id] : [];
    });
    return { accepted, issue: blockedSites.get("Facebook") };
  }

  await saveStatus();
  let reader;
  try {
    reader = await chrome.windows.create({
      url: "about:blank",
      type: "popup",
      focused: false,
      width: 1000,
      height: 1000,
    });
    const tabId = reader.tabs[0].id;
    trackImportReader(tabId, true);
    let blocked;
    for (const [index, groupId] of BLUEBIRD_IMPORT_GROUPS.entries()) {
      updateImportRun({
        message: `Reading Facebook group ${index + 1} of 3…`,
        done: 0,
        total: GROUP_LISTING_LIMIT,
      });
      const result = blocked
        ? { complete: false, issue: blocked, listingCount: 0 }
        : await scanFacebookGroup(tabId, groupId, excluded, (batch, selected) =>
            inspectListings(batch, index, selected),
          );
      blocked =
        blockedSites.get("Facebook") ||
        (["rate_limited", "verification"].includes(result.issue) ? result.issue : null);
      if (blocked) run.accessIssue = blocked;
      run.groups.push({ groupId, ...result, postCount: result.listingCount });
      await saveStatus();
    }
    if (!blocked && run.groups.every((group) => group.issue !== "access")) run.accessIssue = null;
    run.phase = run.unread || run.groups.some((group) => !group.complete) ? "partial" : "completed";
    if (run.accessIssue) {
      run.phase = "partial";
      run.message =
        "Facebook paused access. Daily scans will wait until you run a group scan after restoring access.";
    }
  } catch {
    run.phase = "failed";
    run.message = "Chrome stopped the Facebook group scan early.";
  } finally {
    if (reader) {
      trackImportReader(reader.tabs[0].id, false);
      await chrome.windows.remove(reader.id).catch(() => {});
    }
    await saveStatus();
  }
}

if (typeof module !== "undefined") module.exports = { groupImportClock, groupAccessPause };

async function groupImportEnabled(origin) {
  const { groupImportOrigin } = await chrome.storage.local.get("groupImportOrigin");
  return groupImportOrigin === origin;
}

async function groupDailyDue(origin, last) {
  const now = groupImportClock();
  return (
    !groupAccessPause(last) &&
    now.hour >= 8 &&
    now.day !== last?.day &&
    (await groupImportEnabled(origin))
  );
}

async function openGroupImportWhenDue() {
  const { groupImportOrigin } = await chrome.storage.local.get("groupImportOrigin");
  if (!groupImportOrigin || importInProgress) return;
  const { last } = await refreshJournalStatus(groupImportOrigin + "/groups");
  if (!(await groupDailyDue(groupImportOrigin, last))) return;
  const url = groupImportOrigin + "/admin/fb-import";
  const tabs = await chrome.tabs.query({ url: url + "*" });
  if (!tabs.some((tab) => tab.url?.replace(/\/$/, "") === url)) {
    await chrome.tabs.create({ url, active: false });
  }
}

async function groupImportCommand(origin, tabId, message) {
  const key = origin + "/groups";
  if (message.command === "schedule") {
    if (message.enabled === true) {
      await chrome.storage.local.set({ groupImportOrigin: origin });
      await chrome.alarms.create(GROUP_IMPORT_ALARM, { periodInMinutes: 15 });
    } else if (await groupImportEnabled(origin)) {
      await chrome.storage.local.remove("groupImportOrigin");
      await chrome.alarms.clear(GROUP_IMPORT_ALARM);
    }
    return {};
  }
  if (message.command === "status") {
    const journal = await refreshJournalStatus(key);
    return {
      ...journal,
      pending: journal.pending.filter((entry) => entry.vehicleFilterApplied),
      priorBatches: journal.pending.filter((entry) => !entry.vehicleFilterApplied).length,
      run: importRunStatus(),
      enabled: await groupImportEnabled(origin),
      due: await groupDailyDue(origin, journal.last),
    };
  }
  if (message.command === "report") {
    const journal = await refreshJournal(key);
    return {
      report:
        journal.pending.find(
          (entry) =>
            entry.vehicleFilterApplied &&
            entry.requestId === message.requestId &&
            entry.report.sourceProfileUrl === message.sourceProfileUrl,
        )?.report ?? null,
    };
  }
  if (message.command === "saved") {
    await refreshJournal(key, (journal) => {
      const entry = journal.pending.find(
        (record) =>
          record.requestId === message.requestId &&
          record.report.sourceProfileUrl === message.sourceProfileUrl,
      );
      if (!entry) return;
      journal.pending = journal.pending.filter((record) => record !== entry);
      if (journal.last?.requestId !== message.requestId) return;
      for (const field of ["staged", "updated", "skipped"]) {
        if (Number.isSafeInteger(message[field]) && message[field] >= 0) {
          journal.last[field] = (journal.last[field] ?? 0) + message[field];
        }
      }
    });
    return {};
  }
  if (message.command !== "start") throw new Error("Unknown group scan request.");
  if (importInProgress) throw new Error("A scan is already running.");
  const journal = await refreshJournalStatus(key);
  if (message.daily && !(await groupDailyDue(origin, journal.last))) return { ignored: true };
  if (importInProgress) throw new Error("A scan is already running.");
  if (typeof message.requestId !== "string" || !/^[a-f0-9-]{36}$/i.test(message.requestId))
    throw new Error("Invalid group scan request.");
  const exclusions = (Array.isArray(message.exclusions) ? message.exclusions : []).filter(
    (id) => typeof id === "string" && /^\d+$/.test(id),
  );
  beginImportRun(tabId, "Facebook group scan", message.requestId);
  void runFacebookGroupImport(origin, message.requestId, exclusions, journal.last)
    .catch(() => {})
    .finally(finishImportRun);
  return {};
}

if (typeof chrome !== "undefined" && chrome.alarms && chrome.storage) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === GROUP_IMPORT_ALARM) void openGroupImportWhenDue().catch(() => {});
  });
  chrome.runtime.onStartup.addListener(() => {
    void chrome.storage.local
      .get("groupImportOrigin")
      .then(async ({ groupImportOrigin }) => {
        if (!groupImportOrigin) return;
        await chrome.alarms.create(GROUP_IMPORT_ALARM, { periodInMinutes: 15 });
        await openGroupImportWhenDue();
      })
      .catch(() => {});
  });
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type !== "group-import") return;
    const origin = refreshPageOrigin(sender);
    if (!origin || !sender.tab?.id) return;
    groupImportCommand(origin, sender.tab.id, message).then(respond, (error) => {
      respond({ error: error?.message || "Chrome could not process the group import request." });
    });
    return true;
  });
}
