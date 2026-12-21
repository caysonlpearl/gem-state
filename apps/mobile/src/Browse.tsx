import { VehicleSectionTabs } from "../../../src/components/classifieds/VehicleSectionTabs";
import { vehicleSectionPatch } from "../../../src/lib/browse-search";
import { supportsBestMatch } from "../../../src/lib/best-match";
import { sortOptions, type Sort } from "../../../src/lib/browse-search";
import { mobileSaleScope } from "../../../src/lib/mobile-sale-feed";
import { trackShopping } from "./shopping";
import { NativeVehicleSearchHeader, NativeCategorySearchHeader } from "./VehicleSearchHeader";
import { NativeAutoLoad } from "./AutoLoad";
import {
  BrowseResultsView,
  type BrowseLinkProps,
} from "../../../src/components/classifieds/BrowseResultsView";
import { BrowseResultsHeading } from "../../../src/components/classifieds/BrowseResultsHeading";
import { activeFilterLabels, countActiveFilters } from "../../../src/lib/browse-filter-labels";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { peekNativeScreen, readNativeBrowse } from "./screen-resources";
import { finishLaunchScreen } from "./launch-screen";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, type Bootstrap } from "./client";
import {
  browseApiQuery,
  browseDestination,
  browseLocation,
  browseSavedSearchFilters,
} from "./browse-state";
import { listingPresentation } from "./listing-presentation";
import { ListingTile } from "./ShopperExperience";
import type { MobileBrowse, MobileListing } from "../../../src/lib/mobile-contract";
import { vehicleSearchKeys, firearmSearchKeys, type Search } from "../../../src/lib/browse-search";
import { browseSearchPatchFromForm } from "../../../src/lib/browse-form";
import { isMotorsCategory } from "../../../src/lib/classifieds-display";
import { isInvertedRange } from "../../../src/lib/classifieds-query";
import {
  ServicesFilterPage,
  JobsFilterPage,
  HomesFilterPage,
  VehicleResultsPage,
} from "../../../src/components/classifieds/BrowseFilterViews";
import { GenericBrowseFilters } from "../../../src/components/classifieds/GenericBrowseFilters";
import { ResponsiveBrowseFilters } from "../../../src/components/classifieds/ResponsiveBrowseFilters";
import { BluebirdEmptyState } from "../../../src/components/layout/BluebirdEmptyState";

