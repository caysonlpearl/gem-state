import { createFileRoute } from "@tanstack/react-router";

import { brand } from "@/config/brand";
import { browseSitemapPaths } from "@/lib/browse-sitemap";
import { withCatalogReadDeadline } from "@/lib/catalog-read-deadline";
import {
  canonicalPagePath,
  isSitemapAllowedPath,
  isSeoTestListing,
  hasCurrentHomeCache,
} from "@/lib/seo-policy";
import { guides } from "@/content/guides";
import { dealerSitemapEntries } from "@/lib/dealer-sitemap.server";
import { listingPath } from "@/lib/listing-url";
import { isIndexablePartnerDetail } from "@/lib/partner-seo";
import {
  fetchLiveListings,
  tallyLandingPages,
  landingPathsFor,
  isUncategorizedPlaceHub,
} from "@/lib/landing-pages.server";
import { vehicleLandingReferences } from "@/lib/vehicle-sitemap";
import { reportMonthOf } from "@/lib/market-stats";
import { MARKET_REPORT_MIN_LISTINGS } from "@/lib/market-report.functions";
import { newsSitemapArchivePageCount, newsSitemapArticles } from "@/lib/editorial.functions";
import { publicServerClient } from "@/lib/supabase-public.server";
import { shortCache, PUBLIC_PAGE_CACHE_MS } from "@/lib/short-cache.server";
import { isReleaseQaListing } from "@/lib/classifieds.functions";
import { serveSitemap } from "@/lib/sitemap-snapshot.server";

