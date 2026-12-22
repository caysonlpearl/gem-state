/** Human-triggered discovery only. Stagnant scrolling is NOT proof of absence. */
const SELLER_SCAN_PAGE_LIMIT = 1000;

function profileScanConfig(profile) {
  if (KSL_MEMBER_RE.test(profile))
    return { site: "KSL", collect: kslCollectFromMemberPage, map: kslToImportItem };
  if (VINTED_MEMBER_RE.test(profile))
    return { site: "Vinted", collect: vintedCollectFromProfile, map: vintedToImportItem };
  if (WHATNOT_USER_RE.test(profile))
    return { site: "Whatnot", collect: whatnotCollectFromShop, map: whatnotToImportItem };
  const dealer = supportedDealerCatalog(profile);
  if (dealer && new URL(profile).pathname === "/inventory/")
    return {
      site: dealer.name,
      dealer,
      collect: dealerCollectInventoryPage,
      map: dealerToImportItem,
    };
  if (/^https:\/\/www\.facebook\.com\/marketplace\/profile\/[\w.-]+\/$/.test(profile))
    return {
      site: "Facebook",
      collect: collectListingsFromPage,
      map: (item) => ({
        ...item,
        categorySlug: inferCategory(item.title, item.description),
        subcategory: item.sourceSubcategory || "",
        condition: item.condition || "used_good",
      }),
    };
  throw new Error("Unsupported seller profile.");
}

function scanPageURL(profile, value) {
  try {
    const p = new URL(profile),
      u = new URL(value);
    if (u.origin !== p.origin || u.username || u.password || u.port) return false;
    if (supportedDealerCatalog(profile))
      return u.pathname === "/inventory/" && u.search.startsWith("?/listings/");
    return u.pathname.replace(/\/$/, "") === p.pathname.replace(/\/$/, "");
  } catch {
    return false;
  }
}

