// The three groups covered by Bluebird's listing repost rules.
const BLUEBIRD_IMPORT_GROUPS = ["197750413694400", "411251512316609", "159795574202176"];
const GROUP_IMPORT_ALARM = "bluebird-group-import";
const GROUP_LISTING_LIMIT = 50;
const GROUP_FEED_SCAN_TIMEOUT_MS = 5 * 60_000;
const GROUP_FEED_STALL_TIMEOUT_MS = 45_000;
const GROUP_CANDIDATES_PER_PASS = 80;
const GROUP_DETAIL_BATCH_SIZE = 10;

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
  if (scrollArea === document.scrollingElement) scrollArea = null;
  const scrollHeight = scrollArea?.clientHeight || innerHeight;
  if (action === "scroll" || action === "top") {
    const surface = scrollArea || window;
    if (action === "top") surface.scrollTo({ top: 0, behavior: "instant" });
    else surface.scrollBy({ top: Math.round(scrollHeight * 0.8), behavior: "instant" });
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
  const current = await chrome.tabs.get(tabId);
  if (isFacebookMarketplaceIneligible(current.url)) return "marketplace_ineligible";
  const rateLimited = await exec(tabId, readerAccessRestriction).catch(() => null);
  if (rateLimited || (await exec(tabId, facebookTemporaryBlockInPage).catch(() => false)))
    return "rate_limited";
  if (
    /^https:\/\/www\.facebook\.com\/(?:checkpoint|login)(?:[/?]|$)/.test(current.url || "") ||
    (await exec(tabId, isBotCheckPage).catch(() => false))
  )
    return "verification";
  return null;
}

async function collectFacebookGroupLinks(
  tabId,
  groupId,
  excluded,
  seenShares,
  onProgress,
  limit = GROUP_CANDIDATES_PER_PASS,
) {
  const url = `https://www.facebook.com/groups/${groupId}/`;
  await chrome.tabs.update(tabId, { url });
  const ready = await waitForPage(
    tabId,
    (current) => current?.split("?")[0] === url,
    25000,
    500,
    true,
  );
  const candidates = [];
  const outcome = (issue = null, end = false) => ({ candidates, issue, end });
  let page;
  for (let n = 0; ready && n < 24 && !page; n++) {
    page = await exec(tabId, readFacebookGroupPage, [groupId]);
    if (!page) await sleep(650);
  }
  const access = await facebookGroupAccessIssue(tabId);
  if (!page || page.issue || access) return outcome(access || "access");
  if (!page.sorted) {
    await exec(tabId, readFacebookGroupPage, [groupId, "open-sort"]);
    await sleep(500);
    await exec(tabId, readFacebookGroupPage, [groupId, "new-posts"]);
  }

  let previous;
  let confirmedSort = false;
  const started = Date.now();
  let lastProgress = started;
  while (Date.now() - started < GROUP_FEED_SCAN_TIMEOUT_MS) {
    const stopped = await facebookGroupAccessIssue(tabId);
    if (stopped) return outcome(stopped);
    page = await exec(tabId, readFacebookGroupPage, [groupId]);
    if (page?.sorted === false || page?.sorting) confirmedSort = false;
    if (!page || page.issue || (!confirmedSort && (page.sorted !== true || page.sorting))) {
      if (Date.now() - lastProgress >= GROUP_FEED_STALL_TIMEOUT_MS)
        return outcome("feed_sort_unconfirmed");
      await sleep(650);
      continue;
    }
    if (!confirmedSort) {
      confirmedSort = true;
      await exec(tabId, readFacebookGroupPage, [groupId, "top"]);
      await sleep(650);
      continue;
    }
    const size = candidates.length;
    for (const { author, listings } of page.posts) {
      if (!author || excluded.has(author)) continue;
      for (const id of listings) {
        const share = `${id}:${author}`;
        if (seenShares.has(share)) continue;
        seenShares.add(share);
        candidates.push({ id, author });
      }
    }
    if (candidates.length !== size) await onProgress(candidates.slice(size));
    if (previous?.y !== page.y || previous?.height !== page.height || candidates.length !== size)
      lastProgress = Date.now();
    previous = page;
    if (page.end) return outcome(null, true);
    if (candidates.length >= limit) return outcome();
    if (Date.now() - lastProgress >= GROUP_FEED_STALL_TIMEOUT_MS) return outcome("feed_short");
    await exec(tabId, readFacebookGroupPage, [groupId, "scroll"]);
    await sleep(650);
  }
  return outcome("feed_short");
}

