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

const industrialVehicleTypes = [
  "Backhoe Loaders",
  "Telehandlers",
  "Wheel Loaders",
  "Truck Bodies",
  "Trailers",
  "Excavators",
  "Farm Equipment",
  "Fork Lifts",
  "Heavy Equipment/Tractors",
  "Parts - Heavy Equipment/Industrial/Semi Truck",
  "Skid Steer Loaders",
  "Boom Lift",
  "Scissor Lifts",
];

export const industrialVehicleFields = {
  ...commercialTruckFields,
  "item_details->>itemType": [
    ...commercialTruckFields["item_details->>itemType"],
    ...industrialVehicleTypes.map((type) => type.toLowerCase()),
  ],
};

export const industrialVehicleTitlePatterns = [
  "truck",
  "semi trailer",
  "truck-mounted",
  "transfer case",
  "tractor",
  "excavator",
  "skid steer",
  "forklift",
  "fork lift",
  "telehandler",
  "bulldozer",
  "backhoe",
  "front end loader",
  "crane body",
  "fuel tank",
  "hydraulic tank",
  "traction winch",
  "side mounted tool box",
  "uws toolbox",
  "peterbilt",
  "kenworth",
  "freightliner",
].map((term) => `*${term}*`);

type VehicleFacts = {
  itemDetails?: Record<string, string> | null | undefined;
  vehicle?:
    | {
        make?: string | null | undefined;
        model?: string | null | undefined;
        bodyStyle?: string | null | undefined;
        year?: number | null | undefined;
      }
    | null
    | undefined;
};

function matchesVehicleFields(listing: VehicleFacts, fields: typeof commercialTruckFields) {
  return (
    matches(listing.itemDetails?.itemType, fields["item_details->>itemType"]) ||
    matches(listing.vehicle?.bodyStyle, fields.vehicle_body_style) ||
    matches(listing.vehicle?.make, fields.vehicle_make) ||
    matches(listing.vehicle?.model, fields.vehicle_model)
  );
}

export function isCommercialTruck(listing: VehicleFacts) {
  return matchesVehicleFields(listing, commercialTruckFields);
}

export function isIndustrialVehicleListing(
  listing: VehicleFacts & {
    categorySlug?: string | null | undefined;
    title?: string | undefined;
  },
) {
  if (listing.categorySlug === "cars-trucks") return isCommercialTruck(listing);
  if (listing.categorySlug !== "industrial") return false;

  return (
    Boolean(listing.vehicle?.make || listing.vehicle?.model || listing.vehicle?.year != null) ||
    matchesVehicleFields(listing, industrialVehicleFields) ||
    matches(listing.title, industrialVehicleTitlePatterns)
  );
}
