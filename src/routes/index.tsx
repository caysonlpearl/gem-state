import { WebsiteSearch } from "@/components/marketplace/WebsiteSearch";
import { MarketplaceVehicleLeadHeader } from "@/components/classifieds/MarketplaceVehicleLeadHeader";
import { parseLocationSearch } from "@/lib/location-search";
import { headlineOptions } from "@/config/homepage-headlines";
import { MarketplaceListingSection } from "@/components/classifieds/MarketplaceListingSection";
import { MarketplaceHero } from "@/components/classifieds/MarketplaceHero";
import { homepageOnlineRows } from "@/lib/homepage-listing-rows";
import { selectDiscoveryCards } from "@/lib/discovery-ranking";
import { homepageListingImage } from "@/lib/listing-card-image";
import { afterLeadPaint } from "@/lib/lead-paint-ready";
import { allocateHomepageRows, HOMEPAGE_ROW_SIZE } from "@/lib/homepage-initial-payload";
import { HomepageCardPhotos } from "@/components/classifieds/ListingCardView";
import { seasonalThemes } from "@/lib/seasonal-listings";
import { requestHomepageLocation } from "@/lib/homepage-geolocation";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  QueryErrorResetBoundary,
  queryOptions,
  useQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ArrowRight, MagnifyingGlass, Crosshair, MapPin } from "@phosphor-icons/react";

import { brand } from "@/config/brand";
import {
  classifiedCategories,
  nearestClassifiedCity,
  isWithinClassifiedRadius,
  usStates,
} from "@/config/classifieds";
import { CategoryArtwork } from "@/components/classifieds/CategoryIcon";
import { HomeCategoryShortcuts } from "@/components/classifieds/HomeCategoryShortcuts";
import { HomeLocationSheet } from "@/components/classifieds/HomeLocationSheet";
import { HomeSearchDropdown } from "@/components/classifieds/HomeSearchDropdown";
import { ListingCard } from "@/components/classifieds/ListingCard";
import { ListingPreviewRail } from "@/components/classifieds/ListingPreviewRail";
import { HomepageForYouRow } from "@/components/community/ShoppingExperience";
import { BluebirdEmptyState } from "@/components/layout/BluebirdEmptyState";
import type { LocationPoint } from "@/components/classifieds/LocationRadiusPicker";
import {
  browseClassifieds,
  getClassifiedsHome,
  getClassifiedsHomeLead,
  getClassifiedsHomeFeed,
  getClassifiedsSearchTotal,
  type ClassifiedsHome,
} from "@/lib/classifieds.functions";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { trackEvent } from "@/lib/analytics";
import { PUBLIC_PAGE_STALE_MS } from "@/lib/query-freshness";
import { jsonLdScript, siteStructuredData } from "@/lib/structured-data";

const locationActionClass =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-card/95 px-2 py-2 text-[11px] font-semibold sm:px-3.5 sm:text-xs text-primary shadow-sm transition-colors hover:border-primary/60 hover:bg-card disabled:cursor-wait disabled:opacity-60";

const homeQuery = queryOptions({
  queryKey: ["classifieds-home"],
  staleTime: PUBLIC_PAGE_STALE_MS,
  queryFn: () => getClassifiedsHome(),
});

const homeLeadQuery = queryOptions({
  queryKey: ["classifieds-home-lead", "cars-trucks"],
  staleTime: PUBLIC_PAGE_STALE_MS,
  queryFn: () => getClassifiedsHomeLead(),
});

export const Route = createFileRoute("/")({
  // Both reads use the same saved CDN snapshot. Settle them before rendering
  // so every initial row is in the HTML and hydration reuses the loaded data.
  // This never refreshes inventory or calls a listing provider.
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.prefetchQuery(homeQuery),
      context.queryClient.prefetchQuery(homeLeadQuery),
    ]);
    const home = context.queryClient.getQueryData(homeQuery.queryKey);
    const lead = context.queryClient.getQueryData(homeLeadQuery.queryKey);
    const firstCard =
      home?.forYouFallback?.[0] ?? lead?.motors.find((listing) => listing.state === "ID");
    return { leadImageUrl: firstCard ? homepageListingImage(firstCard, true) : null };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${brand.name} — Idaho classifieds for cars, trucks and more` },
      {
        name: "description",
        content:
          "Search Idaho classifieds for cars, trucks, RVs, trailers, tools, furniture and outdoor gear. Buy from local sellers or post your own listing.",
      },
      { property: "og:title", content: `${brand.name} — Idaho's local marketplace` },
      {
        property: "og:description",
        content:
          "Cars, trucks and everyday classifieds from sellers across the Treasure Valley and the rest of Idaho.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://images.craigslist.org" },
      ...(loaderData?.leadImageUrl
        ? [
            {
              rel: "preload",
              as: "image",
              href: loaderData.leadImageUrl,
              fetchPriority: "high" as const,
            },
          ]
        : []),
    ],
    scripts: [jsonLdScript(siteStructuredData())],
  }),
  component: Homepage,
});

