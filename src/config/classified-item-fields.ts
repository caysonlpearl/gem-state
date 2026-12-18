import { classifiedCategories } from "./classifieds.ts";
import { powersportsTypesForCategory } from "./powersports.ts";
import { normalizeRvSpecs, rvSpecs, rvType, rvTypes } from "./recreational-vehicles.ts";

export type ClassifiedItemField = {
  key: string;
  label: string;
  placeholder?: string;
  options?: readonly string[];
  required?: boolean;
};

export const industrialSubcategories = [
  "Air Compressors",
  "Cranes",
  "Commercial Trucks",
  "Backhoe Loaders",
  "Generators",
  "Hydraulics",
  "Pumps",
  "Truck Bodies",
  "Trailers",
  "Welding Equipment",
  "Boom Lift",
  "Drills",
  "Excavators",
  "Farm Equipment",
  "Fork Lifts",
  "Heavy Equipment/Tractors",
  "Industrial Equipment Rentals",
  "Ladders",
  "Machinery",
  "Other Industrial/Construction Equipment",
  "Parts - Heavy Equipment/Industrial/Semi Truck",
  "Power and Hand Tools",
  "Pressure Washers",
  "Saws",
  "Scissor Lifts",
  "Shipping Container",
  "Shop Tools",
  "Skid Steer Loaders",
  "Tool Storage",
  "Telehandlers",
  "Wheel Loaders",
  "Wanted/ISO - Industrial",
  "Woodworking Tools",
] as const;

export const firearmListingTypes = ["Firearm", "Accessory"] as const;

export const firearmTypes = [
  "Rifle",
  "Shotgun",
  "Handgun",
  "Revolver",
  "Muzzleloader",
  "Receiver / frame",
  "Other firearm",
] as const;

export const firearmBrands = [
  "Aero Precision",
  "Beretta",
  "Bergara",
  "Browning",
  "Canik",
  "Century Arms",
  "Christensen Arms",
  "Colt",
  "CZ",
  "Daniel Defense",
  "FN",
  "Glock",
  "Heckler & Koch",
  "Henry",
  "Kimber",
  "Marlin",
  "Mossberg",
  "Palmetto State Armory",
  "Remington",
  "Ruger",
  "Savage Arms",
  "SIG Sauer",
  "Smith & Wesson",
  "Springfield Armory",
  "Tikka",
  "Weatherby",
  "Winchester",
  "Other",
] as const;

export const firearmAccessoryTypes = [
  "Ammunition",
  "Cases & storage",
  "Cleaning & maintenance",
  "Grips & stocks",
  "Holsters",
  "Magazines",
  "Optics & sights",
  "Parts",
  "Reloading equipment",
  "Safes & locks",
  "Slings",
  "Targets & range gear",
  "Other accessories",
] as const;

function powersportsItemFields(category: string): ClassifiedItemField[] {
  return [
    {
      key: "itemType",
      label: "Vehicle type",
      options: powersportsTypesForCategory(category),
      required: true,
    },
    { key: "powersportsSubtype", label: "Subtype" },
    { key: "engineCc", label: "Engine displacement (cc)", placeholder: "686" },
    { key: "engineHours", label: "Engine hours", placeholder: "120" },
    { key: "seats", label: "Seat count", placeholder: "4" },
  ];
}

const boatTypes = [
  "Powerboat",
  "Pontoon boat",
  "Jet boat",
  "Runabout",
  "Utility boat",
  "Jon boat",
  "Outboard motor",
] as const;

// Suggestions for browse. Sellers can still describe less common styles in their own words.
export const recreationalSubtypeSuggestions: Record<string, readonly string[]> = {
  "rvs-campers": rvTypes,
  boats: boatTypes,
  trailers: [
    "Utility trailer",
    "Enclosed cargo trailer",
    "Car hauler",
    "Dump trailer",
    "Motorcycle trailer",
    "ATV trailer",
    "UTV trailer",
    "Boat trailer",
    "Gooseneck trailer",
    "Snowmobile trailer",
  ],
};