const STATIC_PATHS: { path: string; changefreq: string; priority: string }[] = [
  { path: "/", changefreq: "daily", priority: "1.0" },
  { path: "/browse", changefreq: "daily", priority: "0.9" },
  { path: "/sell", changefreq: "monthly", priority: "0.6" },
  { path: "/safety", changefreq: "monthly", priority: "0.5" },
  { path: "/firearms-safety", changefreq: "monthly", priority: "0.5" },
  { path: "/glossary", changefreq: "monthly", priority: "0.5" },
  { path: "/guides", changefreq: "weekly", priority: "0.6" },
  { path: "/news", changefreq: "daily", priority: "0.7" },
  { path: "/news/about", changefreq: "monthly", priority: "0.4" },
  { path: "/policies", changefreq: "monthly", priority: "0.3" },
  { path: "/contact", changefreq: "yearly", priority: "0.3" },
  { path: "/advertise", changefreq: "monthly", priority: "0.5" },
  { path: "/for-dealers", changefreq: "monthly", priority: "0.5" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
];

function xmlEscape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function urlEntry(
  path: string,
  extra: { lastmod?: string; changefreq?: string; priority?: string },
) {
  const parts = [`<loc>${xmlEscape(`${brand.urls.siteUrl}${path}`)}</loc>`];
  if (extra.lastmod) parts.push(`<lastmod>${extra.lastmod.slice(0, 10)}</lastmod>`);
  if (extra.changefreq) parts.push(`<changefreq>${extra.changefreq}</changefreq>`);
  if (extra.priority) parts.push(`<priority>${extra.priority}</priority>`);
  return { path, xml: `  <url>${parts.join("")}</url>` };
}

async function productPageEntries() {
  const client = publicServerClient();
  const entries: ReturnType<typeof urlEntry>[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await withCatalogReadDeadline(
      client
        .from("products")
        .select("slug,name,updated_at")
        .eq("status", "published")
        .eq("is_demo", false)
        .order("id")
        .range(offset, offset + pageSize - 1),
    );
    if (error) throw new Error("Public product pages could not be read.");
    for (const product of data ?? []) {
      if (
        product.slug &&
        product.slug.length <= 120 &&
        !isSeoTestListing(product.name) &&
        !isReleaseQaListing({ products: product })
      ) {
        entries.push(
          urlEntry(`/products/${encodeURIComponent(product.slug)}`, {
            lastmod: product.updated_at,
          }),
        );
      }
    }
    if ((data?.length ?? 0) < pageSize) return entries;
  }
}

function browseSitemapSources() {
  return shortCache("sitemap-browse-sources", PUBLIC_PAGE_CACHE_MS, async () => {
    const [{ adzunaCards }, { merchandiseCards }] = await Promise.all([
      import("@/lib/adzuna-listings.server"),
      import("@/lib/avantlink-listings.server"),
    ]);
    const [jobs, retailer] = await Promise.all([
      adzunaCards({ sort: "newest" }, undefined, { searchCacheOnly: true }),
      merchandiseCards({ sort: "newest" }),
    ]);
    const retailerCategoryTotals = new Map<string, number>();
    if (retailer.limited) {
      // A category's own result window can reach products that the combined
      // Browse window does not. Use the same saved data and category filters.
      for (const category of ["apparel-accessories", "outdoor-sporting", "tools-equipment"]) {
        const result = await merchandiseCards({ category, sort: "newest" });
        retailerCategoryTotals.set(category, result.cards.length);
      }
    }
    return { jobs: jobs.length, retailer: retailer.cards, retailerCategoryTotals };
  });
}

function xmlResponse(entries: ReturnType<typeof urlEntry>[]) {
  const uniqueEntries = new Map<string, string>();
  for (const { path, xml } of entries) {
    if (!isSitemapAllowedPath(path.split("?")[0] ?? path)) continue;
    uniqueEntries.set(path, xml);
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...uniqueEntries.values()].join("\n")}\n</urlset>\n`;
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-if-error=600",
      "X-Bluebird-Sitemap-URLs": String(uniqueEntries.size),
      "X-Bluebird-Sitemap-Revision": "public-pages-v2",
    },
  });
}

function unavailable(stage: string) {
  // Fixed stage names only; never expose backend errors, keys or request data.
  return new Response("Sitemap unavailable", {
    status: 503,
    headers: {
      "Cache-Control": "no-store",
      "Retry-After": "120",
      "X-Bluebird-Sitemap-Stage": stage,
    },
  });
}

/** Saved vehicle inventory, read once more before the sitemap gives up on it. */
async function vehicleSources() {
  const [{ dealerFeedCards }, { cachedRegionalMarketCheckCards }, { mergeDealerFeedVehicles }] =
    await Promise.all([
      import("@/lib/dealer-feed.server"),
      import("@/lib/marketcheck.server"),
      import("@/lib/dealer-feed-contract"),
    ]);
  const [direct, regional] = await Promise.all([
    dealerFeedCards({}),
    cachedRegionalMarketCheckCards(),
  ]);
  return {
    directVehicles: direct,
    cachedVehicles: mergeDealerFeedVehicles(direct.cards, regional.all, direct.dealers),
    browseVehicles: mergeDealerFeedVehicles(direct.cards, regional.defaultState, direct.dealers),
  };
}

/** A complete sitemap is reused for a short time and kept as the last good copy. */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const listingsOnly = new URL(request.url).searchParams.get("scope") === "listings";
          const served = await serveSitemap(listingsOnly ? "listings" : "full", async () => {
            const response = await buildSitemap(listingsOnly);
            if (response.status !== 200)
              return { stage: response.headers.get("X-Bluebird-Sitemap-Stage") ?? "build" };
            return {
              xml: await response.text(),
              urls: Number(response.headers.get("X-Bluebird-Sitemap-URLs")),
            };
          });
          if (!("snapshot" in served)) return unavailable(served.stage);
          return new Response(served.snapshot.xml, {
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control": "public, max-age=300, stale-if-error=600",
              "X-Bluebird-Sitemap-URLs": String(served.snapshot.urls),
              "X-Bluebird-Sitemap-Revision": "public-pages-v2",
              "X-Bluebird-Sitemap-Generated": new Date(served.snapshot.generatedAt).toISOString(),
              "X-Bluebird-Sitemap-Source": served.source,
            },
          });
        } catch {
          return unavailable("build");
        }
      },
    },
  },
});

export async function buildSitemap(listingsOnly: boolean): Promise<Response> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const live = await shortCache("sitemap-native-listings", PUBLIC_PAGE_CACHE_MS, async () => {
    const rows = await fetchLiveListings(supabaseAdmin);
    if (!rows) throw new Error("Native listing inventory could not be read.");
    return rows;
  }).catch(() => null);
  if (!live) return unavailable("native-inventory");
  const listings = live;
  // Public browse includes cached dealer/private vehicles that are not asks.
  // Reuse that cache without provider requests or writes. Failure is not an empty catalog.
  const vehicles = await vehicleSources()
    .catch(() => vehicleSources())
    .catch(() => null);
  if (!vehicles) return unavailable("vehicles");
  const { directVehicles, cachedVehicles, browseVehicles } = vehicles;
  let cachedHomes, cachedJobCards, cachedPets;
  try {
    const [homes, jobs, pets] = await Promise.all([
      import("@/lib/openwebninja-listings.server").then((module) =>
        module.openWebNinjaCards({ category: "other-real-estate", state: "ID" }),
      ),
      import("@/lib/adzuna.server").then((module) => module.cachedJobs()),
      import("@/lib/rescuegroups.server").then((module) => module.cachedRescueGroupsCards()),
    ]);
    if (jobs.status !== "ok") return unavailable("jobs");
    const { adzunaCard, removedPartnerJobIds } = await import("@/lib/adzuna-listings.server");
    cachedHomes = homes;
    const jobCards = jobs.jobs.map(adzunaCard);
    const removedJobs = new Set<string>();
    for (let offset = 0; offset < jobCards.length; offset += 200) {
      const ids = jobCards.slice(offset, offset + 200).map((card) => card.id);
      for (const id of await removedPartnerJobIds(ids, { requireSuccessfulRead: true }))
        removedJobs.add(id);
    }
    cachedJobCards = jobCards.filter((card) => !removedJobs.has(card.id));
    cachedPets = pets.filter((card) =>
      Boolean(card.city && card.state && card.externalPet?.orgName && card.externalPet.sourceUrl),
    );
  } catch {
    return unavailable("provider-inventory");
  }
  const retailCatalog = await import("@/lib/retail-comparison.server")
    .then(({ savedRetailProducts }) => savedRetailProducts(listings))
    .catch(() => null);
  if (!retailCatalog) return unavailable("retail-products");
  const merchandisePaths = await import("@/lib/merchandise-sitemap.server")
    .then(({ merchandiseSitemapPaths }) =>
      shortCache("sitemap-merchandise", PUBLIC_PAGE_CACHE_MS, merchandiseSitemapPaths),
    )
    .catch(() => null);
  if (!merchandisePaths) return unavailable("merchandise");
  const listingEntries = [
    ...merchandisePaths.map((path) => urlEntry(path, { priority: "0.7" })),
    ...cachedJobCards
      .filter((card) => isIndexablePartnerDetail(card))
      .map((card) => urlEntry(listingPath(card), { priority: "0.7" })),
    ...[...cachedVehicles, ...cachedHomes, ...cachedPets].map((card) =>
      urlEntry(listingPath(card), { priority: "0.7" }),
    ),
    ...[...retailCatalog.values()]
      .filter(({ card, product }) => isIndexablePartnerDetail({ ...card, retailProduct: product }))
      .map(({ card }) => urlEntry(listingPath(card), { priority: "0.7" })),
    ...listings.map((row) => {
      const details = Array.isArray(row.classified_listing_details)
        ? row.classified_listing_details[0]
        : row.classified_listing_details;
      return urlEntry(
        listingPath({ id: row.id, title: row.products?.name ?? "", city: details?.city }),
        { lastmod: row.updated_at, priority: "0.7" },
      );
    }),
  ];
  if (listingsOnly) return xmlResponse(listingEntries);

  const dealers = await dealerSitemapEntries(supabaseAdmin, listings);
  if (!dealers) return unavailable("dealers");

  const [directoryReferences, products, browseSources] = await Promise.all([
    import("@/lib/service-directory.server")
      .then((module) =>
        shortCache("sitemap-directory", PUBLIC_PAGE_CACHE_MS, module.directorySeoReferences),
      )
      .catch(() => null),
    shortCache("sitemap-product-pages", PUBLIC_PAGE_CACHE_MS, productPageEntries).catch(() => null),
    browseSitemapSources().catch(() => null),
  ]);
  if (!directoryReferences) return unavailable("directory");
  if (!products) return unavailable("products");
  if (!browseSources) return unavailable("browse");

  const pages = tallyLandingPages(listings);
  for (const reference of vehicleLandingReferences(cachedVehicles)) {
    // City/region hubs show dealer-feed vehicles, not MarketCheck inventory.
    const placeHubs = reference.id.startsWith("dealerfeed-");
    for (const { path, minimum } of landingPathsFor(reference.categorySlug, reference.details)) {
      if (!placeHubs && isUncategorizedPlaceHub(path)) continue;
      // Seen dates qualify freshness but are not content-modification timestamps.
      pages.add(path, reference.createdAt, "", minimum);
    }
  }

  for (const card of [...cachedHomes, ...cachedJobCards, ...cachedPets]) {
    const details = {
      city: card.city,
      state: card.state,
      region: card.region,
      vehicle_make: null,
      vehicle_model: null,
      home_mode: card.home?.mode,
      home_property_type: card.home?.propertyType,
      job_employment_type: card.job?.employmentType,
    };
    // Homes stay on homes pages; jobs and pets also appear on city/region hubs.
    const placeHubs = card.categorySlug !== "other-real-estate";
    for (const { path, minimum } of landingPathsFor(card.categorySlug, details)) {
      if (!placeHubs && isUncategorizedPlaceHub(path)) continue;
      pages.add(path, card.createdAt, "", minimum, hasCurrentHomeCache(card));
    }
  }
  for (const row of directoryReferences) {
    // Count every saved business toward the broad service collections,
    // while each focused trade uses the same primary/secondary taxonomy.
    // Directory businesses are not part of uncategorized city/region hubs.
    const paths = new Map<string, number>();
    for (const trade of new Set([row.trade, ...row.trades])) {
      for (const { path, minimum } of landingPathsFor("services", {
        city: row.city,
        state: row.state,
        region: null,
        vehicle_make: null,
        vehicle_model: null,
        service_subcategory: trade,
      })) {
        if (isUncategorizedPlaceHub(path)) continue;
        paths.set(path, minimum);
      }
    }
    for (const [path, minimum] of paths)
      pages.add(path, row.verifiedAt ?? row.createdAt, "", minimum);
  }
  const sellerLastmod = new Map<string, string>();
  for (const row of listings) {
    if (!sellerLastmod.has(row.seller_id)) sellerLastmod.set(row.seller_id, row.updated_at);
  }

  const sellerIds = Array.from(sellerLastmod.keys());
  const sellerSlugs = new Map<string, string>();
  for (let i = 0; i < sellerIds.length; i += 500) {
    const { data: sellers, error } = await supabaseAdmin
      .from("seller_profiles")
      .select("user_id, slug")
      .in("user_id", sellerIds.slice(i, i + 500))
      .eq("status", "active");
    if (error) return unavailable("sellers");
    for (const seller of sellers ?? []) sellerSlugs.set(seller.user_id, seller.slug);
  }

  // Monthly market reports: this month's once enough listings are live,
  // and past months whose saved report passed the same bar.
  const reportMonths: { month: string; lastmod?: string }[] = [];
  const currentMonth = reportMonthOf(new Date());
  if (listings.length >= MARKET_REPORT_MIN_LISTINGS) reportMonths.push({ month: currentMonth });
  type SavedReport = { month: string; updated_at: string; live: number };
  const reportPageSize = 500;
  for (let offset = 0; ; offset += reportPageSize) {
    const { data: savedReports, error: reportsError } = await withCatalogReadDeadline<{
      data: SavedReport[] | null;
      error: unknown;
    }>(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Report snapshots are outside generated types.
      (supabaseAdmin as any)
        .from("market_report_snapshots")
        .select("month, updated_at, report->totals->live")
        .neq("month", currentMonth)
        .order("month")
        .range(offset, offset + reportPageSize - 1),
    );
    if (reportsError) return unavailable("market-reports");
    for (const saved of savedReports ?? []) {
      if (Number(saved.live) >= MARKET_REPORT_MIN_LISTINGS)
        reportMonths.push({ month: saved.month, lastmod: saved.updated_at });
    }
    if ((savedReports?.length ?? 0) < reportPageSize) break;
  }

  let articles, newsPages;
  try {
    [articles, newsPages] = await Promise.all([
      newsSitemapArticles(),
      newsSitemapArchivePageCount(),
    ]);
  } catch {
    return unavailable("articles");
  }

  const browseCollections = browseSitemapPaths({
    ...browseSources,
    native: listings.map((row) => {
      const details = Array.isArray(row.classified_listing_details)
        ? row.classified_listing_details[0]
        : row.classified_listing_details;
      return {
        title: row.products?.name,
        categorySlug: row.products?.categories?.slug,
        itemDetails: {
          ...(details?.item_type && { itemType: details.item_type }),
          ...(details?.listing_type && { listingType: details.listing_type }),
        },
        vehicle: {
          make: details?.vehicle_make,
          model: details?.vehicle_model,
          year: details?.vehicle_year,
          bodyStyle: details?.vehicle_body_style,
        },
        home: { mode: details?.home_mode },
      };
    }),
    vehicles: browseVehicles,
    directVehicles: directVehicles.cards,
    homes: cachedHomes,
    adoptions: cachedPets,
    directory: directoryReferences.length,
  }).map((path) => urlEntry(path, { changefreq: "daily", priority: "0.7" }));
  const entries = [
    ...listingEntries,
    ...products,
    ...browseCollections,
    ...Array.from({ length: Math.max(0, newsPages - 1) }, (_, index) =>
      urlEntry(canonicalPagePath("/news", { page: index + 2 }), { changefreq: "daily" }),
    ),
    ...directoryReferences
      .filter((row) => row.indexable)
      .map((row) => urlEntry(listingPath(row), { priority: "0.6" })),
    ...articles.map((article) =>
      urlEntry(`/news/${article.slug}`, {
        lastmod: article.modifiedAt,
        changefreq: "weekly",
        priority: "0.7",
      }),
    ),
    ...STATIC_PATHS.filter(({ path }) => isSitemapAllowedPath(path)).map(
      ({ path, changefreq, priority }) => urlEntry(path, { changefreq, priority }),
    ),
    ...reportMonths.map(({ month, lastmod }) =>
      urlEntry(`/idaho/market-report/${month}`, {
        lastmod,
        changefreq: "weekly",
        priority: "0.7",
      }),
    ),
    ...guides.map((guide) =>
      urlEntry(`/guides/${guide.slug}`, { lastmod: guide.reviewed, priority: "0.7" }),
    ),
    ...pages
      .passing()
      .map(([path, info]) =>
        urlEntry(path, { lastmod: info.lastmod, changefreq: "daily", priority: "0.8" }),
      ),
    ...directVehicles.dealers
      .filter((dealer) => directVehicles.cards.some((card) => card.dealer?.slug === dealer.slug))
      .map((dealer) =>
        urlEntry(`/dealers/${encodeURIComponent(dealer.slug)}`, {
          changefreq: "daily",
          priority: "0.5",
        }),
      ),
    ...dealers.map(({ path, lastmod }) =>
      urlEntry(path, { lastmod, changefreq: "daily", priority: "0.5" }),
    ),
    ...Array.from(sellerLastmod.entries())
      .filter(([sellerId]) => sellerSlugs.has(sellerId))
      .map(([sellerId, lastmod]) =>
        urlEntry(`/sellers/${encodeURIComponent(sellerSlugs.get(sellerId) ?? "")}`, {
          lastmod,
          priority: "0.5",
        }),
      ),
  ];

  return xmlResponse(entries);
}