const seeAll =
  "inline-flex min-h-11 shrink-0 items-center gap-1 text-[12.5px] font-semibold text-primary hover:underline";

const HOMEPAGE_LEAD_SLOW_NOTICE_MS = 8_000;

const homepageCategoryHighlights = [
  { slug: "firearms", name: "Firearms" },
  { slug: "pets", name: "Pets" },
  { slug: "furniture", name: "Furniture" },
  { slug: "electronics", name: "Electronics" },
  { slug: "industrial", name: "Industrial" },
  { slug: "tools-equipment", name: "Tools" },
] as const;

type HomepageBrowseSearch = {
  allCategories?: boolean;
  q?: string;
  category?: string;
  group?: "motors";
  bodyStyle?: string;
  homeTab?: "buy" | "build" | "rent";
  jobEmploymentType?: string;
  priceMax?: number;
  city?: string;
  state?: string;
  region?: string;
  postalCode?: string;
  radiusMiles?: number;
  latitude?: number;
  longitude?: number;
};

const headlineStorageKey = "gem-state-classifieds:last-headline";
const headlineWindowKey = "gem-state-classifieds:last-headline=";

function pickHeadlineItems() {
  if (typeof window === "undefined") return headlineOptions[0];

  let previous: string | null = null;
  try {
    previous = window.localStorage.getItem(headlineStorageKey);
  } catch {
    previous = window.name.startsWith(headlineWindowKey)
      ? window.name.slice(headlineWindowKey.length)
      : null;
  }

  const available = headlineOptions.filter((option) => option.join("|") !== previous);
  const selected = available[Math.floor(Math.random() * available.length)] ?? headlineOptions[0];
  try {
    window.localStorage.setItem(headlineStorageKey, selected.join("|"));
  } catch {
    window.name = `${headlineWindowKey}${selected.join("|")}`;
  }
  return selected;
}

function Homepage() {
  return (
    <HomepageCardPhotos.Provider value={true}>
      <Home />
    </HomepageCardPhotos.Provider>
  );
}