type Results = MobileBrowse & { total: number; page: number; pageSize: number };
export function NativeBrowse({
  active,
  bootstrap,
  learning,
  revision,
  onNavigate,
  onSave,
  hash,
  owner,
}: {
  active: boolean;
  bootstrap: Bootstrap;
  learning: boolean;
  revision: number;
  onNavigate: (path: string) => void;
  onSave: (search: Record<string, unknown>, id?: string) => void;
  hash: string;
  owner?: string;
}) {
  const location = useMemo(() => browseLocation(hash), [hash]);
  const [result, setResult] = useState<Results | null>(null),
    [items, setItems] = useState<MobileListing[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0);
  const [moreError, setMoreError] = useState("");
  const [query, setQuery] = useState(location.search.q ?? "");
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const preview = useRef<{ timer?: ReturnType<typeof setTimeout>; controller?: AbortController }>(
    {},
  );
  const loaded = useRef<{ key: string; revision: number; retry: number; at: number } | null>(null);
  const scroll = useRef(0),
    loadingMore = useRef<{ scope: string; controller: AbortController } | null>(null);
  const search = location.search;
  const key = location.params.toString();
  useEffect(() => setQuery(location.search.q ?? ""), [key]);
  useLayoutEffect(() => {
    if (!active) return;
    const restoreTo = scroll.current;
    let restoring = true;
    const frame = requestAnimationFrame(() => {
      window.scrollTo(0, restoreTo);
      restoring = false;
    });
    const remember = () => {
      // The outer navigator resets scroll during hash changes; don't record that
      // reset as the member's previous result position before restoration runs.
      if (!restoring && window.location.hash.startsWith("#/search"))
        scroll.current = window.scrollY;
    };
    window.addEventListener("scroll", remember, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", remember);
    };
  }, [active]);
  useLayoutEffect(() => {
    if (!active) return;
    if (
      loaded.current?.key === key &&
      loaded.current.revision === revision &&
      loaded.current.retry === retry &&
      Date.now() - loaded.current.at < 60000
    ) {
      setBusy(false);
      return () => {
        loadingMore.current?.controller.abort();
        loadingMore.current = null;
      };
    }
    const controller = new AbortController();
    const queryKey = String(browseApiQuery(location.params));
    const force = Boolean(loaded.current && loaded.current.revision !== revision) || retry > 0;
    const cached = force ? undefined : peekNativeScreen<Results>("browse", queryKey, owner);
    if (cached?.data) {
      loaded.current = { key, revision, retry, at: Date.now() };
      setResult(cached.data);
      setItems(cached.data.items);
      setBusy(false);
      setError("");
      setMoreError("");
      if (learning) trackShopping("search", undefined, {}, location.raw);
      return () => controller.abort();
    }
    setBusy(true);
    setError("");
    setMoreError("");
    if (loaded.current?.key !== key) {
      loaded.current = null;
      setResult(null);
      setItems([]);
    }
    loadingMore.current = null;
    if (!location.eligible) {
      setBusy(false);
      setError("This category is unavailable in the app.");
      return;
    }
    if (!bootstrap.features.fullSearch) {
      setBusy(false);
      setError("Search is temporarily unavailable. Please retry shortly.");
      return;
    }
    void readNativeBrowse(queryKey, owner, controller.signal, force)
      .then((data) => {
        if (controller.signal.aborted) return;
        loaded.current = { key, revision, retry, at: Date.now() };
        setResult(data);
        setItems(data.items);
        if (learning) trackShopping("search", undefined, {}, location.raw);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Search could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => {
      controller.abort();
      loadingMore.current?.controller.abort();
      loadingMore.current = null;
    };
  }, [active, key, revision, retry, bootstrap.features.fullSearch, location.eligible, owner]);
  useEffect(() => {
    if (active && (result || error)) void finishLaunchScreen();
  }, [active, result, error]);
  useEffect(
    () => () => {
      clearTimeout(preview.current.timer);
      preview.current.controller?.abort();
    },
    [],
  );
  const apply = useCallback(
    (patch: Partial<Search>) => {
      if (
        isInvertedRange(patch.priceMin, patch.priceMax) ||
        isInvertedRange(patch.yearMin, patch.yearMax) ||
        isInvertedRange(patch.jobPayMin, patch.jobPayMax)
      ) {
        toast.error("Minimum cannot exceed maximum.");
        return;
      }
      scroll.current = 0;
      onNavigate(browseDestination(patch, location.params));
    },
    [key, onNavigate],
  );
  const clear = () => {
    const category = search.category,
      group = search.group;
    scroll.current = 0;
    onNavigate(
      browseDestination({
        category,
        group,
        homeTab: search.homeTab,
        homeMode: "results",
        vehicleMode: "results",
        jobMode: "results",
        serviceMode: "results",
        petMode: "results",
        savedSearchId: search.savedSearchId,
      }),
    );
  };
  const save = (patch: Partial<Search> = {}) => {
    const raw = browseSavedSearchFilters(location.params, patch);
    onSave(raw, search.savedSearchId);
  };
  const loadPreview = useCallback(
    async (pending: Search, signal: AbortSignal) => {
      if (!bootstrap.features.fullSearch) throw Error("Search is temporarily unavailable.");
      // Use the complete raw URL as the base, retaining conditions unknown to this client.
      const params = browseLocation("#" + browseDestination(pending, location.params)).params;
      return api<{ total: number }>(
        `search?${browseApiQuery(params, 1)}`,
        "GET",
        undefined,
        signal,
      );
    },
    [key],
  );
  const previewForm = (form: HTMLFormElement) => {
    clearTimeout(preview.current.timer);
    preview.current.controller?.abort();
    const controller = new AbortController();
    preview.current.controller = controller;
    const pending = { ...search, ...browseSearchPatchFromForm(search, form) };
    preview.current.timer = setTimeout(() => {
      void loadPreview(pending, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setPreviewCount(data.total);
        })
        .catch(() => {
          if (!controller.signal.aborted) setPreviewCount(null);
        });
    }, 250);
  };
  const summaries = useMemo(() => items.map(listingPresentation), [items]);
  const cardsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const renderListing = (
    listing: (typeof summaries)[number],
    position: number,
    view: "grid" | "list" = "grid",
  ) => (
    <div data-native-browse-tile={view === "grid" ? "" : undefined}>
      <ListingTile
        density="browse"
        view={view}
        card={cardsById.get(listing.id)!}
        position={position}
        placement={mobileSaleScope(search) && !search.sort ? "for_you" : "browse"}
        model={result?.feedModel ?? "browse-v1"}
        learning={learning && active}
        onOpen={(id) => onNavigate(`/listings/${id}`)}
      />
    </div>
  );
  const total = result?.total ?? 0;
  const resultView = {
    listings: summaries,
    total,
    page: result?.page ?? 1,
    pageSize: result?.pageSize ?? 24,
    incomplete: result?.incomplete,
    bestMatchAvailable: bootstrap.features.bestMatch === true && supportsBestMatch(search),
  };
  const motors =
    search.group === "motors" ||
    search.group === "recreational" ||
    isMotorsCategory(search.category);
  const onPost = () => onNavigate("/post");
  async function more() {
    if (loadingMore.current?.scope === key || !result?.nextPage) return;
    const request = { scope: key, controller: new AbortController() };
    loadingMore.current = request;
    setMoreError("");
    setBusy(true);
    const expected = key;
    try {
      const next = await api<Results>(
        `search?${browseApiQuery(location.params, result.nextPage)}`,
        "GET",
        undefined,
        request.controller.signal,
      );
      if (
        request.controller.signal.aborted ||
        browseLocation(window.location.hash).params.toString() !== expected
      )
        return;
      if (next.nextPage != null && next.nextPage <= result.nextPage)
        throw Error("More listings could not be loaded. Please retry.");
      setItems((previous) => [
        ...new Map([...previous, ...next.items].map((card) => [card.id, card])).values(),
      ]);
      setResult(next);
    } catch (e) {
      if (
        !request.controller.signal.aborted &&
        browseLocation(window.location.hash).params.toString() === expected
      )
        setMoreError(e instanceof Error ? e.message : "Could not load more listings.");
    } finally {
      if (loadingMore.current === request) {
        loadingMore.current = null;
        if (browseLocation(window.location.hash).params.toString() === expected) setBusy(false);
      }
    }
  }
  const homes = search.category === "other-real-estate",
    pets = search.category === "pets";
  const scope = (patch: Partial<Search>): Search => {
    const next = browseLocation("#" + browseDestination(patch, location.params));
    return {
      ...next.raw,
      ...Object.fromEntries(Object.entries(next.search).filter(([, value]) => value !== undefined)),
    } as Search;
  };
  const clearScope = (): Search => ({
    category: search.category,
    group: search.group,
    homeTab: search.homeTab,
    savedSearchId: search.savedSearchId,
    homeMode: "results",
    jobMode: "results",
    serviceMode: "results",
    vehicleMode: "results",
    petMode: "results",
  });
  if (!active) return null;
  if (!location.eligible)
    return (
      <section className="mx-auto max-w-[1400px] px-4 py-10 sm:px-8">
        <div role="alert" className="error">
          This category is unavailable in the app.
        </div>
        <a
          href="#/search"
          className="inline-flex h-11 items-center rounded-full border border-input px-5 text-sm font-semibold"
        >
          Browse available listings
        </a>
      </section>
    );
  return (
    <section
      aria-label="Browse listings"
      className="native-browse-page mx-auto max-w-[1400px] px-3 pb-3 pt-1 sm:px-6"
    >
      <BrowseResultsHeading
        compact
        showSearch={false}
        search={search}
        motors={motors}
        homes={homes}
        jobs={search.category === "jobs"}
        services={search.category === "services"}
        pets={pets}
        firearms={false}
        serviceLanding={false}
        showGenericBrowse={!motors}
        allCategoriesLanding={false}
        heading={
          bootstrap.categories.find((c) => c.slug === search.category)?.name ?? "All classifieds"
        }
        term={query}
        setTerm={setQuery}
        scopedWithoutVehicleFilters={(patch) => ({
          ...scope({
            ...Object.fromEntries(
              [...vehicleSearchKeys, ...firearmSearchKeys, "sellerType"].map((key) => [
                key,
                undefined,
              ]),
            ),
            ...patch,
          }),
        })}
        onApply={apply}
        categories={bootstrap.categories}
        renderLink={NativeBrowseLink}
      />
      {error && (
        <div className="error mt-4" role="alert">
          {error}
          <button type="button" onClick={() => setRetry((v) => v + 1)}>
            Retry
          </button>
          <button type="button" onClick={clear}>
            Clear filters
          </button>
        </div>
      )}
      {result?.incomplete && (
        <p className="muted mt-4" role="status">
          Showing available matching listings. Some sources or results are incomplete; the result
          count may include unavailable matches.
        </p>
      )}
      {motors ? (
        <VehicleResultsPage
          afterHeader={
            <VehicleSectionTabs
              search={search}
              onSelect={(section) => apply(vehicleSectionPatch(section))}
            />
          }
          header={
            search.group === "recreational" ? (
              <NativeCategorySearchHeader title="Recreational Vehicles" onSave={() => save()} />
            ) : search.vehicleSection === "commercial" ? (
              <NativeCategorySearchHeader title="Industrial Vehicles" onSave={() => save()} />
            ) : (
              <NativeVehicleSearchHeader search={search} onApply={apply} onSave={() => save()} />
            )
          }
          search={search}
          result={resultView}
          renderListing={renderListing}
          loadPreview={loadPreview}
          onApply={apply}
          onClear={clear}
          onSave={save}
          onSell={onPost}
        />
      ) : search.category === "jobs" ? (
        <JobsFilterPage
          header={<NativeCategorySearchHeader title="Local jobs" onSave={() => save()} />}
          search={search}
          listings={summaries}
          total={total}
          renderListing={renderListing}
          onApply={apply}
          onClear={clear}
          onSave={save}
          onPost={onPost}
        />
      ) : search.category === "services" ? (
        <ServicesFilterPage
          header={<NativeCategorySearchHeader title="Local services" onSave={() => save()} />}
          search={search}
          listings={summaries}
          total={total}
          renderListing={renderListing}
          onApply={apply}
          onClear={clear}
          onSave={save}
          onPost={onPost}
        />
      ) : (
        <BrowseResultsView
          compact
          sortControl={
            mobileSaleScope(search) ? (
              <select
                id="sort"
                aria-label="Sort"
                className="select-chevron h-11 rounded-full border border-input bg-card pl-4 pr-8 text-[13px] font-medium"
                value={
                  search.sort === "best_match" && !resultView.bestMatchAvailable
                    ? "newest"
                    : (search.sort ?? "for_you")
                }
                onChange={(event) =>
                  apply({
                    sort:
                      event.target.value === "for_you" ? undefined : (event.target.value as Sort),
                  })
                }
              >
                <option value="for_you">For you</option>
                {sortOptions
                  .filter(
                    (option) => option.value !== "best_match" || resultView.bestMatchAvailable,
                  )
                  .map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
              </select>
            ) : undefined
          }
          search={search}
          motors={false}
          homes={homes}
          homeLanding={false}
          pets={pets}
          firearms={false}
          result={resultView}
          shownListings={summaries}
          activeFilterCount={countActiveFilters(search, false, pets, false)}
          filterLabels={activeFilterLabels(search, false, pets, false)}
          searchKey={key}
          homeFilters={
            <HomesFilterPage
              activeTab={search.homeTab ?? "buy"}
              search={search}
              resultCount={total}
              onClear={clear}
              onTabChange={(homeTab) => apply({ homeTab })}
              onApply={apply}
              onSave={save}
            />
          }
          genericFilters={
            <GenericBrowseFilters
              search={search}
              result={{ total }}
              categories={bootstrap.categories}
              onSubmit={(e) => {
                e.preventDefault();
                apply(browseSearchPatchFromForm(search, e.currentTarget));
              }}
              onPreview={previewForm}
              onSave={(form) => save(browseSearchPatchFromForm(search, form))}
              onClear={clear}
              pendingFilterResultCount={previewCount}
            />
          }
          scoped={scope}
          clearFilters={clear}
          clearSearch={clearScope}
          requestSaveSearch={() => save()}
          onApply={apply}
          noResultsHint={
            pets
              ? "Try widening the animal, breed, placement type, location, or price filters."
              : homes
                ? "Try widening the price, location, property type, or bedroom filters."
                : "Try widening the category, price, condition, location, or search terms."
          }
          canLoadMore={false}
          loadedThroughPage={result?.page ?? 1}
          loadingMore={busy}
          loadMore={more}
          page={search.page ?? 1}
          alertSubject={
            search.q
              ? "“" + search.q + "”"
              : (bootstrap.categories.find((c) => c.slug === search.category)?.name.toLowerCase() ??
                "listings")
          }
          alertPlace={search.city ? " near " + search.city : ""}
          renderLink={NativeBrowseLink}
          renderListing={renderListing}
        />
      )}
      {busy && !result?.nextPage && (
        <p role="status" className="mt-4 text-sm">
          Loading listings…
        </p>
      )}
      {result?.nextPage && (
        <NativeAutoLoad
          enabled={active && !busy && !moreError && !error}
          loading={busy}
          onLoad={more}
        />
      )}
      {moreError && (
        <div role="alert" className="mt-4 text-sm text-destructive">
          {moreError}
          <button
            type="button"
            className="btn-outline mt-6"
            disabled={busy}
            onClick={() => void more()}
          >
            Retry loading listings
          </button>
        </div>
      )}
    </section>
  );
}

function NativeBrowseLink({ search, children, to: _to, ...props }: BrowseLinkProps) {
  return (
    <a {...props} href={"#" + browseDestination(search ?? {})}>
      {children}
    </a>
  );
}