export const classifiedItemFields: Record<string, ClassifiedItemField[]> = {
  "cars-trucks": [{ key: "itemType", label: "Vehicle category" }],
  motorcycles: powersportsItemFields("motorcycles"),
  "rvs-campers": [
    { key: "itemType", label: "RV type", options: rvTypes },
    ...rvSpecs.map(({ key, label, unit }) => ({ key, label: unit ? `${label} (${unit})` : label })),
  ],
  boats: [{ key: "itemType", label: "Boat or marine type", options: boatTypes, required: true }],
  powersports: powersportsItemFields("powersports"),
  "auto-parts": [{ key: "itemType", label: "Part or accessory type" }],
  trailers: [{ key: "itemType", label: "Trailer type" }],
  firearms: [
    {
      key: "listingType",
      label: "Listing type",
      options: firearmListingTypes,
      required: true,
    },
    { key: "firearmType", label: "Firearm type", options: firearmTypes },
    { key: "brand", label: "Brand", options: firearmBrands },
    {
      key: "accessoryType",
      label: "Accessory type",
      options: firearmAccessoryTypes,
    },
    { key: "caliber", label: "Caliber / gauge", placeholder: "Example: 9mm, .308, 12 gauge" },
    { key: "model", label: "Model", placeholder: "Model name or number" },
  ],
  industrial: [
    {
      key: "itemType",
      label: "Industrial subcategory",
      options: industrialSubcategories,
      required: true,
    },
    { key: "equipmentType", label: "Equipment type" },
  ],
  furniture: [
    {
      key: "itemType",
      label: "Furniture type",
      placeholder: "Dining table, sofa, desk…",
      required: true,
    },
    { key: "material", label: "Material", placeholder: "Solid oak, leather…" },
    { key: "dimensions", label: "Dimensions", placeholder: "72 in W × 36 in D × 30 in H" },
  ],
  "apparel-accessories": [
    { key: "itemType", label: "Item type", placeholder: "Jacket, shoes, handbag…", required: true },
    { key: "size", label: "Size", placeholder: "Medium, 10, 32×30…" },
    { key: "brand", label: "Brand" },
    { key: "gender", label: "Fit / gender", options: ["Women", "Men", "Unisex", "Kids"] },
  ],
  "baby-kids": [
    {
      key: "itemType",
      label: "Item type",
      placeholder: "Stroller, toys, clothing…",
      required: true,
    },
    { key: "ageRange", label: "Age range", placeholder: "Newborn, 2–4 years…" },
    { key: "brand", label: "Brand" },
    {
      key: "safetyNotes",
      label: "Safety / recall notes",
      placeholder: "Include any recall or safety information",
    },
  ],
  "books-media": [
    {
      key: "itemType",
      label: "Book or media type",
      placeholder: "Fiction, textbooks, movies, music…",
    },
    {
      key: "format",
      label: "Format",
      options: ["Hardcover", "Paperback", "Audio", "DVD", "Vinyl", "Digital", "Other"],
      required: true,
    },
    { key: "author", label: "Author / artist" },
    { key: "isbn", label: "ISBN / catalog number" },
  ],
  collectibles: [
    {
      key: "itemType",
      label: "Collectible type",
      placeholder: "Card, coin, figure…",
      required: true,
    },
    { key: "maker", label: "Maker / brand" },
    { key: "era", label: "Era / year" },
    { key: "authenticity", label: "Authenticity / provenance" },
  ],
  "crafts-hobbies": [
    {
      key: "itemType",
      label: "Craft or hobby type",
      placeholder: "Quilting, model kit, supplies…",
      required: true,
    },
    { key: "materials", label: "Materials included" },
    {
      key: "skillLevel",
      label: "Skill level",
      options: ["Beginner", "Intermediate", "Advanced", "Any"],
    },
  ],
  electronics: [
    {
      key: "itemType",
      label: "Device type",
      placeholder: "Laptop, camera, speaker…",
      required: true,
    },
    { key: "brandModel", label: "Brand and model" },
    { key: "storageOrCapacity", label: "Storage / capacity" },
    { key: "compatibility", label: "Compatibility" },
  ],
  "health-beauty": [
    {
      key: "productType",
      label: "Product type",
      placeholder: "Skincare, fragrance, equipment…",
      required: true,
    },
    { key: "brand", label: "Brand" },
    {
      key: "sealedStatus",
      label: "Sealed / opened",
      options: ["Sealed", "Opened", "Used", "Not applicable"],
    },
    { key: "expiration", label: "Expiration date" },
  ],
  "home-garden": [
    {
      key: "itemType",
      label: "Item type",
      placeholder: "Lawn mower, decor, appliance…",
      required: true,
    },
    { key: "material", label: "Material" },
    { key: "dimensions", label: "Dimensions" },
    {
      key: "powerSource",
      label: "Power source",
      options: ["Electric", "Battery", "Gas", "Manual", "None", "Other"],
    },
  ],
  "jewelry-watches": [
    {
      key: "itemType",
      label: "Jewelry type",
      placeholder: "Ring, necklace, watch…",
      required: true,
    },
    { key: "metal", label: "Metal" },
    { key: "gemstone", label: "Gemstone" },
    { key: "size", label: "Size" },
  ],
  "musical-instruments": [
    {
      key: "instrumentType",
      label: "Instrument",
      placeholder: "Acoustic guitar, keyboard…",
      required: true,
    },
    { key: "brandModel", label: "Brand and model" },
    { key: "accessories", label: "Accessories included" },
  ],
  "office-business": [
    {
      key: "itemType",
      label: "Item type",
      placeholder: "Printer, desk, supplies…",
      required: true,
    },
    { key: "brand", label: "Brand" },
    { key: "quantity", label: "Quantity" },
    { key: "dimensions", label: "Dimensions" },
  ],
  "tickets-events": [
    { key: "itemType", label: "Event type", placeholder: "Concert, sports, theater…" },
    { key: "eventName", label: "Event", placeholder: "Event name", required: true },
    { key: "eventDate", label: "Event date", placeholder: "YYYY-MM-DD" },
    { key: "venue", label: "Venue" },
    { key: "sectionOrSeats", label: "Section / seats" },
    { key: "quantity", label: "Quantity" },
  ],
  "tools-equipment": [
    {
      key: "itemType",
      label: "Tool or equipment type",
      placeholder: "Drill, generator, trailer…",
      required: true,
    },
    { key: "brandModel", label: "Brand and model" },
    { key: "powerSource", label: "Power source" },
    { key: "hoursOrUsage", label: "Hours / usage" },
  ],
  "outdoor-sporting": [
    {
      key: "itemType",
      label: "Sport or outdoor item",
      placeholder: "Bike, skis, tent…",
      required: true,
    },
    { key: "brand", label: "Brand" },
    { key: "size", label: "Size" },
    { key: "includedGear", label: "Included gear" },
  ],
  "farm-garden": [
    {
      key: "itemType",
      label: "Farm or garden item",
      placeholder: "Tractor attachment, fencing…",
      required: true,
    },
    { key: "brandModel", label: "Brand and model" },
    { key: "dimensions", label: "Dimensions" },
    { key: "hoursOrUsage", label: "Hours / usage" },
  ],
  general: [
    { key: "itemType", label: "Item type", placeholder: "What are you selling?", required: true },
    { key: "brand", label: "Brand" },
    { key: "dimensions", label: "Dimensions" },
  ],
};