function Home() {
  const { data: home } = useQuery({ ...homeQuery, enabled: false, throwOnError: false });
  const forYouFallback = home?.forYouFallback ?? [];
  const [leadPainted, setLeadPainted] = useState(false);
  const onLeadPainted = useCallback(() => setLeadPainted(true), []);
  const navigate = useNavigate();
  const [headlineItems, setHeadlineItems] = useState<(typeof headlineOptions)[number]>(
    headlineOptions[0],
  );
  // The server-rendered headline stays put for the first paint (it's the
  // page's largest text, so swapping it on load delays LCP); the entrance
  // animation only plays on later rotations.
  const [headlineRotated, setHeadlineRotated] = useState(false);
  const headlineRef = useRef<HTMLHeadingElement>(null);
  // Fit the words inside the reserved headline shape without moving the
  // search or listing row when a longer phrase rotates into view.
  useEffect(() => {
    const h = headlineRef.current;
    if (!h) return;
    const fit = () => {
      const inner = h.firstElementChild as HTMLElement | null;
      if (!inner) return;
      inner.style.fontSize = "";
      const desktop = window.innerWidth >= 1200;
      if (window.innerWidth >= 640 && !desktop) return;
      let size = 1;
      const minimum = desktop ? 0.9 : 0.7;
      while (
        (h.scrollWidth > h.clientWidth + 1 || h.scrollHeight > h.clientHeight + 1) &&
        size > minimum
      ) {
        size -= 0.02;
        inner.style.fontSize = `${size}em`;
      }
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [headlineItems]);
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [radiusMiles, setRadiusMiles] = useState(25);
  const [mapPoint, setMapPoint] = useState<LocationPoint>();
  const [mapOpen, setMapOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [searchCountReady, setSearchCountReady] = useState(false);
  useEffect(() => afterLeadPaint(null, () => setSearchCountReady(true)), []);
  const unfilteredSearch = !term.trim() && !category && !location && !mapPoint;
  const { data: searchTotal } = useQuery({
    queryKey: ["classifieds-search-total"],
    queryFn: () => getClassifiedsSearchTotal(),
    enabled: searchCountReady && unfilteredSearch,
    staleTime: PUBLIC_PAGE_STALE_MS,
    retry: false,
  });
  const searchAll =
    unfilteredSearch && searchTotal != null
      ? `Search all ${searchTotal.toLocaleString("en-US")}`
      : null;
  const searchListingLabel = searchTotal === 1 ? "listing" : "listings";
  const manualLocationRef = useRef(false);

  const locateVisitor = useCallback(
    async (automatic: boolean, active: () => boolean = () => true) => {
      setLocating(true);
      const point = await requestHomepageLocation(
        {
          geolocation: navigator.geolocation,
          permissions: navigator.permissions,
          storage: (() => {
            try {
              return window.localStorage;
            } catch {
              return undefined;
            }
          })(),
        },
        automatic,
      );
      if (!active()) return;
      setLocating(false);
      // A late GPS result must not replace a city the visitor just selected.
      if (manualLocationRef.current) return;
      if (!point) {
        if (!automatic) toast.info("Enter a city, or allow location access in your browser.");
        return;
      }
      const nearest = nearestClassifiedCity(point.latitude, point.longitude);
      const city = nearest && nearest.distanceMiles <= 20 ? nearest.city : undefined;
      setMapPoint({ ...point, city });
      setLocation(city ?? "");
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void locateVisitor(true, () => active);
    return () => {
      active = false;
    };
  }, [locateVisitor]);

  useEffect(() => {
    void trackEvent("page_view", { route: "/" });

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let firstRotation = true;
    const headlineRotation = window.setInterval(() => {
      setHeadlineRotated(true);
      // First change: something other than what this visitor saw last time.
      if (firstRotation) {
        firstRotation = false;
        setHeadlineItems(pickHeadlineItems());
        return;
      }
      setHeadlineItems((current) => {
        const currentIndex = headlineOptions.findIndex(
          (option) => option.join("|") === current.join("|"),
        );
        const next =
          headlineOptions[(currentIndex + 1) % headlineOptions.length] ?? headlineOptions[0];
        try {
          window.localStorage.setItem(headlineStorageKey, next.join("|"));
        } catch {
          window.name = `${headlineWindowKey}${next.join("|")}`;
        }
        return next;
      });
    }, 6500);

    return () => window.clearInterval(headlineRotation);
  }, []);

  // The hero fields prepare a search; changing them (or receiving GPS) must
  // never shrink the homepage's saved statewide inventory or its row links.
  const where = homeLocation("", undefined, 25);
  const shoppingArea = useMemo(
    () => homeLocation(location, mapPoint, radiusMiles),
    [location, mapPoint, radiusMiles],
  );
  const submitSearch = (q: string, selectedCategory = category) => {
    const locationSearch = parseLocationSearch(location);
    void navigate({
      to: "/browse",
      search: {
        ...(q.trim() ? { q: q.trim() } : {}),
        ...(selectedCategory ? { category: selectedCategory } : {}),
        ...locationSearch,
        ...(locationSearch.city || mapPoint ? { radiusMiles } : {}),
        ...(mapPoint ? { latitude: mapPoint.latitude, longitude: mapPoint.longitude } : {}),
      },
    });
  };

  return (
    <main
      className="mx-auto max-w-[1360px] px-4 pb-16 sm:px-6"
      data-public-home-ready={forYouFallback.length > 0 ? "true" : undefined}
    >
      <HomeCategoryShortcuts />
      <MarketplaceHero items={headlineItems} rotated={headlineRotated} headingRef={headlineRef}>
        <form
          className="floating-card mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-1.5 border border-brand-blue/15 ring-1 ring-brand-warm/10 p-1.5 sm:mt-5 sm:gap-2 sm:p-2 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] sm:p-3"
          onSubmit={(event) => {
            event.preventDefault();
            submitSearch(term);
          }}
        >
          <div className="relative block">
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <WebsiteSearch
              value={term}
              onValueChange={setTerm}
              onSearch={submitSearch}
              onCategory={(slug) => submitSearch("", slug)}
              placeholder="Search listings"
              aria-label="Search listings"
              className="h-11 w-full rounded-full border-0 bg-transparent pl-9 sm:h-12 pr-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>
          <div className="hidden sm:block">
            <HomeSearchDropdown
              value={category}
              onChange={setCategory}
              label="Category"
              placeholder="All categories"
              options={[
                { value: "", label: "All categories" },
                ...classifiedCategories.map((option) => ({
                  value: option.slug,
                  label: option.name,
                })),
              ]}
            />
          </div>
          <button
            type="submit"
            aria-label={searchAll ? `${searchAll} ${searchListingLabel}` : undefined}
            className="h-11 whitespace-nowrap rounded-full bg-primary px-3 text-[13px] font-semibold text-primary-foreground shadow-sm transition-transform hover:scale-[1.02] sm:h-12 sm:px-5"
          >
            {searchAll ?? "Search"}
            {searchAll && <span className="hidden sm:inline"> {searchListingLabel}</span>}
          </button>
        </form>
        <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs sm:mt-4 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <span className="hidden font-semibold text-foreground sm:inline">
            Search area: {shoppingArea.locationSummary}
          </span>
          <button
            type="button"
            disabled={locating}
            onClick={() => {
              manualLocationRef.current = false;
              void locateVisitor(false);
            }}
            className={locationActionClass}
          >
            <Crosshair size={16} className="shrink-0" aria-hidden="true" />
            {locating ? "Locating…" : "Use my location"}
          </button>
          <button
            type="button"
            onClick={() => {
              manualLocationRef.current = true;
              setMapOpen(true);
            }}
            className={`${locationActionClass} min-w-0`}
            aria-haspopup="dialog"
            aria-expanded={mapOpen}
            aria-label="City or ZIP"
          >
            <MapPin size={16} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{location || (mapPoint ? "Map area" : "City or ZIP")}</span>
          </button>
        </div>
      </MarketplaceHero>
      <HomeLocationSheet
        open={mapOpen}
        onOpenChange={setMapOpen}
        value={location}
        point={mapPoint}
        radiusMiles={radiusMiles}
        onApply={(selection) => {
          manualLocationRef.current = true;
          setLocation(selection.value);
          setMapPoint(selection.point);
          setRadiusMiles(selection.radiusMiles);
        }}
      />
      <HomepageForYouRow
        fallback={forYouFallback}
        candidates={[...forYouFallback, ...(home?.recent ?? []), ...(home?.motors ?? [])]}
        context={{
          term,
          category,
          matchesArea: location || mapPoint ? shoppingArea.matchesLocation : undefined,
        }}
      />

      {/* All initial rows are ready before rendering; photos below the first
          row remain lazy-loaded so they do not compete with its main image. */}
      <QueryErrorResetBoundary>
        {({ reset }) => (
          <HomepageLeadErrorBoundary onReset={reset} where={where} onUnavailable={onLeadPainted}>
            <Suspense fallback={<HomepageLeadLoading where={where} />}>
              <HomepageLeadVehicles
                where={where}
                onPainted={onLeadPainted}
                prioritizePhoto={!forYouFallback[0]?.imageUrl}
              />
            </Suspense>
          </HomepageLeadErrorBoundary>
        )}
      </QueryErrorResetBoundary>
      <HomepageSections where={where} leadPainted={leadPainted} />
    </main>
  );
}

/** Everything the page derives from the visitor's chosen location. */
function homeLocation(location: string, mapPoint: LocationPoint | undefined, radiusMiles: number) {
  const parsedLocation = parseLocationSearch(location);
  const matchesLocation = (
    listing: Pick<ClassifiedsHome["recent"][number], "postalCode" | "city" | "state" | "region">,
  ) => {
    if (parsedLocation.postalCode) {
      return (listing.postalCode ?? "").startsWith(parsedLocation.postalCode);
    }
    if (parsedLocation.city || mapPoint) {
      return isWithinClassifiedRadius({
        city: parsedLocation.city,
        cityState: parsedLocation.state,
        listingCity: listing.city,
        listingState: listing.state,
        latitude: mapPoint?.latitude,
        longitude: mapPoint?.longitude,
        radiusMiles,
      });
    }
    if (parsedLocation.region) return listing.region === parsedLocation.region;
    if (parsedLocation.state) return listing.state === parsedLocation.state;
    // The homepage promise is local by default. Broader browsing remains
    // available through the optional state/region controls on browse.
    return listing.state === "ID";
  };
  const selectedStateName = parsedLocation.state
    ? usStates.find(([code]) => code === parsedLocation.state)?.[1]
    : undefined;
  const locationSummary = mapPoint
    ? `${mapPoint.city ?? "Map point"} · within ${radiusMiles} miles`
    : parsedLocation.city
      ? `${parsedLocation.city}${parsedLocation.state ? `, ${parsedLocation.state}` : ""} · within ${radiusMiles} miles`
      : parsedLocation.postalCode
        ? `ZIP ${parsedLocation.postalCode}`
        : (parsedLocation.region ?? selectedStateName ?? "Idaho");
  const browseLocationSearch = {
    ...(!parsedLocation.city &&
    !parsedLocation.postalCode &&
    !parsedLocation.region &&
    !parsedLocation.state
      ? { state: "ID" }
      : {}),
    ...parsedLocation,
    ...(parsedLocation.city || mapPoint ? { radiusMiles } : {}),
    ...(mapPoint ? { latitude: mapPoint.latitude, longitude: mapPoint.longitude } : {}),
  };
  const withLocation = (search: HomepageBrowseSearch): HomepageBrowseSearch => ({
    ...search,
    ...browseLocationSearch,
  });
  const locationFields = browseLocationSearch as {
    state?: string;
    region?: string;
    city?: string;
    postalCode?: string;
    radiusMiles?: number;
  };
  const feedLocation = {
    state: locationFields.state,
    region: locationFields.region,
    city: locationFields.city,
    postalCode: locationFields.postalCode,
    radiusMiles: locationFields.radiusMiles,
    latitude: mapPoint?.latitude,
    longitude: mapPoint?.longitude,
  };

  return {
    parsedLocation,
    hasLocalArea: Boolean(
      parsedLocation.city || parsedLocation.postalCode || parsedLocation.region || mapPoint,
    ),
    matchesLocation,
    locationSummary,
    withLocation,
    feedLocation,
  };
}

function HomeSectionsLoading() {
  return (
    <div
      className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
      aria-hidden="true"
    >
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="aspect-[4/3] rounded-2xl bg-secondary" />
      ))}
    </div>
  );
}

