const equipmentTypes = [
  "commercial truck",
  "heavy duty truck",
  "heavy-duty truck",
  "truck tractor",
  "semi truck",
  "semi-truck",
  "day cab",
  "sleeper",
  "dump truck",
  "box truck",
  "straight truck",
  "flatbed truck",
  "service truck",
  "utility truck",
  "mechanic truck",
  "tow truck",
  "cab and chassis",
  "cab & chassis",
  "mixer truck",
  "roll-off truck",
  "garbage truck",
];

const commercialMakes = [
  "freightliner",
  "kenworth",
  "peterbilt",
  "mack",
  "western star",
  "autocar",
];
const commercialModels = [
  "vnl",
  "vnr",
  "vhd",
  "vnm",
  "prostar",
  "durastar",
  "workstar",
  "lonestar",
  "transtar",
  "f-650",
  "f650",
  "f-750",
  "f750",
  "vnl *",
  "vnr *",
  "vhd *",
  "vnm *",
];

export const commercialTruckFields = {
  "item_details->>itemType": equipmentTypes.map((value) => `*${value}*`),
  vehicle_body_style: equipmentTypes.map((value) => `*${value}*`),
  vehicle_make: commercialMakes,
  vehicle_model: commercialModels,
};

function matches(value: string | null | undefined, patterns: readonly string[]) {
  const normalized = value?.trim().toLowerCase() ?? "";
  return patterns.some((pattern) =>
    pattern.startsWith("*")
      ? normalized.includes(pattern.slice(1, -1))
      : pattern.endsWith("*")
        ? normalized.startsWith(pattern.slice(0, -1))
        : normalized === pattern,
  );
}

export function isCommercialTruck(listing: {
  itemDetails?: Record<string, string> | null | undefined;
  vehicle?:
    | {
        make?: string | null | undefined;
        model?: string | null | undefined;
        bodyStyle?: string | null | undefined;
      }
    | null
    | undefined;
}) {
  return (
    matches(listing.itemDetails?.itemType, commercialTruckFields["item_details->>itemType"]) ||
    matches(listing.vehicle?.bodyStyle, commercialTruckFields.vehicle_body_style) ||
    matches(listing.vehicle?.make, commercialTruckFields.vehicle_make) ||
    matches(listing.vehicle?.model, commercialTruckFields.vehicle_model)
  );
}