function groupAccessPause(last) {
  return (
    last?.accessIssue ??
    last?.groups?.find((group) =>
      ["rate_limited", "verification", "marketplace_ineligible"].includes(group.issue),
    )?.issue ??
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
  const mayResume =
    last?.day === run.day &&
    !groupAccessPause(last) &&
    (["interrupted", "failed"].includes(last.phase) ||
      (last.phase === "partial" &&
        last.groups?.some((group) => group.listingCount < GROUP_LISTING_LIMIT)));
  const stored = mayResume ? (await refreshJournal(journalKey)).groupCheckpoint : null;
  const resume = stored?.requestId === last?.requestId ? stored : null;
  const plans = BLUEBIRD_IMPORT_GROUPS.map((groupId) => {
    const prior = resume?.plans.find((plan) => plan.groupId === groupId);
    const reopen = prior?.selected.length < GROUP_LISTING_LIMIT && last?.phase === "partial";
    return {
      groupId,
      seenShares: new Set(prior?.seenShares),
      candidates: prior?.candidates ?? [],
      selected: new Set(prior?.selected),
      discovered: prior?.discovered ?? false,
      issue: reopen ? null : prior?.issue,
      end: reopen ? false : prior?.end,
    };
  });
  const details = new Map(resume?.details);
  const blockedSites = new Map();
  if (resume) {
    run.groups = last.groups.filter((group) => group.complete);
    run.staged = last.staged;
    run.updated = last.updated;
    run.skipped = last.skipped;
  }
  function updateCounts() {
    const checked = [...details];
    run.found = checked.length;
    run.vehicles = checked.filter(([, item]) => item.vehicleExcluded).length;
    run.unavailable = checked.filter(([, item]) => item.unavailable).length;
    run.unmatched = checked.filter(([, item]) => item.sellerMismatch).length;
    run.retryListings = checked
      .filter(([, item]) => item.unreadable)
      .map(([id, item]) => ({ id, reason: item.unreadableReason }));
    run.unread = run.retryListings.length;
  }
  function checkpoint(journal) {
    journal.last = run;
    if (
      run.phase !== "running" &&
      plans.every((plan) => plan.selected.size === GROUP_LISTING_LIMIT)
    ) {
      delete journal.groupCheckpoint;
      return;
    }
    journal.groupCheckpoint = {
      requestId,
      plans: plans.map((plan) => ({
        ...plan,
        seenShares: [...plan.seenShares],
        selected: [...plan.selected],
      })),
      details: [...details].map(
        ([
          id,
          {
            sourceProfileUrl,
            vehicleExcluded,
            unavailable,
            sellerMismatch,
            unreadable,
            unreadableReason,
          },
        ]) => [
          id,
          {
            sourceProfileUrl,
            vehicleExcluded,
            unavailable,
            sellerMismatch,
            unreadable,
            unreadableReason,
          },
        ],
      ),
    };
  }
  const saveStatus = () => refreshJournal(journalKey, checkpoint);

  async function inspectListings(candidates, groupIndex, plan, taken) {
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
      message: `Checking Marketplace listings for group ${groupIndex + 1} of 3… ${plan.selected.size} of ${GROUP_LISTING_LIMIT} eligible so far.`,
      done: plan.selected.size,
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
    for (const [id, authors] of candidates) {
      const item = details.get(id);
      const sellerId = item?.sourceProfileUrl?.split("/").at(-2);
      if (item && !item.unreadable && authors.has(sellerId)) plan.selected.add(id);
    }
    plan.candidates.splice(0, taken);
    updateCounts();
    await refreshJournal(journalKey, (journal) => {
      checkpoint(journal);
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
    return blockedSites.get("Facebook");
  }

  updateCounts();
  await refreshJournal(journalKey, (journal) => {
    if (resume) {
      for (const entry of journal.pending) {
        if (entry.requestId === resume.requestId) entry.requestId = requestId;
      }
    }
    checkpoint(journal);
  });
  let reader;
  try {
    reader = await chrome.windows.create({
      url: "about:blank",
      type: "popup",
      focused: true,
      width: 1050,
      height: 1050,
    });
    const tabId = reader.tabs[0].id;
    trackImportReader(tabId, true);
    let blocked;
    const accessStopped = (issue) =>
      ["rate_limited", "verification", "marketplace_ineligible"].includes(issue);

    async function collect(plan, index) {
      const message = `Finding Marketplace links in Facebook group ${index + 1} of 3…`;
      updateImportRun({ message, done: 0, total: undefined });
      const limit = Math.max(1, GROUP_CANDIDATES_PER_PASS - plan.candidates.length);
      let sinceCheckpoint = 0;
      const result = await collectFacebookGroupLinks(
        tabId,
        plan.groupId,
        excluded,
        plan.seenShares,
        async (links) => {
          plan.candidates.push(...links);
          updateImportRun({ message: `${message} ${plan.candidates.length} links found` });
          sinceCheckpoint += links.length;
          if (sinceCheckpoint >= 5) {
            await saveStatus();
            sinceCheckpoint = 0;
          }
        },
        limit,
      );
      plan.issue = result.issue;
      plan.end = result.end;
      plan.discovered = true;
      if (accessStopped(result.issue)) blocked = result.issue;
      await saveStatus();
      return result.candidates.length;
    }

    // Collect the rendered feeds before opening individual Marketplace
    // readers. A resumed run keeps all queues already discovered.
    for (const [index, plan] of plans.entries()) {
      if (blocked) plan.issue = blocked;
      else if (!plan.discovered) await collect(plan, index);
    }

    for (const [index, plan] of plans.entries()) {
      let retriedShortFeed = false;
      while (!blocked && plan.selected.size < GROUP_LISTING_LIMIT) {
        if (!plan.candidates.length) {
          if (plan.end || plan.issue === "access" || plan.issue === "feed_sort_unconfirmed") break;
          if (plan.issue === "feed_short") {
            if (retriedShortFeed) break;
            retriedShortFeed = true;
          }
          await chrome.windows.update(reader.id, { focused: true });
          if (!(await collect(plan, index)) || blocked) break;
        }
        const remaining = Math.min(
          GROUP_DETAIL_BATCH_SIZE,
          GROUP_LISTING_LIMIT - plan.selected.size,
        );
        const batch = new Map();
        let taken = 0;
        for (const { id, author } of plan.candidates) {
          if (batch.size >= remaining) break;
          taken++;
          if (plan.selected.has(id)) continue;
          if (!batch.has(id)) batch.set(id, new Set());
          batch.get(id).add(author);
        }
        blocked = await inspectListings(batch, index, plan, taken);
      }
      const listingCount = plan.selected.size;
      const complete = listingCount === GROUP_LISTING_LIMIT;
      const result = {
        groupId: plan.groupId,
        listingCount,
        complete,
        issue: complete ? null : blocked || plan.issue || "feed_short",
      };
      run.groups = run.groups.filter((group) => group.groupId !== plan.groupId);
      run.groups.push(result);
      await saveStatus();
    }
    if (blocked) run.accessIssue = blocked;
    if (!blocked && run.groups.every((group) => group.issue !== "access")) run.accessIssue = null;
    run.phase = run.unread || run.groups.some((group) => !group.complete) ? "partial" : "completed";
    if (run.accessIssue) {
      run.phase = "partial";
      run.message =
        run.accessIssue === "marketplace_ineligible"
          ? FACEBOOK_PAGE_ACCESS_MESSAGE
          : "Facebook paused access. Daily scans will wait until you run a group scan after restoring access.";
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