function HomepageLeadVehicles({
  where,
  onPainted,
  prioritizePhoto = true,
}: {
  where: ReturnType<typeof homeLocation>;
  onPainted: () => void;
  prioritizePhoto?: boolean;
}) {
  const { data: homeLead } = useSuspenseQuery(homeLeadQuery);
  const { matchesLocation } = where;
  const leadMotors = selectDiscoveryCards(
    homeLead.motors.filter(matchesLocation),
    HOMEPAGE_ROW_SIZE,
  );
  const sectionRef = useRef<HTMLElement>(null);
  const firstId = leadMotors[0]?.id;
  const firstImage = leadMotors[0]?.imageUrl;
  useEffect(
    () =>
      afterLeadPaint(
        sectionRef.current?.querySelector<HTMLImageElement>('img[fetchpriority="high"]') ?? null,
        onPainted,
      ),
    [firstId, firstImage, onPainted, prioritizePhoto],
  );

  if (leadMotors.length === 0 && !homeLead.inventoryUnavailable) return null;
  return (
    <section ref={sectionRef} className="homepage-lead-vehicles mt-6 sm:mt-14">
      <HomepageLeadHeader where={where} />
      {leadMotors.length > 0 ? (
        <ListingPreviewRail
          label="Vehicles in Idaho"
          items={leadMotors}
          renderCard={(listing, index) => (
            <ListingCard listing={listing} priority={prioritizePhoto && index === 0} />
          )}
          className="mt-3 sm:mt-5"
        />
      ) : (
        <EmptyState
          title="Featured vehicles couldn’t load."
          body="Use the link above to browse current car and truck listings."
        />
      )}
    </section>
  );
}