async function collectSellerScan(profile, config, notify) {
  const win = await chrome.windows.create({
    url: "about:blank",
    focused: false,
    type: "popup",
    width: 1000,
    height: 1000,
  });
  const tabId = win.tabs[0].id;
  typeof trackImportReader === "function" && trackImportReader(tabId, true);
  const items = new Map(),
    visited = new Set(),
    sectionCounts = new Map(),
    sectionExpected = new Map();
  let complete = true,
    challenged = false,
    termination = "incomplete",
    sellerName = "",
    blockedReason = "",
    expected = 0;
  const dealer = config.dealer;
  const startUrl = dealer
    ? dealer.homeUrl
    : config.site === "Whatnot"
      ? profile + "/shop"
      : profile;
  const pages = [{ url: startUrl, kind: null }];
  try {
    while (pages.length && visited.size < SELLER_SCAN_PAGE_LIMIT) {
      const { url, kind, alreadyOpen } = pages.shift();
      if (visited.has(url)) {
        complete = false;
        break;
      }
      visited.add(url);
      if (!alreadyOpen) await chrome.tabs.update(tabId, { url });
      const matchesPage = (current) => {
        if (!dealer) return current === url;
        return kind
          ? scanPageURL(profile, current)
          : supportedDealerCatalog(current)?.sourceProfileUrl === profile &&
              isDealerCatalogHome(current);
      };
      const ineligibleRedirect = (tab) =>
        !tab.pendingUrl && isFacebookMarketplaceIneligible(tab.url);
      const ready = await waitForPage(
        tabId,
        matchesPage,
        25000,
        2000,
        true,
        config.site === "Facebook" ? ineligibleRedirect : undefined,
      );
      if (
        config.site === "Facebook" &&
        isFacebookMarketplaceIneligible((await chrome.tabs.get(tabId))?.url)
      ) {
        blockedReason = "marketplace_ineligible";
        complete = false;
        notify(FACEBOOK_PAGE_ACCESS_MESSAGE);
        break;
      }
      if (!ready) {
        complete = false;
        break;
      }
      if ((await exec(tabId, readerAccessRestriction)) === "rate_limited") {
        blockedReason = "rate_limited";
        complete = false;
        notify(
          `${config.site} paused access because of too many requests. Stopping this source; wait before trying again. Unread listings stay unchanged.`,
        );
        break;
      }
      if (await exec(tabId, isBotCheckPage)) {
        challenged = true;
        if (
          !(await waitForHuman(win, tabId, config.site, notify).catch(() => false)) ||
          !(await waitForPage(tabId, matchesPage, 25000, 2000, true))
        ) {
          blockedReason = "verification_incomplete";
          complete = false;
          break;
        }
      }
      if (config.site === "Whatnot") {
        const scroll = await autoScrollWhatnot(tabId, (state) =>
          notify(
            `Whatnot: loaded ${state.count}${state.expected ? `/${state.expected}` : ""} shop products`,
          ),
        );
        if (!scroll.complete) complete = false;
      }
      const page =
        config.site === "Facebook"
          ? await collectFacebookSeller(tabId, (count) =>
              notify(`Facebook: ${count} listings found`),
            )
          : await exec(tabId, config.collect);
      const stillChallenged = await exec(tabId, isBotCheckPage);
      if (!page || stillChallenged) {
        complete = false;
        challenged = true;
        if (stillChallenged) blockedReason = "verification_incomplete";
        break;
      }
      if (
        page.sourceProfileUrl &&
        page.sourceProfileUrl.replace(/\/$/, "").toLowerCase() !==
          profile.replace(/\/$/, "").toLowerCase()
      ) {
        complete = false;
        break;
      }
      const dealerPageIds =
        dealer && kind
          ? page.items.map((item) => dealerListingId(item.sourceUrl, profile)).filter(Boolean)
          : [];
      if (
        dealer &&
        kind &&
        (!page.recognized ||
          !dealerCatalogHeadingMatches(kind, page.heading) ||
          (page.pageCount !== null && new Set(dealerPageIds).size !== page.pageCount))
      ) {
        complete = false;
        break;
      }
      sellerName ||= page.sellerName || "";
      if (!dealer) expected = Math.max(expected, page.expected || 0);
      for (const item of page.items || []) {
        const id = dealer
          ? dealerListingId(item.sourceUrl, profile)
          : readerForSource(item.sourceUrl)?.idOf(item.sourceUrl);
        if (id)
          items.set(id, {
            ...item,
            ...(dealer?.sections ? { dealerSection: kind } : {}),
            city: item.city || page.city || "",
            state: item.state || page.state || "",
          });
      }
      let nextUrl = page.nextUrl;
      let nextAlreadyOpen = false;
      if (dealer && !kind) {
        if (!page.sections?.length) {
          complete = false;
          break;
        }
        const discovered = new Set();
        for (const section of page.sections) {
          const sectionKind = scanPageURL(profile, section) && dealerCatalogKind(section);
          if (!sectionKind) {
            complete = false;
            break;
          }
          if (dealer.sections && discovered.has(sectionKind)) continue;
          discovered.add(sectionKind);
          pages.push({ url: section, kind: sectionKind });
        }
        if (!complete || dealer.sections?.some((section) => !discovered.has(section))) {
          complete = false;
          break;
        }
      } else if (dealer) {
        const count = sectionCounts.get(kind) || new Set();
        for (const id of dealerPageIds) count.add(id);
        sectionCounts.set(kind, count);
        const total = Math.max(sectionExpected.get(kind) || 0, page.expected || 0);
        sectionExpected.set(kind, total);
        if (!nextUrl && count.size < total && page.nextButton) {
          const before = (await chrome.tabs.get(tabId)).url;
          if (
            (await exec(tabId, dealerClickNextPage)) &&
            (await waitForPage(
              tabId,
              (current) => current !== before && scanPageURL(profile, current),
              25000,
              1500,
              true,
            ))
          ) {
            nextUrl = (await chrome.tabs.get(tabId)).url;
            nextAlreadyOpen = true;
          }
        }
        if (!nextUrl && (count.size !== total || !(total > 0 || page.explicitEnd))) {
          complete = false;
          break;
        }
        termination = "end";
      } else if (config.site === "KSL") {
        if (
          !page.recognized ||
          page.enumerationComplete === false ||
          (page.pageCount > 0 && page.items.length !== page.pageCount)
        ) {
          complete = false;
          break;
        }
        // A missing next link alone is not proof that pagination completed.
        const countReached = expected > 0 && items.size === expected;
        const ended = expected === 0 && page.explicitEnd === true && items.size === 0;
        if (!page.nextUrl && !countReached && !ended) {
          complete = false;
        }
        termination = countReached ? "count" : ended ? "end" : "incomplete";
      } else {
        const countReached = expected > 0 && items.size === expected;
        const ended = expected === 0 && page.explicitEnd === true && items.size === 0;
        if (!countReached && !ended) complete = false;
        termination = countReached ? "count" : ended ? "end" : "incomplete";
      }
      if (nextUrl) {
        if (!scanPageURL(profile, nextUrl) || visited.has(nextUrl)) {
          complete = false;
          break;
        }
        pages.unshift({ url: nextUrl, kind, alreadyOpen: nextAlreadyOpen });
      }
      notify(
        `${config.site}: ${visited.size} profile page(s), ${items.size} source listing(s) discovered`,
      );
    }
    if (pages.length) {
      complete = false;
      notify(
        `${config.site}: scan incomplete — pagination stopped before all pages were read (safety ceiling ${SELLER_SCAN_PAGE_LIMIT}). Unseen listings stay unchanged.`,
      );
    }
  } catch {
    complete = false;
  } finally {
    typeof trackImportReader === "function" && trackImportReader(tabId, false);
    await chrome.windows.remove(win.id).catch(() => {});
  }
  return {
    sourceProfileUrl: profile,
    sellerName,
    blockedReason,
    items: [...items.values()],
    expected,
    pages: visited.size,
    scan: {
      complete,
      challenged,
      termination: complete ? termination : "incomplete",
      unreadable: 0,
    },
  };
}

