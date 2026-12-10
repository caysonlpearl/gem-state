export const rvTypes = [
  "Class A motorhome",
  "Class B motorhome",
  "Class C motorhome",
  "Motorhome",
  "Camper van",
  "Travel trailer",
  "Fifth wheel",
  "Toy hauler",
  "Pop-up camper",
  "Truck camper",
] as const;

export const rvSpecs = [
  { key: "rvLength", label: "Length", unit: "ft", min: 1, max: 100, step: 0.01 },
  { key: "rvSleeps", label: "Sleeps", unit: "", min: 1, max: 50, step: 1 },
  { key: "rvSlideOuts", label: "Slide-outs", unit: "", min: 0, max: 30, step: 1 },
  { key: "rvDryWeight", label: "Dry weight", unit: "lb", min: 1, max: 100000, step: 1 },
] as const;

export const rvSpecFilters = [
  {
    key: "rvLengthMin",
    spec: rvSpecs[0],
    label: "Min. length (ft)",
    column: "rv_length",
    op: "gte",
  },
  {
    key: "rvLengthMax",
    spec: rvSpecs[0],
    label: "Max. length (ft)",
    column: "rv_length",
    op: "lte",
  },
  {
    key: "rvSleepsMin",
    spec: rvSpecs[1],
    label: "Sleeps at least",
    column: "rv_sleeps",
    op: "gte",
  },
  {
    key: "rvSlideOutsMin",
    spec: rvSpecs[2],
    label: "Min. slide-outs",
    column: "rv_slide_outs",
    op: "gte",
  },
  {
    key: "rvDryWeightMax",
    spec: rvSpecs[3],
    label: "Max. dry weight (lb)",
    column: "rv_dry_weight",
    op: "lte",
  },
] as const;
export type RvSpecFilterKey = (typeof rvSpecFilters)[number]["key"];
export type RvSpecFilters = Partial<Record<RvSpecFilterKey, number | undefined>>;
export const rvSpecFilterKeys = rvSpecFilters.map(({ key }) => key);

const classNames = new Map([
  ["class a", "Class A motorhome"],
  ["class b", "Class B motorhome"],
  ["class c", "Class C motorhome"],
]);

export function rvType(value: unknown) {
  if (typeof value !== "string") return undefined;
  const lower = value.trim().toLowerCase();
  return classNames.get(lower) ?? rvTypes.find((type) => type.toLowerCase() === lower);
}

export function rvHasOdometer(type: string | undefined) {
  return Boolean(type && /motorhome|camper van/i.test(rvType(type) ?? type));
}

export function rvMakeName(make: string) {
  return make.trim().replace(/\s+rvs?$/i, "");
}

/** Keep this equivalent to the rv_make_key generated column. */
export function rvMakeKey(make: string) {
  return rvMakeName(make)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function rvSpecNumber(value: unknown, spec: (typeof rvSpecs)[number]) {
  const text = String(value ?? "")
    .trim()
    .replaceAll(",", "");
  if (!/^\d+(?:\.\d+)?$/.test(text)) return undefined;
  const n = Number(text);
  if (n < spec.min || n > spec.max || (spec.step === 1 && !Number.isInteger(n))) return undefined;
  return Math.round(n * 100) / 100;
}

export function normalizeRvSpecs(values: Record<string, unknown> | undefined) {
  return Object.fromEntries(
    rvSpecs.flatMap((spec) => {
      const n = rvSpecNumber(values?.[spec.key], spec);
      return n == null ? [] : [[spec.key, String(n)]];
    }),
  );
}

export function parseRvFilters(values: Partial<Record<RvSpecFilterKey, unknown>> | undefined) {
  return Object.fromEntries(
    rvSpecFilters.map(({ key, spec }) => [key, rvSpecNumber(values?.[key], spec)]),
  ) as RvSpecFilters;
}

export function matchesRvSpecs(
  details: Record<string, string> | undefined,
  filters: RvSpecFilters,
) {
  return rvSpecFilters.every(({ key, spec, op }) => {
    const bound = filters[key];
    if (bound == null) return true;
    const actual = rvSpecNumber(details?.[spec.key], spec);
    return actual != null && (op === "gte" ? actual >= bound : actual <= bound);
  });
}

export function rvSpecRows(details: Record<string, string> | undefined): [string, string][] {
  return rvSpecs.flatMap((spec) => {
    const value = rvSpecNumber(details?.[spec.key], spec);
    if (value == null) return [];
    return [[spec.label, [value.toLocaleString("en-US"), spec.unit].filter(Boolean).join(" ")]];
  });
}

export type RvCatalogOption = {
  make: string;
  model: string;
  year: number | null;
  trim: string | null;
  type: string | undefined;
};

export function rvCatalogChoices(
  catalog: readonly RvCatalogOption[],
  selection: { make?: string; model?: string; type?: string; yearMin?: number; yearMax?: number },
) {
  const distinct = (values: (string | null)[]) =>
    [
      ...new Map(
        values.filter((v): v is string => Boolean(v)).map((v) => [v.toLowerCase(), v]),
      ).values(),
    ].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const type = selection.type?.toLowerCase();
  const withinType = catalog.filter((item) => !type || item.type?.toLowerCase().includes(type));
  const makeKey = selection.make ? rvMakeKey(selection.make) : "";
  const withinMake = withinType.filter((item) => !makeKey || rvMakeKey(item.make) === makeKey);
  const model = selection.model?.trim().toLowerCase();
  const withinModel = withinMake.filter((item) => !model || item.model.toLowerCase() === model);
  const withinYears = withinModel.filter(
    (item) =>
      (!selection.yearMin || (item.year != null && item.year >= selection.yearMin)) &&
      (!selection.yearMax || (item.year != null && item.year <= selection.yearMax)),
  );
  return {
    makes: distinct(withinType.map((item) => item.make)),
    models: distinct(withinMake.map((item) => item.model)),
    years: distinct(withinModel.map((item) => item.year?.toString() ?? null)).reverse(),
    floorplans: distinct(withinYears.map((item) => item.trim)),
  };
}

export function rvCatalogOptions(
  listings: readonly {
    categorySlug: string | null;
    itemDetails?: Record<string, string> | null;
    vehicle?: {
      make?: string | null;
      model?: string | null;
      year?: number | null;
      trim?: string | null;
    } | null;
  }[],
) {
  const options = new Map<string, RvCatalogOption>();
  for (const { categorySlug, itemDetails, vehicle } of listings) {
    if (categorySlug !== "rvs-campers" || !vehicle?.make || !vehicle.model) continue;
    const item = {
      make: rvMakeName(vehicle.make),
      model: vehicle.model.trim(),
      year: vehicle.year ?? null,
      trim: vehicle.trim?.trim() || null,
      type: itemDetails?.itemType,
    };
    options.set(JSON.stringify(item).toLowerCase(), item);
  }
  return [...options.values()];
}