function HomepageLeadHeader({ where }: { where: ReturnType<typeof homeLocation> }) {
  return (
    <MarketplaceVehicleLeadHeader
      action={
        <Link
          to="/browse"
          search={where.withLocation({ category: "cars-trucks" })}
          className={`${seeAll} shrink-0`}
        >
          All cars &amp; trucks <ArrowRight size={12} />
        </Link>
      }
    />
  );
}

function HomepageLeadLoading({ where }: { where: ReturnType<typeof homeLocation> }) {
  const [takingLonger, setTakingLonger] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setTakingLonger(true), HOMEPAGE_LEAD_SLOW_NOTICE_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <section className="homepage-lead-vehicles mt-6 sm:mt-14">
      <HomepageLeadHeader where={where} />
      <div className="mt-5" aria-busy="true">
        <div
          className="listing-preview-rail flex gap-3 overflow-hidden sm:gap-4"
          aria-hidden="true"
        >
          {Array.from({ length: HOMEPAGE_ROW_SIZE }, (_, index) => (
            <div key={index} className="aspect-[4/3] shrink-0 rounded-2xl bg-secondary" />
          ))}
        </div>
        <p
          className={takingLonger ? "mt-3 text-xs text-muted-foreground" : "sr-only"}
          role="status"
        >
          {takingLonger
            ? "Still loading cars and trucks. This section will update when results are ready."
            : "Loading Idaho cars and trucks."}
        </p>
      </div>
    </section>
  );
}

class HomepageLeadErrorBoundary extends Component<
  {
    children: ReactNode;
    onReset: () => void;
    where: ReturnType<typeof homeLocation>;
    onUnavailable?: () => void;
  },
  { hasError: boolean }
> {
  override state = { hasError: false };

  override componentDidCatch() {
    this.props.onUnavailable?.();
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  private retry = () => {
    this.props.onReset();
    this.setState({ hasError: false });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <section className="homepage-lead-vehicles mt-6 sm:mt-14">
          <HomepageLeadHeader where={this.props.where} />
          <BluebirdEmptyState
            headingLevel="h2"
            className="mt-5"
            title="Cars and trucks couldn’t load."
            description="Check your connection and try again."
          >
            <button
              type="button"
              onClick={this.retry}
              className="inline-flex min-h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Try again
            </button>
          </BluebirdEmptyState>
        </section>
      );
    }
    return this.props.children;
  }
}

class HomepageSecondaryErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mt-16 rounded-2xl border border-border p-6">
        <h2 className="text-lg font-semibold">More listings couldn’t load.</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The search and featured listings above are still available.
        </p>
        <button
          className="mt-4 min-h-11 rounded-full border border-input px-5 text-sm font-semibold"
          onClick={() => {
            this.props.onReset();
            this.setState({ failed: false });
          }}
        >
          Try again
        </button>
        <a
          href="/browse?allCategories=true"
          className="ml-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
        >
          Browse all listings
        </a>
      </div>
    );
  }
}

function HomepageSections({
  where,
  leadPainted,
}: {
  where: ReturnType<typeof homeLocation>;
  leadPainted: boolean;
}) {
  return (
    <div
      className="min-h-[600px]"
      data-secondary-ready="true"
      data-lead-painted={leadPainted ? "true" : "false"}
    >
      <QueryErrorResetBoundary>
        {({ reset }) => (
          <HomepageSecondaryErrorBoundary onReset={reset}>
            <Suspense fallback={<HomeSectionsLoading />}>
              <HomeSections where={where} />
            </Suspense>
          </HomepageSecondaryErrorBoundary>
        )}
      </QueryErrorResetBoundary>
    </div>
  );
}