export function fieldsForClassifiedItem(category: string): ClassifiedItemField[] {
  return classifiedItemFields[category] ?? classifiedItemFields["general"] ?? [];
}

/** Canonical type field used by import review, editing, details and browse links. */
export function classifiedSubcategoryField(category: string): ClassifiedItemField {
  const fields = fieldsForClassifiedItem(category);
  return (
    fields.find((field) => ["itemType", "productType", "instrumentType"].includes(field.key)) ??
    fields[0]!
  );
}

export function classifiedSubcategorySearch(category: string, value: string) {
  return {
    category,
    itemDetailKey: classifiedSubcategoryField(category).key,
    itemDetailValue: value,
    ...(classifiedCategories.some(({ slug, group }) => slug === category && group === "motors")
      ? { vehicleMode: "results" as const }
      : {}),
  };
}

export function normalizeClassifiedItemDetails(
  category: string,
  value: Record<string, unknown> | null | undefined,
) {
  const allowed = new Set(fieldsForClassifiedItem(category).map((field) => field.key));
  const details = Object.fromEntries(
    Object.entries(value ?? {})
      .filter(([key, item]) => allowed.has(key) && typeof item === "string")
      .map(([key, item]) => [key, String(item).trim().slice(0, 200)])
      .filter(([, item]) => item),
  );
  if (category !== "rvs-campers") return details;
  const specs = normalizeRvSpecs(details);
  for (const { key } of rvSpecs) delete details[key];
  if (details.itemType) details.itemType = rvType(details.itemType) ?? details.itemType;
  return { ...details, ...specs };
}