async function refreshSellerProfiles(
  adminTabId,
  requestId,
  profiles,
  { saveReport, streamReports } = {},
) {
  const send = (payload) => {
    typeof recordImportProgress === "function" && recordImportProgress(payload);
    return chrome.tabs
      .sendMessage(adminTabId, { type: "gemlist-ext-event", payload })
      .catch(() => {});
  };
  const reports = [];
  const blockedSites = new Map();
  for (const profile of profiles) {
    const config = profileScanConfig(profile.sourceProfileUrl);
    typeof updateImportRun === "function" &&
      updateImportRun({
        sourceProfileUrl: profile.sourceProfileUrl,
        label: `${config.site} seller refresh`,
        done: null,
        total: null,
        message: "Reading seller profile…",
      });
    const progress = (message) =>
      send({
        type: "gemlist-fb-refresh-progress",
        requestId,
        sourceProfileUrl: profile.sourceProfileUrl,
        message,
      });
    const report = blockedSites.has(config.site)
      ? {
          sourceProfileUrl: profile.sourceProfileUrl,
          sellerName: "",
          items: [],
          expected: 0,
          pages: 0,
          blockedReason: blockedSites.get(config.site),
          scan: { complete: false, challenged: false, termination: "incomplete", unreadable: 0 },
        }
      : await collectSellerScan(profile.sourceProfileUrl, config, progress);
    typeof updateImportRun === "function" &&
      updateImportRun({
        label: report.sellerName
          ? `${report.sellerName} · ${config.site}`
          : `${config.site} seller refresh`,
      });
    if (report.blockedReason) blockedSites.set(config.site, report.blockedReason);
    const known = new Map(
      (profile.targets || []).map((t) => [readerForSource(t.sourceUrl)?.idOf(t.sourceUrl), t]),
    );
    // Explicit detail retries for existing records even when the grid scan is incomplete.
    const byId = new Map(
      report.items.map((item) => [readerForSource(item.sourceUrl)?.idOf(item.sourceUrl), item]),
    );
    for (const [id, target] of known) if (id && !byId.has(id)) byId.set(id, { ...target });
    const jobs = [...byId.values()].flatMap((item) => {
      const reader = readerForSource(item.sourceUrl);
      const prior = reader ? known.get(reader.idOf(item.sourceUrl)) : null;
      // Sold detail pages may omit title/price; preserve the known identity
      // so their explicit unavailability can still be queued for review.
      if (prior) {
        item.title ||= prior.title;
        if (item.priceCents == null) item.priceCents = prior.priceCents;
      }
      return reader
        ? [
            {
              item,
              ...reader,
              withPhotos: !known.has(reader.idOf(item.sourceUrl)),
              notify: progress,
            },
          ]
        : [];
    });
    let done = 0;
    await readListingJobs(jobs, {
      blockedSites,
      onItemDone: () =>
        send({
          type: "gemlist-fb-refresh-progress",
          requestId,
          sourceProfileUrl: profile.sourceProfileUrl,
          done: ++done,
          total: jobs.length,
        }),
    }).catch(() => {
      report.scan.complete = false;
    });
    const unsupported = byId.size - jobs.length;
    const unreadable =
      unsupported +
      jobs.filter(
        ({ item }) =>
          item.unreadable ||
          item.priceUnknown ||
          (!item.unavailable && (!item.title || item.priceCents == null || !item.description)),
      ).length;
    report.scan.unreadable = unreadable;
    if (unreadable) report.scan.complete = false;
    for (const { item } of jobs) {
      if (
        !item.unavailable &&
        (!item.title || item.priceCents == null || !item.description) &&
        !item.unreadable
      ) {
        item.unreadable = true;
        item.unreadableReason = "price_or_details_missing";
      }
    }
    const results = jobs
      .filter(
        ({ item }) =>
          !item.unreadable &&
          !item.priceUnknown &&
          (item.unavailable || (item.title && item.priceCents != null && item.description)) &&
          !item.auction,
      )
      .map(({ item }) => ({
        ...config.map(item),
        unavailable: item.unavailable === true,
        sold: item.sold === true,
      }));
    const result = {
      sourceProfileUrl: report.sourceProfileUrl,
      sellerName: report.sellerName,
      scan: report.scan,
      sourceIssue: blockedSites.get(config.site),
      scanned: jobs.length,
      readable: results.length,
      skipped: jobs.filter(({ item }) => item.auction).length,
      discovered: report.items.length,
      expected: report.expected,
      seenUrls: [
        ...new Set([
          ...report.items.map((i) => i.sourceUrl),
          ...jobs
            .filter(({ item }) => !item.unreadable && !item.unavailable)
            .map(({ item }) => item.sourceUrl),
        ]),
      ],
      results,
      unreadableReasons: refreshUnreadableReasons(
        [...byId.values()].map((i) => i.sourceUrl),
        jobs,
      ),
    };
    // Commit before delivery so navigating away can't lose a completed seller.
    await saveReport?.(result);
    if (!streamReports) reports.push(result);
    await send({ type: "gemlist-fb-profile-result", requestId, report: result });
  }
  await send({ type: "gemlist-fb-refresh-result", requestId, reports });
}