function HomeSections({ where }: { where: ReturnType<typeof homeLocation> }) {
  const { data: home } = useSuspenseQuery(homeQuery);
  // Observe the independently loaded lead without fetching or throwing its
  // errors here. Once it resolves (including after retry), reserve those same
  // IDs so the broader rows do not repeat the featured cars and trucks.
  const { data: homeLead } = useQuery({ ...homeLeadQuery, enabled: false, throwOnError: false });
  const { matchesLocation, withLocation, feedLocation, hasLocalArea } = where;
  const {
    petListings,
    firearmListings,
    freshListings,
    seasonalTheme,
    distanceRow,
    fartherAwayListings,
    vehicleListings,
    truckListings,
    valueVehicleListings,
    buyHomes,
    buildHomes,
    rentalHomes,
    jobRow,
    flexibleJobs,
    serviceListings,
    homeServices,
    generalListings,
    toyAndCollectibleListings,
    valueFinds,
    localSellerPicks,
    feedStart,
    shownIds,
  } = allocateHomepageRows(home, homeLead, {
    matchesLocation,
    hasLocalArea,
    allowRegionalPets: !hasLocalArea && !where.parsedLocation.state,
    rowSize: HOMEPAGE_ROW_SIZE,
  });
  const seasonal = seasonalTheme ? seasonalThemes[seasonalTheme] : undefined;

  return (
    <>
      <HomepageListingRow
        eyebrow=""
        title={seasonal?.title ?? "Fresh local finds"}
        className="mt-5 sm:mt-6"
        listings={freshListings}
        search={withLocation(seasonal ? { q: seasonal.search } : { allCategories: true })}
        action={seasonal ? `Search ${seasonal.search}` : "See all fresh listings"}
      />

      <section className="mt-4 sm:mt-6" aria-labelledby="other-classifieds-heading">
        <h2
          id="other-classifieds-heading"
          className="text-[22px] font-bold tracking-tight sm:text-[26px]"
        >
          Browse other classifieds
        </h2>
        <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-6">
          {homepageCategoryHighlights.map((option) => (
            <Link
              key={option.slug}
              to="/browse"
              search={{ category: option.slug }}
              className="flex min-h-11 min-w-0 items-center gap-1 rounded-xl bg-card px-1.5 py-1.5 shadow-sm transition-shadow hover:shadow-md sm:min-h-12 sm:gap-2 sm:px-3"
            >
              <span className="grid size-5 shrink-0 place-items-center sm:size-8">
                <CategoryArtwork slug={option.slug} size={32} className="size-full!" />
              </span>
              <span className="whitespace-nowrap text-[10px] font-semibold sm:text-[13px]">
                {option.name}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <HomepageListingRow
        eyebrow=""
        title={distanceRow.title}
        listings={fartherAwayListings}
        search={distanceRow.search}
        action={distanceRow.action}
      />

      <HomepageListingRow
        eyebrow="Bluebird motors"
        title="New vehicle arrivals"
        listings={vehicleListings}
        search={withLocation({ group: "motors" })}
        action="Browse all vehicles"
      />

      <HomepageListingRow
        eyebrow="Bluebird motors"
        title="Trucks, SUVs & pickups"
        listings={truckListings}
        search={withLocation({ group: "motors", bodyStyle: "Pickup||SUV" })}
        action="Shop trucks & SUVs"
      />

      <HomepageListingRow
        eyebrow="Bluebird motors"
        title="Affordable vehicles"
        listings={valueVehicleListings}
        search={withLocation({ group: "motors" })}
        action="Find a vehicle"
      />

      <HomepageInfoBand
        eyebrow="Local marketplace"
        title="Buy locally and connect directly with sellers."
        body="Explore listings from people and businesses across Idaho, then message sellers directly to ask questions and arrange the details."
        action="Browse local listings"
        to="/browse"
      />

      <HomepageListingRow
        eyebrow="Bluebird homes"
        title="Homes for sale"
        listings={buyHomes}
        search={withLocation({ category: "other-real-estate", homeTab: "buy" })}
        action="Browse homes for sale"
      />

      <HomepageListingRow
        eyebrow="Bluebird homes"
        title="New builds to explore"
        listings={buildHomes}
        search={withLocation({ category: "other-real-estate", homeTab: "build" })}
        action="Find new construction"
      />

      <HomepageListingRow
        eyebrow="Bluebird homes"
        title="Rentals worth a look"
        listings={rentalHomes}
        search={withLocation({ category: "other-real-estate", homeTab: "rent" })}
        action="Browse rentals"
      />

      <HomepageInfoBand
        eyebrow="For sellers and businesses"
        title="Put your next opportunity in front of local buyers."
        body="Post an item, promote a service, or share an open role. Bluebird Marketplace gives Idaho sellers one simple place to be discovered."
        action="Post a listing"
        to="/sell"
        tone="accent"
        wideTitle
      />

      <HomepageListingRow
        eyebrow="Bluebird jobs"
        title="Jobs hiring now"
        listings={jobRow}
        search={withLocation({ category: "jobs" })}
        action="Browse local jobs"
      />

      <HomepageListingRow
        eyebrow="Bluebird jobs"
        title="Flexible and part-time work"
        listings={flexibleJobs}
        search={withLocation({
          category: "jobs",
          jobEmploymentType: "part-time||contract||temporary",
        })}
        action="Find flexible work"
      />

      <HomepageListingRow
        eyebrow="Bluebird services"
        title="Services for your next project"
        listings={serviceListings}
        search={withLocation({ category: "services" })}
        action="Find a local pro"
      />

      <HomepageListingRow
        eyebrow="Bluebird pets"
        title="Pets & adoption"
        listings={petListings}
        search={
          petListings.every(matchesLocation)
            ? withLocation({ category: "pets" })
            : { category: "pets" }
        }
        action="Browse pets"
      />

      <HomepageListingRow
        eyebrow="Bluebird firearms"
        title="Firearms & gear"
        listings={firearmListings}
        search={withLocation({ category: "firearms" })}
        action="Browse firearms"
      />

      <HomepageListingRow
        eyebrow="Bluebird services"
        title="Home services and repairs"
        listings={homeServices}
        search={withLocation({ category: "services" })}
        action="Find home help"
      />

      <HomepageInfoBand
        eyebrow="A marketplace with a local feel"
        title="Discover people, products, jobs, and services close to home."
        body="Save what catches your eye, create alerts for what you need, and come back anytime to keep browsing your local marketplace."
        action="Browse all categories"
        to="/browse"
      />

      <HomepageListingRow
        eyebrow="Bluebird classifieds"
        title="Everyday finds from local sellers"
        listings={generalListings}
        search={withLocation({ allCategories: true })}
        action="Browse all classifieds"
      />

      {homepageOnlineRows.map(({ category, title, action }) => (
        <HomepageListingRow
          key={category}
          eyebrow=""
          title={title}
          listings={(home.onlineMerchandise ?? [])
            .filter((listing) => listing.categorySlug === category)
            .slice(0, HOMEPAGE_ROW_SIZE)}
          search={{ category }}
          action={action}
        />
      ))}

      <HomepageListingRow
        eyebrow="Bluebird classifieds"
        title="Toys and collectibles"
        listings={toyAndCollectibleListings}
        search={withLocation({ category: "general" })}
        action="Browse collectibles"
      />

      <HomepageListingRow
        eyebrow="Bluebird classifieds"
        title="Value finds under $100"
        listings={valueFinds}
        search={withLocation({ allCategories: true, priceMax: 100 })}
        action="Shop everyday finds"
      />

      <HomepageListingRow
        eyebrow=""
        title="More from local sellers"
        listings={localSellerPicks}
        search={withLocation({ allCategories: true })}
        action="See more local listings"
      />

      <HomeFeed
        key={JSON.stringify(feedLocation)}
        initial={feedStart}
        shownIds={shownIds}
        hasMore={home.nativeFeedHasMore ?? home.totalActive > home.recent.length}
        cachedHasMore={home.cachedFeedHasMore ?? false}
        location={feedLocation}
      />

      <section className="soft-card mt-16 px-6 py-8 sm:px-8">
        <h2 className="text-[20px] font-bold tracking-tight">Have something to sell?</h2>
        <p className="mt-2 max-w-[60ch] text-[13px] leading-relaxed text-muted-foreground">
          Post one item at a time with your own photos, your price, and your city. Buyers contact
          you directly to ask questions and arrange pickup, shipping, and payment.
        </p>
        <Link
          to="/sell"
          className="mt-5 inline-flex h-11 items-center rounded-full bg-primary px-6 text-[13.5px] font-semibold text-primary-foreground shadow-sm"
        >
          Post a listing
        </Link>
      </section>
    </>
  );
}

function HomepageListingRow({
  eyebrow,
  title,
  listings,
  search,
  action,
  className,
}: {
  eyebrow: string;
  title: string;
  listings: Awaited<ReturnType<typeof getClassifiedsHome>>["recent"];
  search: HomepageBrowseSearch;
  action: string;
  className?: string;
}) {
  if (listings.length === 0) return null;
  return (
    <MarketplaceListingSection
      eyebrow={eyebrow}
      title={title}
      className={className}
      action={
        <Link to="/browse" search={search} className={seeAll}>
          {action} <ArrowRight size={12} />
        </Link>
      }
    >
      <ListingPreviewRail
        label={title}
        items={listings}
        renderCard={(listing) => <ListingCard listing={listing} />}
        className="mt-3 sm:mt-5"
      />
    </MarketplaceListingSection>
  );
}

// The end of the home page keeps going instead of dead-ending: first the
// listings no row above picked, then further pages of the newest listings in
// the same area on request.
function HomeFeed({
  initial,
  shownIds,
  hasMore,
  cachedHasMore = false,
  location,
}: {
  initial: Awaited<ReturnType<typeof getClassifiedsHome>>["recent"];
  shownIds: Set<string>;
  hasMore: boolean;
  cachedHasMore?: boolean;
  location: Record<string, string | number | undefined>;
}) {
  const fetchPage = useServerFn(browseClassifieds);
  const fetchCachedPage = useServerFn(getClassifiedsHomeFeed);
  // The first-page remainder is derived from the current row allocation.
  // Keep only explicitly loaded later pages in state so allocation changes
  // neither retain stale first-page cards nor discard loaded pagination.
  const [loadedItems, setLoadedItems] = useState<typeof initial>([]);
  const [visibleLimit, setVisibleLimit] = useState(24);
  const [nextPage, setNextPage] = useState(2);
  const [done, setDone] = useState(!hasMore);
  const [loading, setLoading] = useState(false);
  const [moreCached, setMoreCached] = useState(cachedHasMore);

  async function loadMore() {
    if (loading) return;
    // Reveal already fetched cards before spending another inventory request.
    if (visibleItems.length > visibleLimit) {
      setVisibleLimit((current) => current + 24);
      return;
    }
    setLoading(true);
    try {
      if (moreCached) {
        const result = await fetchCachedPage({
          data: {
            excludeIds: [
              ...new Set([
                ...shownIds,
                ...initial.map((c) => c.id),
                ...loadedItems.map((c) => c.id),
              ]),
            ],
          },
        });
        setLoadedItems((current) => [...current, ...result.listings]);
        setVisibleLimit((current) => current + 24);
        setMoreCached(result.hasMore);
        return;
      }
      const filters = Object.fromEntries(
        Object.entries(location).filter(([, value]) => value !== undefined && value !== ""),
      );
      const result = await fetchPage({ data: { ...filters, sort: "newest", page: nextPage } });
      setLoadedItems((current) => {
        const seen = new Set(current.map((listing) => listing.id));
        return [...current, ...result.listings.filter((listing) => !seen.has(listing.id))];
      });
      setVisibleLimit((current) => current + 24);
      setNextPage(result.page + 1);
      if (!result.listings.length || result.page * result.pageSize >= result.total) setDone(true);
    } catch {
      toast.error("Could not load more listings.");
    } finally {
      setLoading(false);
    }
  }

  // The independent lead can shift every secondary row after mount. Exclude
  // all currently allocated IDs, not just the featured ones. Retain fetched
  // records even while allocated elsewhere, so they can reappear if released.
  const seenIds = new Set(shownIds);
  const visibleItems = [...initial, ...loadedItems].filter((listing) => {
    if (seenIds.has(listing.id)) return false;
    seenIds.add(listing.id);
    return true;
  });
  if (!visibleItems.length && done && !moreCached) return null;

  return (
    <section className="mt-16" aria-labelledby="keep-browsing-heading">
      <div className="border-b border-border pb-3">
        <h2 id="keep-browsing-heading" className="text-[26px] font-bold tracking-tight">
          Keep browsing
        </h2>
      </div>
      {visibleItems.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {visibleItems.slice(0, visibleLimit).map((listing) => (
            <ListingCard key={listing.id} listing={listing} />
          ))}
        </div>
      )}
      {(!done || moreCached || visibleItems.length > visibleLimit) && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loading}
            className="inline-flex h-11 items-center rounded-full border border-input bg-card px-6 text-[13.5px] font-semibold shadow-sm disabled:opacity-60"
          >
            {loading ? "Loading…" : "Load more"}
          </button>
        </div>
      )}
    </section>
  );
}

function HomepageInfoBand({
  eyebrow,
  title,
  body,
  action,
  to,
  tone = "default",
  wideTitle = false,
}: {
  eyebrow: string;
  title: string;
  body: string;
  action: string;
  to: "/sell" | "/browse";
  tone?: "default" | "accent";
  wideTitle?: boolean;
}) {
  return (
    <section
      className={`mt-16 overflow-hidden rounded-[24px] border px-6 py-8 sm:px-8 ${
        tone === "accent" ? "border-accent/40 bg-accent/15" : "border-border bg-secondary/70"
      }`}
    >
      <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
      <div className="mt-2 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <h2
            className={`text-[22px] font-bold tracking-tight sm:text-[26px] ${wideTitle ? "" : "max-w-[30ch]"}`}
          >
            {title}
          </h2>
          <p className="mt-2 max-w-[68ch] text-[13px] leading-relaxed text-muted-foreground">
            {body}
          </p>
        </div>
        <Link to={to} className={`${seeAll} sm:mb-1`}>
          {action} <ArrowRight size={12} />
        </Link>
      </div>
    </section>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return <BluebirdEmptyState headingLevel="h2" className="mt-5" title={title} description={body} />;
}
