// The three groups covered by Bluebird's listing repost rules.
const BLUEBIRD_IMPORT_GROUPS = ["197750413694400", "411251512316609", "159795574202176"];
const GROUP_IMPORT_ALARM = "bluebird-group-import";
const GROUP_HOUR_MS = 60 * 60 * 1000;
const GROUP_POST_DATE_READ_LIMIT = 12;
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

function groupPostDateRange(label, now) {
  const text = label
    .replace(/[\u034f\u200b-\u200f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^(?:about\s+)?an?\s+(?=(?:minute|hour|day|week)\b)/i, "1 ");
  if (/^just now$/i.test(text)) return { earliest: now - 60_000, latest: now };
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    const timestamp = Date.parse(text);
    return Number.isFinite(timestamp) ? { earliest: timestamp, latest: timestamp } : null;
  }
  const relative = text.match(
    /^(\d+)\s*(m(?:in(?:ute)?s?)?|h(?:r|our)?s?|d(?:ay)?s?|w(?:k|eek)?s?)(?:\s+ago)?$/i,
  );
  if (relative) {
    const hours = { m: 1 / 60, h: 1, d: 24, w: 168 };
    const unit = hours[relative[2][0].toLowerCase()] * GROUP_HOUR_MS;
    const latest = now - Number(relative[1]) * unit;
    return { earliest: latest - unit, latest };
  }
  const [dateText, time] = text.split(/\s+at\s+/i);
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  if (/^yesterday$/i.test(dateText)) {
    date.setDate(date.getDate() - 1);
  } else if (!/^today$/i.test(dateText)) {
    const day = dateText.replace(/^[A-Za-z]+,\s+/, "");
    if (!/^[A-Za-z]{3,9}\s+\d{1,2}(?:,?\s+\d{4})?$/.test(day)) return null;
    const assumedYear = !/\d{4}$/.test(day);
    date.setTime(Date.parse(assumedYear ? `${day}, ${date.getFullYear()}` : day));
    if (assumedYear && date.getTime() > now) date.setFullYear(date.getFullYear() - 1);
  }
  if (!Number.isFinite(date.getTime())) return null;
  if (time) {
    const clock = time.match(/^(\d{1,2}):(\d{2})(?:\s*([ap]m))?$/i);
    if (!clock) return null;
    const hour = clock[3]
      ? (Number(clock[1]) % 12) + (/pm/i.test(clock[3]) ? 12 : 0)
      : Number(clock[1]);
    if (Number(clock[1]) > (clock[3] ? 12 : 23) || Number(clock[2]) > 59) return null;
    date.setHours(hour, Number(clock[2]));
    return { earliest: date.getTime(), latest: date.getTime() + 60_000 };
  }
  const earliest = date.getTime();
  date.setDate(date.getDate() + 1);
  return { earliest, latest: Math.min(date.getTime(), now) };
}

// Only rendered posts in the feed. Member lists, highlights, comments and
// recommendations are outside these card boundaries.
function readFacebookGroupPage(groupId, action = "read", postId) {
  const visible = (node) =>
    node.getClientRects().length && getComputedStyle(node).visibility === "visible";
  function renderedDate(stamp) {
    if (!stamp) return "";
    return (
      stamp.querySelector("time[datetime]")?.getAttribute("datetime") ||
      stamp.getAttribute("title") ||
      [...stamp.querySelectorAll("span")]
        .filter(
          (span) =>
            !span.children.length &&
            visible(span) &&
            span.getBoundingClientRect().width > 1 &&
            getComputedStyle(span).position !== "absolute",
        )
        .sort((left, right) => left.getBoundingClientRect().x - right.getBoundingClientRect().x)
        .map((span) => span.innerText)
        .join("") ||
      stamp.getAttribute("aria-label") ||
      ""
    );
  }
  const path = location.pathname.replace(/\/$/, "");
  if (action === "post-date") {
    const expected = `/groups/${groupId}/posts/${postId}`;
    if (location.hostname !== "www.facebook.com" || path !== expected) return "";
    const stamps = [...document.querySelectorAll('[role="dialog"] a[href]')].filter(
      (link) =>
        visible(link) &&
        link.pathname.replace(/\/$/, "") === expected &&
        !link.getAttribute("aria-label")?.startsWith("Hide post"),
    );
    return stamps.map(renderedDate).find(Boolean) || "";
  }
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
    const stamp = [...(header?.querySelectorAll("a") || [])].find((link) => {
      const path = new URL(link.href).pathname;
      return path === `/groups/${groupId}/` || /\/(?:posts|permalink)\/\d+\/?$/.test(path);
    });
    const label =
      header?.querySelector("time[datetime]")?.getAttribute("datetime") || renderedDate(stamp);
    const insights = card.querySelector('a[href*="/post_insights/"]');
    const postId =
      (stamp && new URL(stamp.href).pathname.match(/\/(?:posts|permalink)\/(\d+)\/?$/)?.[1]) ||
      (insights && new URL(insights.href).pathname.match(/\/post_insights\/(\d+)/)?.[1]);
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
    posts.push({
      postId,
      author,
      label,
      listings: [...listings],
    });
  }
  const sortLabel = heading?.innerText || sortButton?.innerText;
  return {
    sorted: sortLabel ? /New posts/i.test(sortLabel) : null,
    sorting: Boolean(sortButton?.matches(':disabled, [aria-disabled="true"]')),
    y: scrollArea?.scrollTop ?? window.scrollY,
    height: (scrollArea || document.scrollingElement)?.scrollHeight,
    posts,
  };
}

