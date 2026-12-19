import { classifiedCategories, isRecreationalVehicleCategory } from "../config/classifieds.ts";
import { isCommercialTruck, isIndustrialVehicleListing } from "../config/commercial-trucks.ts";
import { CLASSIFIEDS_MERGE_READ_LIMIT, CLASSIFIEDS_PAGE_SIZE } from "./classifieds-pagination.ts";
import { parseBrowseSearch } from "./browse-search.ts";
import { canonicalPagePath, isIndexableCollection } from "./seo-policy.ts";

type Inventory = {
  title?: string;
  categorySlug?: string | null;
  itemDetails?: Record<string, string> | null;
  vehicle?: {
    make?: string | null;
    model?: string | null;
    bodyStyle?: string | null;
    year?: number | null;
  } | null;
  home?: { mode?: string | null } | null;
};
type BrowseSources = {
  native: Inventory[];
  vehicles: Inventory[];
  directVehicles: Inventory[];
  homes: Inventory[];
  adoptions: Inventory[];
  retailer: Inventory[];
  retailerCategoryTotals?: ReadonlyMap<string, number>;
  jobs: number;
  directory: number;
};

/** The public catalog, category and archive views have finite pages. Build
 * their search URLs from the visible inventory and the route's page size. */
export function browseSitemapPaths(sources: BrowseSources) {
  const paths = new Set<string>();
  function add(search: Record<string, string | boolean>, total: number, paginated = true) {
    const normalized = parseBrowseSearch(search);
    if (!isIndexableCollection(normalized, total)) return;
    const lastPage = paginated ? Math.ceil(total / CLASSIFIEDS_PAGE_SIZE) : 1;
    for (let page = 1; page <= lastPage; page++)
      paths.add(canonicalPagePath("/browse", { ...normalized, page }));
  }
  const nativeCount = (match: (card: Inventory) => boolean) =>
    Math.min(sources.native.filter(match).length, CLASSIFIEDS_MERGE_READ_LIMIT);

  const all =
    nativeCount(() => true) +
    sources.directVehicles.length +
    sources.adoptions.length +
    sources.retailer.length +
    sources.jobs;
  add({}, all);
  add({ allCategories: true }, all, false);

  const motors = new Set<string>(
    classifiedCategories.filter(({ group }) => group === "motors").map(({ slug }) => slug),
  );
  const vehicleTotal =
    nativeCount((card) => motors.has(card.categorySlug ?? "")) + sources.vehicles.length;
  const recreationTotal =
    nativeCount((card) => isRecreationalVehicleCategory(card.categorySlug)) +
    sources.directVehicles.filter((card) => isRecreationalVehicleCategory(card.categorySlug))
      .length;
  const commercialTotal =
    nativeCount(isIndustrialVehicleListing) +
    sources.directVehicles.filter(isCommercialTruck).length;
  const isPassengerCar = (card: Inventory) =>
    card.categorySlug === "cars-trucks" && !isCommercialTruck(card);
  const carTotal = nativeCount(isPassengerCar) + sources.vehicles.filter(isPassengerCar).length;

  add({ group: "motors" }, vehicleTotal);
  add({ group: "motors", vehicleMode: "results" }, vehicleTotal);
  add({ category: "cars-trucks", vehicleSection: "cars" }, carTotal);
  add({ category: "cars-trucks", vehicleSection: "commercial" }, commercialTotal);
  add({ group: "recreational" }, recreationTotal);
  add({ group: "recreational", vehicleMode: "results" }, recreationTotal);

  for (const { slug, group } of classifiedCategories) {
    const matchesCategory = (card: Inventory) => card.categorySlug === slug;
    const defaultHomeTab = parseBrowseSearch({ category: slug }).homeTab;
    const matchesDefaultTab = (card: Inventory) =>
      matchesCategory(card) && (!defaultHomeTab || card.home?.mode === defaultHomeTab);
    if (slug === "firearms") {
      const firearm = (card: Inventory) =>
        matchesCategory(card) && card.itemDetails?.listingType?.toLowerCase() === "firearm";
      // The default showcase always loads its first page. The filtered result
      // routes have their own robots policy and are discovered through Browse.
      add(
        { category: slug },
        nativeCount(firearm) + sources.retailer.filter(firearm).length,
        false,
      );
      continue;
    }
    const external = [
      ...(group === "motors" ? sources.vehicles : []),
      ...sources.homes,
      ...sources.adoptions,
    ].filter(matchesDefaultTab).length;
    const retailerTotal =
      sources.retailerCategoryTotals?.get(slug) ?? sources.retailer.filter(matchesCategory).length;
    const total =
      nativeCount(matchesDefaultTab) +
      external +
      retailerTotal +
      (slug === "services" ? sources.directory : 0) +
      (slug === "jobs" ? sources.jobs : 0);
    add({ category: slug }, total);

    const mode =
      group === "motors"
        ? "vehicleMode"
        : (
            {
              pets: "petMode",
              services: "serviceMode",
              jobs: "jobMode",
              "other-real-estate": "homeMode",
            } as Record<string, string>
          )[slug];
    if (mode) add({ category: slug, [mode]: "results" }, total);

    if (slug === "other-real-estate") {
      for (const homeTab of ["rent", "build"]) {
        const matchesMode = (card: Inventory) =>
          matchesCategory(card) && card.home?.mode === homeTab;
        const modeTotal = nativeCount(matchesMode) + sources.homes.filter(matchesMode).length;
        add({ category: slug, homeTab }, modeTotal);
        add({ category: slug, homeTab, homeMode: "results" }, modeTotal);
      }
    }
  }

  return [...paths];
}