function selectGroupPosts(posts, since, now) {
  const dated = posts.map((post) => groupPostDateRange(post.label, now));
  const recent = (date) => date !== null && date.earliest >= since && date.earliest <= now;
  const old = (date) => date !== null && date.latest <= since && date.earliest < since;
  const lastRecent = dated.findLastIndex(recent);
  const isEligible = (_, index) =>
    recent(dated[index]) ||
    (index < lastRecent && !old(dated[index]) && (dated[index]?.earliest ?? 0) <= now);
  const eligible = posts.filter(isEligible);
  const older = dated.findIndex((date, index) => index > lastRecent && old(date));
  const unverified = posts
    .slice(0, older < 0 ? posts.length : older)
    .filter(
      (post, index) => post.listings?.length && !old(dated[index]) && !isEligible(post, index),
    );
  return { eligible, metDateBoundary: older >= 0, unverified };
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

async function readFacebookGroupPostDate(tabId, groupId, postId) {
  const url = `https://www.facebook.com/groups/${groupId}/posts/${postId}/`;
  await chrome.tabs.update(tabId, { url });
  const ready = await waitForPage(
    tabId,
    (current) => current?.split("?")[0] === url,
    15000,
    600,
    true,
  );
  let label;
  for (let attempt = 0; ready && attempt < 16; attempt++) {
    label = await exec(tabId, readFacebookGroupPage, [groupId, "post-date", postId]).catch(
      () => "",
    );
    if (groupPostDateRange(label ?? "", Date.now())) break;
    await sleep(650);
  }
  const issue = await facebookGroupAccessIssue(tabId);
  return issue ? { issue } : { label: groupPostDateRange(label ?? "", Date.now()) ? label : "" };
}

async function scanFacebookGroup(tabId, dateTabId, groupId, since) {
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
  if (!page || page.issue || access)
    return { complete: false, issue: access || "access", posts: [] };
  if (!page.sorted) {
    await exec(tabId, readFacebookGroupPage, [groupId, "open-sort"]);
    await sleep(500);
    await exec(tabId, readFacebookGroupPage, [groupId, "new-posts"]);
    await sleep(1300);
  }

  const posts = new Map();
  const dateReads = new Map();
  let previous;
  let confirmedSort = false;
  let issue = "feed_incomplete";
  const scanStarted = Date.now();
  let lastProgress = scanStarted;
  for (;;) {
    const stopped = await facebookGroupAccessIssue(tabId);
    if (stopped) {
      issue = stopped;
      break;
    }
    if (Date.now() - scanStarted >= GROUP_FEED_SCAN_TIMEOUT_MS) break;
    page = await exec(tabId, readFacebookGroupPage, [groupId]);
    if (page?.sorted === false || page?.sorting) confirmedSort = false;
    if (page?.sorted === true && !page.sorting) confirmedSort = true;
    if (!page || page.issue || !confirmedSort) {
      if (Date.now() - lastProgress >= GROUP_FEED_STALL_TIMEOUT_MS) {
        issue = "feed_sort_unconfirmed";
        break;
      }
      await sleep(650);
      continue;
    }
    const size = posts.size;
    for (const post of page.posts) {
      const key =
        post.postId || (post.listings.length && `${post.author}:${post.listings.join(",")}`);
      if (key) {
        const previousLabel = posts.get(key)?.label || "";
        const label =
          dateReads.get(post.postId) ||
          (groupPostDateRange(post.label, scanStarted) ? post.label : previousLabel || post.label);
        posts.set(key, { ...post, label });
      }
    }
    if (previous?.y !== page.y || previous?.height !== page.height || size !== posts.size) {
      lastProgress = Date.now();
    }
    previous = page;
    const stalledFor = Date.now() - lastProgress;
    const currentPosts = [...posts.values()];
    const window = selectGroupPosts(currentPosts, since, scanStarted);
    if (window.metDateBoundary || stalledFor >= GROUP_FEED_STALL_TIMEOUT_MS) break;
    await exec(tabId, readFacebookGroupPage, [groupId, "scroll"]);
    await sleep(650);
  }
  const collected = [...posts.values()];
  // Marketplace cards can omit every visible date. Check a small number of
  // their ordinary post permalinks after collecting the feed. An older date
  // narrows the interval to check; a recent date confirms the cards above it
  // in the verified newest-first feed.
  while (issue === "feed_incomplete" && dateReads.size < GROUP_POST_DATE_READ_LIMIT) {
    const window = selectGroupPosts(collected, since, scanStarted);
    const canVerify = (post) => post.postId && !dateReads.has(post.postId);
    const undated = window.unverified.filter(canVerify);
    const verifyPost = window.metDateBoundary
      ? undated[Math.floor(undated.length / 2)]
      : (undated.at(-1) ??
        collected.findLast(
          (post) => canVerify(post) && !groupPostDateRange(post.label, scanStarted),
        ));
    if (!verifyPost) break;
    const date = await readFacebookGroupPostDate(dateTabId, groupId, verifyPost.postId);
    if (date.issue) {
      issue = date.issue;
      break;
    }
    dateReads.set(verifyPost.postId, date.label || "");
    if (date.label) verifyPost.label = date.label;
  }
  const { eligible, unverified, metDateBoundary } = selectGroupPosts(collected, since, scanStarted);
  const anchor = eligible
    .map((post) => groupPostDateRange(post.label, scanStarted)?.earliest)
    .findLast((earliest) => earliest >= since && earliest <= scanStarted);
  const unverifiedDates = unverified.length;
  const complete = issue === "feed_incomplete" && metDateBoundary && unverifiedDates === 0;
  return {
    complete,
    issue: complete
      ? null
      : issue !== "feed_incomplete"
        ? issue
        : unverifiedDates
          ? "date_unverified"
          : issue,
    posts: eligible.map((post) => {
      const earliest = groupPostDateRange(post.label, scanStarted)?.earliest;
      const sharedAfter = earliest >= since ? earliest : (anchor ?? since);
      return { ...post, retryUntil: sharedAfter + 24 * GROUP_HOUR_MS };
    }),
    unverifiedDates,
  };
}

function groupListingCandidates(groups, excluded) {
  const candidates = new Map();
  const expires = new Map();
  let withoutSeller = 0;
  let otherPosts = 0;
  for (const group of groups) {
    for (const post of group.posts) {
      if (!post.listings.length) {
        otherPosts++;
        continue;
      }
      if (!post.author) {
        withoutSeller++;
        continue;
      }
      if (excluded.has(post.author)) continue;
      for (const id of post.listings) {
        if (!candidates.has(id)) candidates.set(id, new Set());
        candidates.get(id).add(post.author);
        if (post.retryUntil)
          expires.set(id, Math.min(expires.get(id) ?? Infinity, post.retryUntil));
      }
    }
  }
  return { candidates, expires, withoutSeller, otherPosts };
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
  const groups = [];
  const run = {
    requestId,
    startedAt,
    phase: "running",
    day: groupImportClock(new Date(startedAt)).day,
    groups: [],
    staged: 0,
    updated: 0,
    retryListings: last?.retryListings ?? [],
    accessIssue: groupAccessPause(last),
  };
  const saveStatus = () =>
    refreshJournal(journalKey, (journal) => {
      journal.last = run;
    });
  await saveStatus();
  let reader;
  let dateReader;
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
    dateReader = await chrome.windows.create({
      url: "about:blank",
      type: "popup",
      focused: false,
      width: 1000,
      height: 1000,
    });
    const dateTabId = dateReader.tabs[0].id;
    trackImportReader(dateTabId, true);
    let blocked;
    for (const [index, groupId] of BLUEBIRD_IMPORT_GROUPS.entries()) {
      updateImportRun({
        message: `Reading Facebook group ${index + 1} of 3…`,
        done: index,
        total: 3,
      });
      const since = Math.max(Date.parse("2026-12-02T00:12:00Z"), startedAt - 24 * GROUP_HOUR_MS);
      const data = blocked
        ? { complete: false, issue: blocked, posts: [] }
        : await scanFacebookGroup(tabId, dateTabId, groupId, since).catch(() => ({
            complete: false,
            issue: "access",
            posts: [],
          }));
      if (["rate_limited", "verification"].includes(data.issue)) blocked = data.issue;
      if (blocked) run.accessIssue = blocked;
      groups.push(data);
      run.groups.push({
        groupId,
        complete: data.complete,
        issue: data.issue,
        postCount: data.posts.length,
        unverifiedDates: data.unverifiedDates ?? 0,
      });
      await saveStatus();
    }
    await chrome.windows.remove(reader.id).catch(() => {});
    trackImportReader(tabId, false);
    reader = null;
    await chrome.windows.remove(dateReader.id).catch(() => {});
    trackImportReader(dateTabId, false);
    dateReader = null;
    if (!blocked && run.groups.every((group) => group.issue !== "access")) run.accessIssue = null;

    const priorRetries = new Map(run.retryListings.map((listing) => [listing.id, listing]));
    const excluded = new Set(exclusions);
    const { candidates, expires, withoutSeller, otherPosts } = groupListingCandidates(
      groups,
      excluded,
    );
    for (const { id, authors, expiresAt } of run.retryListings) {
      if (!(expiresAt > startedAt)) continue;
      for (const author of authors) {
        if (excluded.has(author)) continue;
        if (!candidates.has(id)) candidates.set(id, new Set());
        candidates.get(id).add(author);
        expires.set(id, Math.min(expires.get(id) ?? Infinity, expiresAt));
      }
    }
    Object.assign(run, {
      found: candidates.size,
      withoutSeller,
      otherPosts,
      unread: 0,
      unmatched: 0,
      unavailable: 0,
      vehicles: 0,
    });
    const jobs = [...candidates].map(([id, authors]) => {
      const sourceUrl = `https://www.facebook.com/marketplace/item/${id}/`;
      return {
        ...readerForSource(sourceUrl),
        item: { sourceUrl },
        withPhotos: true,
        extractArgs: [[...authors]],
        notify: (message) => updateImportRun({ message }),
        sourceAccessCheck: facebookGroupAccessIssue,
      };
    });
    // Keep unread candidates until their verified group share leaves the
    // 24-hour window, including when Chrome stops during the detail phase.
    run.retryListings = [...candidates].map(([id, authors]) => ({
      id,
      authors: [...authors],
      expiresAt: expires.get(id),
      reason: priorRetries.get(id)?.reason,
    }));
    await saveStatus();
    if (blocked || run.accessIssue) {
      run.unread = jobs.length;
      for (const listing of run.retryListings) listing.reason = run.accessIssue;
    }
    if (!blocked && !run.accessIssue && jobs.length) {
      let done = 0;
      const blockedSites = new Map();
      updateImportRun({
        message: "Verifying listing sellers and details…",
        done,
        total: jobs.length,
      });
      await readListingJobs(jobs, {
        concurrency: 1,
        blockedSites,
        onItemDone() {
          updateImportRun({ done: ++done, total: jobs.length });
        },
      });
      run.accessIssue = blockedSites.get("Facebook") ?? null;
      const reports = new Map();
      const retry = new Map();
      for (const { item } of jobs) {
        if (item.vehicleExcluded) run.vehicles++;
        else if (item.sellerMismatch) run.unmatched++;
        else if (item.unavailable) run.unavailable++;
        else if (item.unreadable || !item.sourceProfileUrl || !item.photoUrls?.length) {
          retry.set(
            listingIdFromUrl(item.sourceUrl),
            item.unreadableReason ||
              (item.sourceProfileUrl ? "photos_missing" : "seller_profile_missing"),
          );
          run.unread++;
        } else {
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
          const report = reports.get(sourceProfileUrl) || {
            sourceProfileUrl,
            sellerName,
            results: [],
          };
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
      }
      await refreshJournal(journalKey, (journal) => {
        for (const report of reports.values()) {
          const freshUrls = new Set(report.results.map((item) => item.sourceUrl));
          journal.pending = journal.pending.filter((entry) => {
            if (entry.report.sourceProfileUrl !== report.sourceProfileUrl) return true;
            entry.report.results = entry.report.results.filter(
              (item) => !freshUrls.has(item.sourceUrl),
            );
            return entry.report.results.length > 0;
          });
          journal.pending.push({ requestId, report, vehicleFilterApplied: true });
        }
      });
      run.retryListings = run.retryListings.flatMap((listing) => {
        const reason = retry.get(listing.id);
        return reason ? [{ ...listing, reason }] : [];
      });
    }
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
    if (dateReader) {
      trackImportReader(dateReader.tabs[0].id, false);
      await chrome.windows.remove(dateReader.id).catch(() => {});
    }
    await saveStatus();
  }
}

if (typeof module !== "undefined")
  module.exports = {
    groupImportClock,
    groupPostDateRange,
    groupListingCandidates,
    selectGroupPosts,
    groupAccessPause,
  };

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
