import { dealerRvSubtype } from "./dealer-rv-types.ts";
import { normalizeRvSpecs, rvHasOdometer } from "../config/recreational-vehicles.ts";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import {
  categoryForPowersportsType,
  normalizePowersportsSubtype,
  normalizePowersportsType,
  powersportsMake,
  powersportsModelAndTrim,
} from "../config/powersports.ts";

export type InventorySourceType = "manual_upload" | "file_url" | "sftp" | "api" | "webhook";
export type InventoryFileFormat = "csv" | "xml" | "json";

/**
 * Keep run provenance truthful when a sample feed is loaded or a caller edits
 * the filename manually. A source's format is authoritative, so a generic
 * filename (or a filename with a different extension) is normalized before it
 * is persisted to the sync-run history.
 */
export function normalizeInventoryFilename(
  filename: string | null | undefined,
  format: InventoryFileFormat,
): string {
  const fallback = `dealership-inventory.${format}`;
  const trimmed = String(filename ?? "").trim();
  if (!trimmed) return fallback;
  const withoutExtension = trimmed.replace(/\.(csv|json|xml)$/i, "");
  return `${withoutExtension || "dealership-inventory"}.${format}`;
}
export type InventoryStatus =
  "active" | "sold" | "pending" | "reserved" | "removed" | "stale" | "invalid";

export type InventoryField =
  | "source_record_key"
  | "stock_number"
  | "vin"
  | "title"
  | "description"
  | "price"
  | "city"
  | "state"
  | "postal_code"
  | "status"
  | "make"
  | "model"
  | "year"
  | "trim"
  | "mileage"
  | "body_style"
  | "transmission"
  | "drivetrain"
  | "fuel_type"
  | "exterior_color"
  | "title_status"
  | "source_updated_at"
  | "photos";

export type InventoryMapping = Partial<Record<InventoryField, string>> & {
  __provider?: string;
  __dealer_id?: string;
  __dealer_location?: string;
  __dealer_website?: string;
  __dealer_city?: string;
  __dealer_state?: string;
  __dealer_postal_code?: string;
};

export const defaultInventoryMapping: InventoryMapping = {
  source_record_key: "stock_number",
  stock_number: "stock_number",
  vin: "vin",
  title: "title",
  description: "description",
  price: "price",
  city: "city",
  state: "state",
  postal_code: "postal_code",
  status: "status",
  make: "make",
  model: "model",
  year: "year",
  trim: "trim",
  mileage: "mileage",
  body_style: "body_style",
  transmission: "transmission",
  drivetrain: "drivetrain",
  fuel_type: "fuel_type",
  exterior_color: "exterior_color",
  title_status: "title_status",
  source_updated_at: "source_updated_at",
  photos: "photos",
};

export type InventoryMedia = {
  mediaUrl: string;
  position: number;
  altText: string | null;
  contentHash: string;
};

export type NormalizedInventoryRecord = {
  sourceRecordKey: string;
  stockNumber: string | null;
  vin: string | null;
  title: string;
  description: string | null;
  priceCents: number | null;
  city: string;
  state: string;
  postalCode: string | null;
  inventoryStatus: InventoryStatus;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: number | null;
  vehicleTrim: string | null;
  vehicleMileage: number | null;
  vehicleBodyStyle: string | null;
  vehicleTransmission: string | null;
  vehicleDrivetrain: string | null;
  vehicleFuelType: string | null;
  vehicleExteriorColor: string | null;
  vehicleTitleStatus: string | null;
  sourceUpdatedAt: string | null;
  contentHash: string;
  rawRecord: Record<string, string>;
  media: InventoryMedia[];
};

export type InventoryRowError = {
  rowNumber: number;
  message: string;
  field?: InventoryField;
};

export type InventoryParseResult = {
  headers: string[];
  rows: Record<string, string>[];
  records: NormalizedInventoryRecord[];
  errors: InventoryRowError[];
  duplicateKeys: string[];
  duplicateVins: string[];
};

/**
 * Adapter boundary for future XML, JSON, API, and webhook feeds. Reconciliation
 * consumes the same normalized result regardless of how the source arrived.
 */
export type InventoryFeedAdapter = {
  format: InventoryFileFormat;
  parse: (input: string, mapping?: InventoryMapping) => InventoryParseResult;
};

export type InventoryDiff = {
  created: number;
  updated: number;
  unchanged: number;
  stale: number;
};

export type ExistingInventoryRecord = {
  sourceRecordKey: string;
  vin: string | null;
  contentHash: string;
  inventoryStatus: InventoryStatus;
};

const REQUIRED_FIELDS: Array<[InventoryField, string]> = [
  ["source_record_key", "a stock number or source record key"],
  ["make", "make"],
  ["model", "model"],
  ["year", "year"],
  ["price", "price"],
  ["city", "city"],
  ["state", "state"],
];

const STATUS_ALIASES: Record<string, InventoryStatus> = {
  active: "active",
  available: "active",
  "in stock": "active",
  inventory: "active",
  "on lot": "active",
  sold: "sold",
  pending: "pending",
  reserved: "reserved",
  hold: "reserved",
  removed: "removed",
  deleted: "removed",
  stale: "stale",
  invalid: "invalid",
};

const clean = (value: unknown) => String(value ?? "").trim();

function normalizeHeader(value: string): string {
  return value.trim().replace(/^\uFEFF/, "");
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const values: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    const next = line[index + 1];
    if (character === '"') {
      if (quoted && next === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === delimiter && !quoted) {
      values.push(value);
      value = "";
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted field");
  values.push(value);
  return values;
}

export function parseCsv(
  input: string,
  { delimiter = ",", strictColumns = false } = {},
): { headers: string[]; rows: Record<string, string>[] } {
  const lines = input.replace(/^\uFEFF/, "").split(/\r?\n/);
  const logicalLines: string[] = [];
  let current = "";
  let quoted = false;
  for (const line of lines) {
    current = current ? `${current}\n${line}` : line;
    let quoteCount = 0;
    for (let index = 0; index < line.length; index += 1) {
      if (line[index] === '"' && line[index - 1] !== "\\") quoteCount += 1;
    }
    if (quoteCount % 2 !== 0) quoted = !quoted;
    if (!quoted) {
      if (current.trim()) logicalLines.push(current);
      current = "";
    }
  }
  if (current.trim()) throw new Error("CSV contains an unterminated quoted field");
  if (logicalLines.length === 0) throw new Error("CSV is empty");

  const headers = splitCsvLine(logicalLines[0]!, delimiter).map(normalizeHeader);
  if (headers.length === 0 || headers.some((header) => !header))
    throw new Error("CSV needs a header row");
  if (strictColumns && new Set(headers).size !== headers.length)
    throw new Error("Inventory export contains duplicate column names.");
  const rows = logicalLines.slice(1).map((line, index) => {
    const values = splitCsvLine(line, delimiter);
    if (strictColumns && values.length !== headers.length)
      throw new Error(`Inventory export row ${index + 2} has an incorrect column count.`);
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
  });
  return { headers, rows };
}

function toSnakeCase(value: string): string {
  return value
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function jsonValueToString(value: unknown, key: string): string {
  if (Array.isArray(value)) {
    if (key === "photos" || key === "photo_urls" || key === "images") {
      return value
        .map((item) =>
          typeof item === "object" && item !== null
            ? ((item as Record<string, unknown>)["url"] ??
              (item as Record<string, unknown>)["src"] ??
              "")
            : item,
        )
        .map(clean)
        .filter(Boolean)
        .join("|");
    }
    return value.map(clean).filter(Boolean).join("|");
  }
  if (value && typeof value === "object") return JSON.stringify(value);
  return clean(value);
}

function rowsFromJson(input: string): Record<string, string>[] {
  const parsed: unknown = JSON.parse(input);
  const rows = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? Object.values(parsed as Record<string, unknown>).find(Array.isArray)
      : null;
  const candidates = rows ?? (parsed && typeof parsed === "object" ? [parsed] : []);
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new Error("JSON must contain an array of inventory records.");
  }
  if (
    candidates.some(
      (candidate) => !candidate || typeof candidate !== "object" || Array.isArray(candidate),
    )
  ) {
    throw new Error("JSON inventory records must be objects.");
  }
  return candidates.map((candidate) => {
    const row: Record<string, string> = {};
    for (const [key, value] of Object.entries(candidate as Record<string, unknown>)) {
      const stringValue = jsonValueToString(value, toSnakeCase(key));
      row[key] = stringValue;
      row[toSnakeCase(key)] = stringValue;
    }
    return row;
  });
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

function rowsFromXml(input: string): Record<string, string>[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(input)) {
    throw new Error("XML declarations and entities are not allowed in feed uploads.");
  }
  if (XMLValidator.validate(input) !== true)
    throw new Error("Inventory XML is malformed or incomplete.");
  const recordTags = ["vehicle", "item", "listing", "ad", "record"];
  let matches: RegExpMatchArray[] = [];
  for (const tag of recordTags) {
    const tagMatches = [
      ...input.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "gi")),
    ];
    if (tagMatches.length > 0) {
      matches = tagMatches;
      break;
    }
  }
  if (matches.length === 0)
    throw new Error("XML must contain repeated vehicle or listing records.");

  return matches.map((match) => {
    const row: Record<string, string> = {};
    const body = match[1] ?? "";
    const leafTags = /<([A-Za-z_][\w:.-]*)\b[^>]*>(<!\[CDATA\[[\s\S]*?\]\]>|[^<]*)<\/\1>/gi;
    for (const leaf of body.matchAll(leafTags)) {
      const originalKey = leaf[1] ?? "";
      const key = toSnakeCase(originalKey);
      const value = decodeXml(leaf[2] ?? "");
      row[originalKey] = value;
      row[key] = value;
    }
    const photoValues = [
      ...body.matchAll(/<(?:photo|photo_url|image|image_url|url)\b[^>]*>([^<]+)<\//gi),
    ]
      .map((photo) => decodeXml(photo[1] ?? ""))
      .filter(Boolean);
    if (photoValues.length > 0) row["photos"] = photoValues.join("|");
    return row;
  });
}

function valueFor(
  row: Record<string, string>,
  field: InventoryField,
  mapping: InventoryMapping,
): string {
  const column = mapping[field] ?? defaultInventoryMapping[field] ?? field;
  return clean(row[column]);
}

function normalizePriceCents(value: string): number | null {
  const cleaned = value.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const number = Number(cleaned.includes(".") ? cleaned : Number(cleaned));
  if (!Number.isFinite(number) || number <= 0) return null;
  return Math.round(number * 100);
}

function normalizeInteger(value: string): number | null {
  const cleaned = value.replace(/[,\s]/g, "");
  if (!cleaned) return null;
  const number = Number(cleaned);
  return Number.isInteger(number) ? number : null;
}

function normalizeVin(value: string): string | null {
  const vin = value.replace(/[\s-]/g, "").toUpperCase();
  return vin || null;
}

function normalizeStatus(value: string): InventoryStatus {
  return STATUS_ALIASES[value.toLowerCase()] ?? "active";
}

function splitPhotos(value: string): string[] {
  return value
    .split(/[|;\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function contentHash(value: unknown): string {
  const input = JSON.stringify(value);
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function errorFor(rowNumber: number, field: InventoryField, message: string): InventoryRowError {
  return { rowNumber, field, message };
}

export function normalizeInventoryRows(
  rows: Record<string, string>[],
  mapping: InventoryMapping = {},
  options: { allowUnpriced?: boolean; allowUnknownYear?: boolean } = {},
): InventoryParseResult {
  const errors: InventoryRowError[] = [];
  const records: NormalizedInventoryRecord[] = [];
  const duplicateKeys: string[] = [];
  const duplicateVins: string[] = [];
  const seenKeys = new Set<string>();
  const seenVins = new Set<string>();

  rows.forEach((row, rowIndex) => {
    const rowNumber = rowIndex + 2;
    const sourceRecordKey =
      valueFor(row, "source_record_key", mapping) ||
      valueFor(row, "stock_number", mapping) ||
      valueFor(row, "vin", mapping);
    const vin = normalizeVin(valueFor(row, "vin", mapping));
    const yearText = valueFor(row, "year", mapping);
    const unknownYear = options.allowUnknownYear && /^(?:0+)?$/.test(yearText);
    for (const [field, label] of REQUIRED_FIELDS) {
      if (field === "price" && options.allowUnpriced) continue;
      if (field === "year" && unknownYear) continue;
      const value = field === "source_record_key" ? sourceRecordKey : valueFor(row, field, mapping);
      if (!value) errors.push(errorFor(rowNumber, field, `Missing ${label}.`));
    }
    if (sourceRecordKey && seenKeys.has(sourceRecordKey)) {
      duplicateKeys.push(sourceRecordKey);
      errors.push(
        errorFor(
          rowNumber,
          "source_record_key",
          `Duplicate source record key: ${sourceRecordKey}.`,
        ),
      );
    }
    if (vin && seenVins.has(vin)) {
      duplicateVins.push(vin);
      errors.push(errorFor(rowNumber, "vin", `Duplicate VIN in feed: ${vin}.`));
    }
    if (sourceRecordKey) seenKeys.add(sourceRecordKey);
    if (vin) seenVins.add(vin);

    const year = unknownYear ? null : normalizeInteger(yearText);
    if (!unknownYear && (year == null || year < 1900 || year > 2100))
      errors.push(errorFor(rowNumber, "year", "Year must be between 1900 and 2100."));
    const mileage = normalizeInteger(valueFor(row, "mileage", mapping));
    if (mileage != null && (mileage < 0 || mileage > 2000000))
      errors.push(errorFor(rowNumber, "mileage", "Mileage must be between 0 and 2,000,000."));
    const priceValue = valueFor(row, "price", mapping);
    const priceCents = normalizePriceCents(priceValue);
    const unpriced = options.allowUnpriced && /^(?:0(?:\.0+)?)?$/.test(priceValue.trim());
    if (priceCents == null && !unpriced)
      errors.push(errorFor(rowNumber, "price", "Price must be a positive dollar amount."));
    const statusValue = valueFor(row, "status", mapping);
    if (statusValue && !STATUS_ALIASES[statusValue.toLowerCase()])
      errors.push(errorFor(rowNumber, "status", "Unrecognized inventory status."));
    if (vin && !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin))
      errors.push(errorFor(rowNumber, "vin", "VIN must contain 17 valid characters."));
    const state = valueFor(row, "state", mapping).toUpperCase();
    if (state && !/^[A-Z]{2}$/.test(state))
      errors.push(errorFor(rowNumber, "state", "State must be a two-letter code."));
    const postalCode = valueFor(row, "postal_code", mapping) || null;
    if (postalCode && !/^\d{5}$/.test(postalCode))
      errors.push(errorFor(rowNumber, "postal_code", "Postal code must contain five digits."));
    const sourceUpdatedAt = valueFor(row, "source_updated_at", mapping) || null;
    if (sourceUpdatedAt && Number.isNaN(Date.parse(sourceUpdatedAt))) {
      errors.push(
        errorFor(rowNumber, "source_updated_at", "Source updated time must be a valid date."),
      );
    }
    const photos = splitPhotos(valueFor(row, "photos", mapping));
    for (const mediaUrl of photos) {
      try {
        const parsedUrl = new URL(mediaUrl);
        if (!["http:", "https:"].includes(parsedUrl.protocol))
          throw new Error("Unsupported protocol");
      } catch {
        errors.push(errorFor(rowNumber, "photos", `Photo URL is invalid: ${mediaUrl}.`));
      }
    }

    const rowErrors = errors.filter((error) => error.rowNumber === rowNumber);
    if (rowErrors.length > 0) return;

    const make = valueFor(row, "make", mapping);
    const model = valueFor(row, "model", mapping);
    const trim = valueFor(row, "trim", mapping) || null;
    const title =
      valueFor(row, "title", mapping) || [year, make, model, trim].filter(Boolean).join(" ");
    records.push({
      sourceRecordKey,
      stockNumber: valueFor(row, "stock_number", mapping) || null,
      vin,
      title,
      description: valueFor(row, "description", mapping) || null,
      priceCents,
      city: valueFor(row, "city", mapping),
      state,
      postalCode,
      inventoryStatus: normalizeStatus(statusValue),
      vehicleMake: make,
      vehicleModel: model,
      vehicleYear: year,
      vehicleTrim: trim,
      vehicleMileage: mileage,
      vehicleBodyStyle: valueFor(row, "body_style", mapping) || null,
      vehicleTransmission: valueFor(row, "transmission", mapping) || null,
      vehicleDrivetrain: valueFor(row, "drivetrain", mapping) || null,
      vehicleFuelType: valueFor(row, "fuel_type", mapping) || null,
      vehicleExteriorColor: valueFor(row, "exterior_color", mapping) || null,
      vehicleTitleStatus: valueFor(row, "title_status", mapping) || null,
      sourceUpdatedAt,
      contentHash: contentHash({ row, photos }),
      rawRecord: row,
      media: photos.map((mediaUrl, position) => ({
        mediaUrl,
        position,
        altText: title,
        contentHash: contentHash(mediaUrl),
      })),
    });
  });

  return {
    headers: Object.keys(rows[0] ?? {}),
    rows,
    records,
    errors,
    duplicateKeys,
    duplicateVins,
  };
}

function parseVirtualShowroomInventory(input: string, mapping: InventoryMapping) {
  const parsed = parseCsv(input, { delimiter: "|", strictColumns: true });
  const required = [
    "uniqueadindentifier",
    "categoryname",
    "manufacturer",
    "model",
    "year",
    "price",
    "newused",
    "itemurl",
    "stocknumber",
    "dealername",
    "dealercity",
    "dealerstate",
    "dealerpostalcode",
    "photo1",
    "description",
  ];
  if (required.some((header) => !parsed.headers.includes(header)))
    throw new Error("Virtual Business 360 RV export is missing required columns.");

  const dealerName = clean(mapping.__dealer_id).toLowerCase();
  if (!dealerName || parsed.rows.some((row) => clean(row.dealername).toLowerCase() !== dealerName))
    throw new Error("Virtual Business 360 RV export does not match the configured dealership.");

  const photoColumns = Array.from({ length: 25 }, (_, index) => `photo${index + 1}`);
  const rows = parsed.rows.map((row, index) => {
    const itemType = dealerRvSubtype(row.categoryname);
    if (!itemType)
      throw new Error(`Virtual Business 360 export row ${index + 2} has an unknown RV type.`);
    const condition = clean(row.newused).toLowerCase();
    if (condition !== "new" && condition !== "used")
      throw new Error(`Virtual Business 360 export row ${index + 2} has an unknown condition.`);
    const photos = photoColumns.map((key) => clean(row[key])).filter(Boolean);
    const description = clean(row.description)
      .replace(/<\/?(?:p|li|h[1-6])\b[^>]*>|<br\s*\/?\s*>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    const exactModel = clean(row.model);
    const dimensions = description.match(
      /\b(?:overall|exterior) length\s*:?\s*(\d{1,2})\s*(?:ft|feet|['′])(?:\s*(\d{1,2})\s*(?:in|["″]))?/i,
    );
    const specs = normalizeRvSpecs({
      rvLength: dimensions ? Number(dimensions[1]) + Number(dimensions[2] ?? 0) / 12 : undefined,
      rvSleeps: description.match(/\bsleeps\s*:?\s*(\d+)\b/i)?.[1],
      rvSlideOuts: description.match(/\bslide[ -]?outs?\s*:?\s*(\d+)\b/i)?.[1],
      rvDryWeight: description.match(
        /\b(?:dry weight|UVW)\s*:?\s*([\d,]+)\s*(?:lb\b|lbs\b|pounds?\b)/i,
      )?.[1],
    });
    const floorplan = exactModel.match(
      /^(.+?)\s+((?=[a-z\d-]*\d)(?=[a-z\d-]*[a-z])[a-z\d-]{3,})$/i,
    );
    return {
      source_record_key: clean(row.uniqueadindentifier),
      stock_number: clean(row.stocknumber),
      vin: clean(row.vinnumber),
      make: clean(row.manufacturer),
      title: [clean(row.year), clean(row.manufacturer), exactModel].filter(Boolean).join(" "),
      model: floorplan?.[1] ?? exactModel,
      trim: floorplan?.[2] ?? "",
      year: clean(row.year),
      price: clean(row.price),
      condition,
      status: "active",
      city: clean(row.dealercity),
      state: clean(row.dealerstate),
      postal_code: clean(row.dealerpostalcode).replace(/^(\d{5})-\d{4}$/, "$1"),
      mileage: rvHasOdometer(itemType) ? clean(row.miles) : "",
      body_style: clean(row.categoryname),
      category_slug: "rvs-campers",
      item_type: itemType,
      ...specs,
      url: clean(row.itemurl),
      description,
      photos: [...new Set(photos)].join("|"),
    };
  });
  return {
    ...normalizeInventoryRows(rows, mapping, { allowUnpriced: true }),
    headers: parsed.headers,
  };
}

const inventoryConditionCodes = new Map([
  ["n", "new"],
  ["new", "new"],
  ["u", "used"],
  ["used", "used"],
]);

function parseDealerOnInventory(input: string, mapping: InventoryMapping) {
  const lines = input.replace(/^\uFEFF/, "").split(/\r?\n/);
  const firstRecord = lines.slice(1).find((line) => line.trim());
  // DealerOn wraps each field in two apostrophes in this export. Preserve
  // commas and literal double quotes inside fields before standard CSV parsing.
  const parsed = firstRecord?.startsWith("''")
    ? parseCsv(
        [
          lines[0],
          ...lines.slice(1).map((line, index) => {
            if (!line.trim()) return "";
            if (!line.startsWith("''") || !line.endsWith("''"))
              throw new Error(`DealerOn export row ${index + 2} has invalid field wrapping.`);
            return line
              .slice(2, -2)
              .split("'',''")
              .map((value) => `"${value.replace(/"/g, '""')}"`)
              .join(",");
          }),
        ].join("\n"),
        { strictColumns: true },
      )
    : parseCsv(input, { strictColumns: true });
  const required = [
    "DealerId",
    "Vin",
    "StockNumber",
    "Type",
    "Year",
    "Make",
    "Model",
    "InternetPrice",
  ];
  if (required.some((column) => !parsed.headers.includes(column)))
    throw new Error("DealerOn export is missing required columns.");
  if (
    !mapping.__dealer_id ||
    parsed.rows.some((row) => clean(row.DealerId) !== mapping.__dealer_id)
  )
    throw new Error("DealerOn export does not match the configured dealership.");

  const rows = parsed.rows.map((row, index) => {
    const type = clean(row.Type).toLowerCase();
    const condition = inventoryConditionCodes.get(type);
    if (!condition) throw new Error(`DealerOn export row ${index + 2} has an unknown condition.`);

    // Prefer the actual unit photos. The vendor's first or stock photos cover
    // units for which it supplied no gallery.
    const originalPhotos = splitPhotos(clean(row.OriginalPhotos));
    const photos = originalPhotos.length
      ? originalPhotos
      : splitPhotos([row.FirstImage, row.StockPhotos].filter(Boolean).join("|"));
    return {
      source_record_key: clean(row.Vin).toUpperCase(),
      stock_number: clean(row.StockNumber),
      vin: clean(row.Vin),
      make: clean(row.Make),
      model: clean(row.Model),
      year: clean(row.Year),
      trim: clean(row.Trim),
      price: clean(row.InternetPrice),
      msrp: clean(row.Msrp).replace(/[$,\s]/g, ""),
      condition,
      certified: clean(row.Certified),
      status: "active",
      city: clean(mapping.__dealer_city),
      state: clean(mapping.__dealer_state),
      postal_code: clean(mapping.__dealer_postal_code),
      mileage: clean(row.Mileage),
      body_style: clean(row.BodyStyle) || clean(row.BodyType),
      transmission: clean(row.Transmission),
      drivetrain: clean(row.DriveTrain) || clean(row.DriveType),
      fuel_type: clean(row.FuelType),
      exterior_color: clean(row.ExteriorColor),
      description: clean(row.Comments),
      url: clean(row.VdpUrl),
      photos: [...new Set(photos)].slice(0, 80).join("|"),
    };
  });
  return {
    ...normalizeInventoryRows(rows, {}, { allowUnpriced: true }),
    headers: parsed.headers,
  };
}

function parseVAutoInventory(input: string, mapping: InventoryMapping): InventoryParseResult {
  const parsed = parseCsv(input, { strictColumns: true });
  const required = ["DealerId", "Stock #", "VIN", "New/Used", "Year", "Make", "Model", "Price"];
  if (required.some((column) => !parsed.headers.includes(column)))
    throw new Error("vAuto export is missing required columns.");
  if (
    !mapping.__dealer_id ||
    parsed.rows.some((row) => clean(row.DealerId) !== mapping.__dealer_id)
  )
    throw new Error("vAuto export does not match the configured dealership.");

  const rows = parsed.rows.map((row, index) => {
    const condition = inventoryConditionCodes.get(clean(row["New/Used"]).toLowerCase());
    if (!condition) throw new Error(`vAuto export row ${index + 2} has an unknown condition.`);
    return {
      source_record_key: clean(row.VIN).toUpperCase(),
      stock_number: clean(row["Stock #"]),
      vin: clean(row.VIN),
      make: clean(row.Make),
      model: clean(row.Model),
      year: clean(row.Year),
      trim: clean(row.Series) || clean(row["Series Detail"]),
      price: clean(row.Price),
      msrp: clean(row.MSRP).replace(/[$,\s]/g, ""),
      condition,
      certified: clean(row.Certified),
      status: "active",
      city: clean(mapping.__dealer_city),
      state: clean(mapping.__dealer_state),
      postal_code: clean(mapping.__dealer_postal_code),
      mileage: clean(row.Odometer),
      body_style: clean(row.Body),
      transmission: clean(row.Transmission),
      drivetrain: clean(row["Drivetrain Desc"]),
      fuel_type: clean(row.Fuel),
      exterior_color: clean(row.Colour),
      description: clean(row.Description),
      url: clean(row["VDP Link"]),
      photos: [...new Set(splitPhotos(clean(row.Photos)))].slice(0, 80).join("|"),
    };
  });
  return {
    ...normalizeInventoryRows(
      rows,
      { source_record_key: "source_record_key" },
      { allowUnpriced: true },
    ),
    headers: parsed.headers,
  };
}

function parseVincueInventory(input: string, mapping: InventoryMapping): InventoryParseResult {
  // VINCUE can leave an inch mark unescaped inside a quoted trim or body field.
  const repaired = input.replace(/(?<=[^",\r\n])"(?=[^",\r\n])/g, '""');
  const parsed = parseCsv(repaired, { strictColumns: true });
  const required = ["DealerID", "VIN", "StockNo", "New/Used", "Year", "Make", "Model", "PRICE"];
  if (required.some((column) => !parsed.headers.includes(column)))
    throw new Error("VINCUE export is missing required columns.");
  if (
    !mapping.__dealer_id ||
    parsed.rows.some((row) => clean(row.DealerID) !== mapping.__dealer_id)
  )
    throw new Error("VINCUE export does not match the configured dealership.");

  const rows = parsed.rows.map((row, index) => {
    const condition = inventoryConditionCodes.get(clean(row["New/Used"]).toLowerCase());
    if (!condition) throw new Error(`VINCUE export row ${index + 2} has an unknown condition.`);
    return {
      source_record_key: normalizeVin(clean(row.VIN)) ?? clean(row.StockNo),
      stock_number: clean(row.StockNo),
      vin: clean(row.VIN),
      make: clean(row.Make),
      model: clean(row.Model),
      year: clean(row.Year),
      trim: clean(row.Trim),
      price: clean(row.PRICE),
      msrp: clean(row.MSRP).replace(/[$,\s]/g, ""),
      condition,
      certified: clean(row.Certified),
      city: clean(mapping.__dealer_city),
      state: clean(mapping.__dealer_state),
      postal_code: clean(mapping.__dealer_postal_code),
      mileage: clean(row.Miles),
      body_style: clean(row.Body),
      transmission: clean(row.Transmission),
      drivetrain: clean(row.DriveLine),
      exterior_color: clean(row.ExteriorColor),
      description: clean(row.Description),
      url: clean(row.VDPURL),
      photos: [...new Set(splitPhotos(clean(row.PhotoURL)))].slice(0, 80).join("|"),
    };
  });
  return {
    ...normalizeInventoryRows(
      rows,
      { source_record_key: "source_record_key" },
      { allowUnpriced: true },
    ),
    headers: parsed.headers,
  };
}

function parseNetSourceInventory(input: string, mapping: InventoryMapping): InventoryParseResult {
  const parsed = parseCsv(input, { strictColumns: true });
  const required = [
    "Dealer_ID",
    "Unit_ID",
    "Stock_Number",
    "VIN",
    "Brand",
    "Model",
    "Type",
    "Year",
    "Condition",
    "Price",
    "Is_Sold",
    "City",
    "State",
    "ZipCode",
  ];
  if (required.some((column) => !parsed.headers.includes(column)))
    throw new Error("NetSource export is missing required columns.");
  if (
    !mapping.__dealer_id ||
    parsed.rows.some((row) => clean(row.Dealer_ID) !== mapping.__dealer_id)
  )
    throw new Error("NetSource export does not match the configured dealership.");

  const rows = parsed.rows
    .filter(
      (row) =>
        !(
          !clean(row.Year) &&
          !clean(row.VIN) &&
          !clean(row.Stock_Number) &&
          !clean(row.Price) &&
          !clean(row.Sale_Price) &&
          clean(row.Headline).toLowerCase() === "free roadside"
        ),
    )
    .map((row, index) => {
      const sold = clean(row.Is_Sold).toLowerCase();
      const condition = inventoryConditionCodes.get(clean(row.Condition).toLowerCase());
      if (!condition || !["true", "false"].includes(sold))
        throw new Error(`NetSource unit ${index + 1} has an unknown sale status or condition.`);
      const type = clean(row.Type);
      if (!/trailer/i.test(type))
        throw new Error(`NetSource unit ${index + 1} is outside the configured trailer inventory.`);
      // Some NetSource image fields prepend "http:" to an already absolute URL.
      const photos = clean(row.Images)
        .split(/,\s*(?=(?:http:)?https?:\/\/)/i)
        .map((url) => url.replace(/^http:(?=https?:\/\/)/i, "").trim())
        .filter(Boolean);
      return {
        source_record_key: clean(row.Unit_ID),
        stock_number: clean(row.Stock_Number),
        vin: clean(row.VIN),
        year: clean(row.Year),
        make: clean(row.Brand),
        model: clean(row.Model) || type,
        title: clean(row.Headline),
        body_style: type,
        category_slug: "trailers",
        item_type: type,
        description: clean(row.Description),
        price: normalizePriceCents(clean(row.Sale_Price))
          ? clean(row.Sale_Price)
          : clean(row.Price),
        msrp: clean(row.MSRP).replace(/[$,\s]/g, ""),
        condition,
        status: sold === "true" ? "sold" : clean(row.Status),
        city: clean(row.City),
        state: clean(row.State).toUpperCase() === "IDAHO" ? "ID" : clean(row.State),
        postal_code: clean(row.ZipCode),
        url: clean(row.VDP).replace(/^http:\/\//i, "https://"),
        photos: [...new Set(photos)].slice(0, 80).join("|"),
      };
    });
  return {
    ...normalizeInventoryRows(
      rows,
      { source_record_key: "source_record_key" },
      { allowUnpriced: true },
    ),
    headers: parsed.headers,
  };
}

function parseDealerCarSearchInventory(input: string, mapping: InventoryMapping) {
  const parsed = parseCsv(input, { strictColumns: true });
  const required = ["Dealer ID", "VIN", "Year", "Make", "Model", "New / Used"];
  if (required.some((field) => !parsed.headers.includes(field)))
    throw new Error("Dealer Car Search export is missing required columns.");
  if (
    !mapping.__dealer_id ||
    parsed.rows.some((row) => clean(row["Dealer ID"]) !== mapping.__dealer_id)
  )
    throw new Error("Dealer Car Search export does not match the configured dealership.");

  const rows = parsed.rows.map((row) => {
    const vin = normalizeVin(clean(row.VIN));
    const condition = clean(row["New / Used"]).toLowerCase();
    if (!vin || !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) || !/^(new|used)$/.test(condition))
      throw new Error("Dealer Car Search export contains an invalid VIN or vehicle condition.");
    const internetPrice = clean(row["Internet Price"]);
    return {
      source_record_key: vin,
      vin,
      stock_number: clean(row["Stock Number"]),
      make: clean(row.Make),
      model: clean(row.Model),
      year: clean(row.Year),
      trim: clean(row.Trim),
      price: normalizePriceCents(internetPrice) ? internetPrice : clean(row.Retail),
      msrp: clean(row.MSRP).replace(/[$,\s]/g, ""),
      condition,
      certified: /^(1|true|y|yes)$/i.test(clean(row["Certified Pre Owned"])) ? "true" : "false",
      city: clean(mapping.__dealer_city),
      state: clean(mapping.__dealer_state),
      postal_code: clean(mapping.__dealer_postal_code),
      mileage: clean(row.Mileage),
      body_style: clean(row["Body Type"]),
      transmission: clean(row["Transmission Type"]),
      drivetrain: clean(row["Drive Type"]),
      exterior_color: clean(row["Exterior Color"]),
      description: clean(row.Comments),
      url: clean(row["Vehicle Link"]),
      photos: clean(row.Images).replace(/,\s*(?=https?:\/\/)/gi, "|"),
    };
  });
  return {
    ...normalizeInventoryRows(
      rows,
      { source_record_key: "source_record_key" },
      { allowUnpriced: true },
    ),
    headers: parsed.headers,
  };
}

function parseAuction123Inventory(input: string, mapping: InventoryMapping): InventoryParseResult {
  const parsed = parseCsv(input, { strictColumns: true });
  const required = ["Dealer ID", "VIN", "Year", "Make", "Model", "Type", "Condition"];
  if (required.some((field) => !parsed.headers.includes(field)))
    throw Error("Auction123 export is missing required columns.");
  if (
    !mapping.__dealer_id ||
    parsed.rows.some((row) => clean(row["Dealer ID"]) !== mapping.__dealer_id)
  )
    throw Error("Auction123 export does not match the configured dealership.");

  const rows = parsed.rows.map((row) => {
    const identifier = normalizeVin(clean(row.VIN));
    const vin = identifier && /^[A-HJ-NPR-Z0-9]{17}$/.test(identifier) ? identifier : "";
    const rawType = clean(row.Type);
    const rawSubtype = clean(row["Sub Type"]);
    const offRoadMotorcycle = /^motorcycles?$/i.test(rawType) && /^off[- ]road$/i.test(rawSubtype);
    const type = offRoadMotorcycle ? "Dirt bike" : normalizePowersportsType(rawType);
    const condition = clean(row.Condition).toLowerCase();
    if (!identifier || !/^[A-Z0-9]+$/.test(identifier) || !type || !/^(new|used)$/.test(condition))
      throw Error("Auction123 export contains an invalid unit ID, vehicle type, or condition.");

    const make = powersportsMake(clean(row.Make));
    const { model, trim } = powersportsModelAndTrim(make, type, clean(row.Model), clean(row.Trim));
    const year = clean(row.Year);
    const subtype = rawSubtype.toLowerCase();
    const photos = clean(row["Image Urls"])
      .split(/\s*[|;\n]\s*|,\s*(?=https?:\/\/)/i)
      .map((url) =>
        url
          .trim()
          .replace(/^http:\/\/images\.auction123\.com\//i, "https://images.auction123.com/"),
      )
      .filter(
        (url) => /^https:\/\//i.test(url) && !/[?&](?:api_?key|key|token|access_token)=/i.test(url),
      );

    return {
      source_record_key: identifier,
      vin,
      stock_number: clean(row["Stock Number"]),
      make,
      model,
      trim,
      year,
      title: clean(row["Inventory Title"]) || [year, make, model, trim].filter(Boolean).join(" "),
      description: clean(row["Inventory Description"]).replace(/<[^>]*>/g, " "),
      price: clean(row["Internet Price"]),
      msrp: clean(row["MSRP Price"]).replace(/[$,]/g, ""),
      condition,
      city: clean(mapping.__dealer_city),
      state: clean(mapping.__dealer_state),
      postal_code: clean(mapping.__dealer_postal_code),
      mileage: clean(row.Mileage),
      body_style: type,
      transmission: clean(row.Transmission),
      drivetrain: clean(row.Drivetrain),
      exterior_color: clean(row["Exterior Color"] || row["Primary Color"]),
      photos: [...new Set(photos)].slice(0, 80).join("|"),
      category_slug: categoryForPowersportsType(type),
      item_type: type,
      powersports_subtype: offRoadMotorcycle
        ? ""
        : normalizePowersportsSubtype(
            type,
            subtype === "dual-purpose"
              ? "Dual sport"
              : subtype === "sport bike"
                ? "Sport"
                : rawSubtype,
          ),
      url: /^https:\/\//i.test(clean(row["Inventory URL"])) ? clean(row["Inventory URL"]) : "",
    };
  });
  return {
    ...normalizeInventoryRows(
      rows,
      { source_record_key: "source_record_key" },
      { allowUnpriced: true },
    ),
    headers: parsed.headers,
  };
}

export function parseAndNormalizeInventoryCsv(
  input: string,
  mapping: InventoryMapping = {},
): InventoryParseResult {
  if (mapping.__provider === "dealeron") return parseDealerOnInventory(input, mapping);
  if (mapping.__provider === "auction123") return parseAuction123Inventory(input, mapping);
  if (mapping.__provider === "dealercarsearch")
    return parseDealerCarSearchInventory(input, mapping);
  if (mapping.__provider === "vauto") return parseVAutoInventory(input, mapping);
  if (mapping.__provider === "vincue") return parseVincueInventory(input, mapping);
  if (mapping.__provider === "netsource") return parseNetSourceInventory(input, mapping);
  if (mapping.__provider === "virtualshowroom_cycletrader")
    return parseVirtualShowroomInventory(input, mapping);
  const parsed = parseCsv(input);
  if (mapping.__provider === "dealrcloud") {
    if (
      !mapping.__dealer_id ||
      !parsed.headers.includes("DealerID") ||
      parsed.rows.some((row) => clean(row.DealerID) !== mapping.__dealer_id)
    )
      throw new Error("Dealr.cloud feed does not match the configured dealership.");
    const rows = parsed.rows.map((row) => ({
      source_record_key: clean(row.VIN).toUpperCase(),
      stock_number: clean(row.Stock),
      vin: clean(row.VIN),
      description: clean(row.DealerComments),
      price: normalizePriceCents(clean(row.SpecialPrice))
        ? clean(row.SpecialPrice)
        : clean(row.ListPrice),
      city: clean(row.City),
      state: clean(row.State),
      postal_code: clean(row.Zip).replace(/^(\d{5})-\d{4}$/, "$1"),
      make: clean(row.Make),
      model: clean(row.Model),
      year: clean(row.Year),
      trim: clean(row.Trim),
      mileage: clean(row.Mileage),
      body_style: clean(row.BodyStyle) || clean(row.BodyType),
      transmission: clean(row.Transmission),
      drivetrain: clean(row.Drivetrain),
      fuel_type: clean(row.FuelType),
      exterior_color: clean(row.ExteriorColor),
      source_updated_at: clean(row.LastModifiedDate),
      photos: clean(row.PhotoURL).replace(/,\s*(?=https?:\/\/)/gi, "|"),
      condition: /^(1|true|yes)$/i.test(clean(row.IsNew)) ? "new" : "used",
      certified:
        /^(1|true|yes)$/i.test(clean(row.FactoryCertified)) ||
        /^(1|true|yes)$/i.test(clean(row.DealerCertified))
          ? "true"
          : "false",
    }));
    return {
      ...normalizeInventoryRows(rows, {}, { allowUnpriced: true }),
      headers: parsed.headers,
    };
  }
  if (mapping.__provider === "dealerslink") {
    // An exporter without account IDs is bound by its dedicated SFTP account and configured path.
    if (
      typeof mapping.__dealer_id !== "string" ||
      !parsed.headers.includes("accountId") ||
      parsed.rows.some((row) => clean(row.accountId) !== clean(mapping.__dealer_id))
    )
      throw new Error("DealersLink feed does not match the configured dealership.");
    const rows = parsed.rows.map((row) => {
      const condition = clean(row.newUsed).toLowerCase();
      const vin = normalizeVin(clean(row.vin));
      const saleStatus = clean(row.saleStatus).toLowerCase();
      if (!vin || !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) || !/^(new|used)$/.test(condition))
        throw new Error("DealersLink feed contains an invalid VIN or vehicle condition.");
      if (!saleStatus)
        throw new Error("DealersLink feed contains a vehicle with missing availability.");
      return {
        source_record_key: vin,
        stock_number: clean(row.stockNumber),
        vin,
        description: clean(row.descriptionNoHTML),
        price: clean(row.internetPrice),
        city: clean(mapping.__dealer_city),
        state: clean(mapping.__dealer_state),
        postal_code: clean(mapping.__dealer_postal_code),
        status: saleStatus === "available for sale" ? "active" : saleStatus,
        make: clean(row.make),
        model: clean(row.model),
        year: clean(row.year),
        trim: clean(row.trim),
        mileage: clean(row.mileage),
        body_style: clean(row.body),
        transmission: clean(row.transmission),
        drivetrain: clean(row.drive),
        fuel_type: clean(row.fuel),
        exterior_color: clean(row.exteriorColor),
        photos: clean(row.imageUrls).replace(/,\s*(?=https?:\/\/)/gi, "|"),
        condition,
        certified: /^(1|true|y|yes)$/i.test(clean(row.cpo)) ? "true" : "false",
      };
    });
    return {
      ...normalizeInventoryRows(
        rows,
        { source_record_key: "source_record_key" },
        { allowUnpriced: true },
      ),
      headers: parsed.headers,
    };
  }
  if (mapping.__provider === "overfuel") {
    if (
      !mapping.__dealer_id ||
      !parsed.headers.includes("Dealer ID") ||
      parsed.rows.some((row) => clean(row["Dealer ID"]) !== mapping.__dealer_id)
    )
      throw new Error("Overfuel feed does not match the configured dealership.");
    const rows = parsed.rows.map((original) => {
      const row = { ...original };
      // Cost is not needed to advertise inventory, even in private raw records.
      for (const key of Object.keys(row)) if (key.trim().toLowerCase() === "cost") delete row[key];
      const condition = clean(row.Condition).toLowerCase();
      row.condition = /^(pre-owned|preowned|used|certified)$/.test(condition) ? "used" : condition;
      row.certified = clean(row.Certified);
      row.msrp = clean(row.MSRP).replace(/[$,\s]/g, "");
      row.url = clean(row["VDP Url"]);
      const vin = normalizeVin(row.VIN) ?? "";
      // Pre-1981 vehicles can have a shorter manufacturer serial number.
      // Preserve it privately without misrepresenting it as a standard VIN.
      const legacyVin = Number(row.Year) < 1981 && /^[A-Z0-9]{5,16}$/.test(vin);
      row.__standard_vin = legacyVin ? "" : vin;
      if (legacyVin) row.legacy_vin = vin;
      return row;
    });
    return {
      ...normalizeInventoryRows(
        rows,
        {
          source_record_key: "Stock Number",
          stock_number: "Stock Number",
          vin: "__standard_vin",
          description: "Description",
          price: "Price",
          city: "Dealer City",
          state: "Dealer State",
          postal_code: "Dealer Zip",
          status: "Status",
          make: "Make",
          model: "Model",
          year: "Year",
          trim: "Trim",
          mileage: "Mileage",
          body_style: "Body",
          transmission: "Transmission",
          drivetrain: "Drivetrain",
          fuel_type: "Fuel",
          exterior_color: "Exterior Color",
          photos: "Photos",
          ...mapping,
        },
        { allowUnpriced: true },
      ),
      headers: parsed.headers,
    };
  }
  return { ...normalizeInventoryRows(parsed.rows, mapping), headers: parsed.headers };
}

export const csvInventoryAdapter: InventoryFeedAdapter = {
  format: "csv",
  parse: parseAndNormalizeInventoryCsv,
};

export function parseAndNormalizeInventoryJson(
  input: string,
  mapping: InventoryMapping = {},
): InventoryParseResult {
  return normalizeInventoryRows(rowsFromJson(input), mapping);
}

export function parseAndNormalizeInventoryXml(
  input: string,
  mapping: InventoryMapping = {},
): InventoryParseResult {
  if (mapping.__provider === "dealerspike") return parseDealerSpikeInventory(input, mapping);
  if (mapping.__provider === "rvonedata") return parseRvOneDataInventory(input, mapping);
  if (mapping.__provider === "dx1") return parseDx1Inventory(input, mapping);
  if (mapping.__provider === "automanager") return parseAutoManagerInventory(input, mapping);
  const rows = rowsFromXml(input);
  if (mapping.__provider !== "motive") return normalizeInventoryRows(rows, mapping);
  if (!mapping.__dealer_id || rows.some((row) => row.dealerid !== mapping.__dealer_id))
    throw new Error("Motive feed does not match the configured dealership.");
  // Motive supplies one complete inventory snapshot, numbered image fields and
  // a comma-separated imageUrls summary. Preserve unpriced cars and their real
  // availability; the public projection requires a price or safe photos.
  for (const row of rows) {
    const images = Object.keys(row)
      .filter((key) => /^image\d+$/i.test(key))
      .sort((a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")))
      .map((key) => row[key]);
    images.push(...(row.imageUrls ?? row.image_urls ?? "").split(",").map(clean));
    row.photos = [...new Set(images.filter(Boolean))].join("|");
  }
  return normalizeInventoryRows(
    rows,
    {
      source_record_key: "id",
      stock_number: "stocknumber",
      postal_code: "zipcode",
      mileage: "miles",
      body_style: "vehtype",
      exterior_color: "color",
      ...mapping,
      photos: "photos",
    },
    { allowUnpriced: true },
  );
}

type Dx1XmlNode = { [key: string]: Dx1XmlNode | Dx1XmlNode[] | string | undefined };

function parseAutoManagerInventory(input: string, mapping: InventoryMapping): InventoryParseResult {
  if (/<!DOCTYPE|<!ENTITY/i.test(input) || XMLValidator.validate(input) !== true)
    throw Error("AutoManager inventory XML is unsafe or incomplete.");

  type Vehicle = Record<string, string | { PhotoURL?: string | string[] } | undefined>;
  const { Inventory: inventory } = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
  }).parse(input) as {
    Inventory?: { "@_clientId"?: string; Vehicle?: Vehicle | Vehicle[] };
  };
  if (!mapping.__dealer_id || inventory?.["@_clientId"] !== mapping.__dealer_id)
    throw Error("AutoManager inventory does not match the configured dealership.");
  const vehicles = [inventory.Vehicle ?? []].flat();
  if (!vehicles.length) throw Error("AutoManager XML contains no vehicles.");

  const website = new URL(mapping.__dealer_website ?? "");
  const rows = vehicles.map((vehicle) => {
    const field = (name: string) => (typeof vehicle[name] === "string" ? clean(vehicle[name]) : "");
    const id = field("ID");
    if (!id) throw Error("AutoManager contains a vehicle without a stable ID.");
    const saleStatus = field("SaleStatus").toLowerCase();
    const status =
      field("DateSold") || saleStatus === "sold"
        ? "sold"
        : saleStatus === "available" && field("Status1") === "A"
          ? "active"
          : "pending";
    const photoList = typeof vehicle.PhotoURLs === "object" ? vehicle.PhotoURLs.PhotoURL : null;
    const photos = [photoList ?? []].flat().filter((photo) => {
      try {
        const url = new URL(photo);
        return url.protocol === "https:" && !url.username && !url.password && !url.search;
      } catch {
        return false;
      }
    });
    const detailUrl = field("VdpUrl");
    let url = "";
    if (detailUrl) {
      const detail = new URL(detailUrl);
      if (detail.hostname.replace(/^www\./, "") !== website.hostname.replace(/^www\./, ""))
        throw Error("AutoManager returned an inventory link for another dealership.");
      if (
        website.protocol === "https:" &&
        /^https?:$/.test(detail.protocol) &&
        !detail.username &&
        !detail.password &&
        /^\/vehicle-details\/[a-z0-9-]+\/?$/i.test(detail.pathname)
      )
        url = new URL(detail.pathname, website).href;
    }
    return {
      source_record_key: id,
      stock_number: field("StockNum"),
      vin: field("VIN"),
      year: field("Year"),
      make: field("Make"),
      model: field("Model"),
      trim: field("ModelNum") || field("SubModel"),
      description: field("Description") || field("Tagline"),
      condition: field("Type"),
      status,
      price: field("InternetPrice"),
      city: field("City") || clean(mapping.__dealer_city),
      state: field("State") || clean(mapping.__dealer_state),
      postal_code: field("Zip") || clean(mapping.__dealer_postal_code),
      body_style: field("Style"),
      transmission: field("Transmission"),
      drivetrain: field("Drivetrain"),
      fuel_type: field("Fuel"),
      exterior_color: field("ExtColor_Factory") || field("ExtColor"),
      mileage: field("Mileage"),
      source_updated_at: field("InventoryModified"),
      url,
      photos: [...new Set(photos)].slice(0, 80).join("|"),
    };
  });
  return normalizeInventoryRows(
    rows,
    { source_record_key: "source_record_key" },
    { allowUnpriced: true },
  );
}

const dx1BoatCategories = new Set(["power boats outboard", "power boats inboard", "small boats"]);
const dx1BoatTypes = new Map([
  ["outboards 4 stroke", "Outboard motor"],
  ["pontoon boats", "Pontoon boat"],
  ["jet boats", "Jet boat"],
  ["runabouts", "Runabout"],
  ["utility boats", "Utility boat"],
  ["jon boats", "Jon boat"],
]);

function parseDx1Inventory(input: string, mapping: InventoryMapping): InventoryParseResult {
  if (/<!DOCTYPE|<!ENTITY/i.test(input) || XMLValidator.validate(input) !== true)
    throw Error("DX1 inventory XML is unsafe or incomplete.");
  const field = (node: Dx1XmlNode | undefined, name: string) =>
    typeof node?.[name] === "string" ? clean(node[name]) : "";
  const list = (value: Dx1XmlNode | Dx1XmlNode[] | string | undefined): Dx1XmlNode[] =>
    typeof value === "object" ? (Array.isArray(value) ? value : [value]) : [];
  const website = (value: string) => {
    try {
      const url = new URL(value);
      return /^https?:$/.test(url.protocol) && !url.username && !url.password
        ? url.hostname.replace(/^www\./, "")
        : "";
    } catch {
      return "";
    }
  };
  const tree = new XMLParser({ ignoreAttributes: false, parseTagValue: false }).parse(input) as {
    inventoryFeed?: Dx1XmlNode;
  };
  const feed = tree.inventoryFeed;
  const dealer = feed?.dealer as Dx1XmlNode | undefined;
  const expectedSite = website(clean(mapping.__dealer_website));
  if (
    field(feed, "@_version") !== "2.0" ||
    field(feed?.provider as Dx1XmlNode, "name") !== "DX1" ||
    !expectedSite ||
    website(field(dealer, "websiteUrl")) !== expectedSite ||
    (mapping.__dealer_id && field(dealer, "@_id") !== mapping.__dealer_id)
  )
    throw Error("DX1 feed does not match the configured dealership website or format.");

  const location = dealer?.location as Dx1XmlNode | undefined;
  const units = list((feed?.inventoryUnits as Dx1XmlNode | undefined)?.inventoryUnit);
  if (!units.length) throw Error("DX1 XML contains no inventory units.");

  const rows = units.map((unit) => {
    const id = field(unit, "@_id");
    if (!id) throw Error("DX1 contains a unit without a stable ID.");
    const typeLabel = field(unit, "type");
    const category = field(unit, "category");
    const catalogType = field(unit, "manufacturerCategory");
    const boat = dx1BoatCategories.has(category.toLowerCase())
      ? (dx1BoatTypes.get(typeLabel.toLowerCase()) ?? "Powerboat")
      : "";
    const exactModel = field(unit, "modelName");
    const rv = /\btoy haulers?\b/i.test(catalogType + " " + exactModel)
      ? "Toy hauler"
      : /\bcamp(?:er|ing)\b/i.test(typeLabel + " " + catalogType)
        ? "Travel trailer"
        : dealerRvSubtype(typeLabel) || dealerRvSubtype(catalogType);
    const isTrailer = /\btrailers?\b/i.test(category);
    const trailer = /\bboat\b/i.test(typeLabel)
      ? "Boat trailer"
      : /\bsnowmobile\b/i.test(catalogType)
        ? "Snowmobile trailer"
        : /\bgoosenecks?\b/i.test(typeLabel)
          ? "Gooseneck trailer"
          : "Utility trailer";
    const type =
      normalizePowersportsType(typeLabel.replace(/^motorcycle\s+off[ -]road$/i, "Dirt bike")) ??
      normalizePowersportsType(category.replace(/^utility vehicles?$/i, "Side-by-side"));
    const categorySlug = rv
      ? "rvs-campers"
      : isTrailer
        ? "trailers"
        : boat
          ? "boats"
          : type
            ? categoryForPowersportsType(type)
            : "";
    const itemType = rv || (isTrailer ? trailer : boat || type || typeLabel);
    const powersportsSubtype =
      type === "Golf cart" && /electric/i.test(typeLabel)
        ? "Electric"
        : type === "E-bike" && /mountain/i.test(typeLabel)
          ? "Mountain"
          : type === "Personal transporter" && /electric scooter/i.test(catalogType)
            ? "Electric scooter"
            : "";
    const make = powersportsMake(field(unit, "make"));
    const { model, trim } =
      type && !isTrailer && !rv
        ? powersportsModelAndTrim(make, type, exactModel, "")
        : { model: exactModel, trim: "" };
    const rentalFlag = field(unit, "isRental");
    const pricing = unit.pricing as Dx1XmlNode | undefined;
    const showPrice =
      rentalFlag === "false" &&
      field(pricing, "@_currency") === "USD" &&
      field(pricing, "isPriceHidden") === "false";
    const price = showPrice
      ? (["totalPrice", "specialPrice", "currentPrice"]
          .map((key) => field(pricing, key))
          .find((value) => normalizePriceCents(value) !== null) ?? "")
      : "";
    const odometer = unit.odometer as Dx1XmlNode | undefined;
    const reading = field(odometer, "value");
    const unitOfMeasure = field(odometer, "unit");
    const miles = unitOfMeasure === "km" ? Number(reading) / 1.609344 : Number(reading);
    const photos = list((unit.media as Dx1XmlNode | undefined)?.mediaItem)
      .filter((media) => field(media, "type") === "image")
      .sort((a, b) => Number(field(a, "seq")) - Number(field(b, "seq")))
      .map((media) => field(media, "url"))
      .filter(
        (url) => /^https:\/\//i.test(url) && !/[?&](?:api_?key|key|token|access_token)=/i.test(url),
      );
    const vin = normalizeVin(field(unit, "vin"));
    const detailUrl = field(unit, "detailUrl");
    const year = field(unit, "year");
    return {
      source_record_key: id,
      stock_number: field(unit, "stockNumber"),
      vin: vin && /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? vin : "",
      make,
      model,
      trim,
      year,
      condition: field(unit, "condition"),
      description: field(unit, "description") || field(unit, "tagline"),
      status: categorySlug && /^(true|false)$/.test(rentalFlag) ? "active" : "pending",
      listing_mode: rentalFlag === "true" ? "rent" : "",
      price,
      msrp: showPrice ? field(pricing, "retailPrice") : "",
      city: field(location, "city") || clean(mapping.__dealer_city),
      state: field(location, "state") || clean(mapping.__dealer_state),
      postal_code: (field(location, "postalCode") || clean(mapping.__dealer_postal_code)).replace(
        /^(\d{5})-\d{4}$/,
        "$1",
      ),
      category_slug: categorySlug,
      item_type: itemType,
      powersports_subtype: powersportsSubtype,
      body_style: itemType,
      provider_category: category,
      exterior_color: field(unit, "primaryColor"),
      source_updated_at: field(unit, "updatedAt") || field(unit, "createdAt"),
      mileage:
        reading && ["mi", "km"].includes(unitOfMeasure) && Number.isFinite(miles)
          ? String(Math.round(miles))
          : "",
      engine_hours: unitOfMeasure === "hr" && /^\d+(?:\.\d+)?$/.test(reading) ? reading : "",
      url: website(detailUrl) === expectedSite && /^https:\/\//i.test(detailUrl) ? detailUrl : "",
      photos: [...new Set(photos)].slice(0, 80).join("|"),
    };
  });
  return normalizeInventoryRows(
    rows,
    { source_record_key: "source_record_key" },
    { allowUnpriced: true, allowUnknownYear: true },
  );
}

const RV_ONE_DATA_TYPES = new Map([
  ["motor home class a", "Class A"],
  ["motor home class b", "Class B"],
  ["motor home class c", "Class C"],
  ["toy hauler travel trailer", "Toy hauler"],
  ["toy hauler fifth wheel", "Toy hauler"],
]);

function parseRvOneDataInventory(input: string, mapping: InventoryMapping): InventoryParseResult {
  if (/<!DOCTYPE|<!ENTITY/i.test(input) || XMLValidator.validate(input) !== true)
    throw Error("RVOneData inventory XML is unsafe or incomplete.");
  type XmlNode = Record<string, unknown>;
  type Location = XmlNode & { units?: { unit?: XmlNode | XmlNode[] } };
  const field = (node: XmlNode | undefined, key: string) =>
    typeof node?.[key] === "string" ? clean(node[key]) : "";
  const list = <T>(value: T | T[] | undefined): T[] =>
    Array.isArray(value) ? value : value == null || value === "" ? [] : [value];
  const { account } = new XMLParser({ parseTagValue: false }).parse(input) as {
    account?: XmlNode & {
      locations?: { location?: Location | Location[] };
    };
  };
  const locations = list<Location>(account?.locations?.location);
  const location = locations[0];
  if (
    !mapping.__dealer_id ||
    !mapping.__dealer_location ||
    field(account, "id") !== mapping.__dealer_id ||
    locations.length !== 1 ||
    field(location, "id") !== mapping.__dealer_location
  )
    throw Error("RVOneData feed does not match the configured account and location.");
  const units = list(location.units?.unit);
  if (!units.length) throw Error("RVOneData XML contains no inventory units.");

  const rows = units.map((unit) => {
    const id = field(unit, "id");
    if (!id) throw Error("RVOneData contains a unit without a stable ID.");
    const rawType = field(unit, "productType");
    const bodyStyle = RV_ONE_DATA_TYPES.get(rawType.toLowerCase()) ?? rawType;
    const itemType = dealerRvSubtype(bodyStyle);
    if (!itemType) throw Error("RVOneData contains an unmapped RV type.");

    const isNew = field(unit, "isNew").toLowerCase();
    if (isNew !== "true" && isNew !== "false")
      throw Error("RVOneData contains an unmapped inventory condition.");
    const providerStatus = field(unit, "status").toLowerCase();
    const status = Object.hasOwn(STATUS_ALIASES, providerStatus)
      ? STATUS_ALIASES[providerStatus]
      : null;
    if (!status) throw Error("RVOneData contains an unmapped inventory status.");
    // The feed labels some order-only and sale-pending units Active.
    const pitch = field(unit, "salesPitch");
    const pending = /\b(?:on order|available to order|not in stock|sale pending)\b/i.test(pitch);
    const photos = list((unit.assets as { asset?: XmlNode | XmlNode[] })?.asset)
      .filter((asset) => field(asset, "assetType") === "Unit Photo")
      .map((asset) => field(asset, "url"))
      .filter(
        (url) => /^https:\/\//i.test(url) && !/[?&](?:api_?key|key|token|access_token)=/i.test(url),
      );
    const description = field(unit, "details")
      .replace(/<\/?(?:p|li|h[1-6])\b[^>]*>|<br\s*\/?\s*>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    const url = field(unit, "itemDetailUrl");
    const properties = unit.properties as XmlNode | undefined;
    const lengthInches = Number(field(properties, "length"));
    const specs = normalizeRvSpecs({
      rvLength: lengthInches > 0 ? lengthInches / 12 : undefined,
      rvSleeps: field(properties, "sleeps"),
      rvSlideOuts: field(properties, "slideCount"),
      rvDryWeight: field(properties, "dryWeight"),
    });
    return {
      source_record_key: id,
      stock_number: field(unit, "stockNumber"),
      make: field(unit, "manufacturer"),
      model: field(unit, "make"),
      trim: field(unit, "model"),
      year: field(unit, "year"),
      price: field(unit.prices as XmlNode, "sales"),
      msrp: field(unit.prices as XmlNode, "msrp"),
      condition: isNew === "true" ? "new" : "used",
      status: status === "active" && pending ? "pending" : status,
      city: field(location, "city"),
      state: field(location, "state"),
      postal_code: field(location, "zip"),
      mileage: rvHasOdometer(itemType)
        ? field(properties, "mileage") || field(properties, "miles")
        : "",
      body_style: bodyStyle,
      category_slug: "rvs-campers",
      item_type: itemType,
      ...specs,
      url: /^https:\/\//i.test(url) ? url : "",
      description: description || pitch,
      photos: [...new Set(photos)].slice(0, 80).join("|"),
    };
  });
  return normalizeInventoryRows(
    rows,
    { source_record_key: "source_record_key" },
    { allowUnpriced: true },
  );
}

function parseDealerSpikeInventory(input: string, mapping: InventoryMapping): InventoryParseResult {
  if (/<!DOCTYPE|<!ENTITY/i.test(input))
    throw Error("XML declarations and entities are not allowed.");
  if (XMLValidator.validate(input) !== true)
    throw Error("Inventory XML is malformed or incomplete.");
  const tree: unknown = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true,
    parseTagValue: false,
  }).parse(input);
  const header = (tree as { feed?: Record<string, unknown> }).feed;
  const customer = typeof header?.customer === "string" ? header.customer.trim() : "";
  if (customer && mapping.__dealer_id && customer !== mapping.__dealer_id)
    throw Error("Dealer Spike feed does not match the configured dealership.");

  const units: Record<string, unknown>[] = [];
  function collect(node: unknown) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const entry of node) collect(entry);
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (/^(unit|vehicle|listing|inventoryitem|inventoryunit|item)$/i.test(key)) {
        const candidates = Array.isArray(value) ? value : [value];
        for (const candidate of candidates) {
          if (!candidate || typeof candidate !== "object" || Array.isArray(candidate))
            throw Error("Dealer Spike contains an invalid inventory unit.");
          units.push(candidate as Record<string, unknown>);
        }
      } else {
        collect(value);
      }
    }
  }
  collect(tree);
  if (units.length === 0) throw Error("Dealer Spike XML contains no inventory units.");
  const rows = units.map((unit) => {
    const fields = Object.fromEntries(
      Object.entries(unit).map(([key, value]) => [
        key.toLowerCase().replace(/[^a-z0-9]/g, ""),
        value,
      ]),
    );
    const field = (...keys: string[]) =>
      keys
        .map((key) => fields[key])
        .filter(
          (value): value is string | number =>
            typeof value === "string" || typeof value === "number",
        )
        .map(clean)
        .find(Boolean) ?? "";
    const unitDealer = field("dealerid", "locationid", "accountid") || customer;
    if (mapping.__dealer_id && unitDealer !== mapping.__dealer_id)
      throw Error("Dealer Spike feed does not match the configured dealership.");
    if (
      mapping.__dealer_location &&
      field("location").toLowerCase() !== mapping.__dealer_location.trim().toLowerCase()
    )
      throw Error("Dealer Spike contains inventory from another location.");
    const rawType = field(
      "type",
      "vehicletype",
      "itemtype",
      "unittype",
      "category",
      "bodytype",
      "modeltype",
    );
    const subtype =
      field("subtype", "itemsubtype", "class", "vehicleclass", "modeltypestyle") ||
      (/^cruiser[\s/]+v[\s-]*twin$/i.test(rawType) ? "Cruiser" : "");
    const type =
      /^motorcycles?$/i.test(rawType) &&
      /^(trail|off[ -]road|motocross|enduro|trials)$/i.test(subtype)
        ? "Dirt bike"
        : (normalizePowersportsType(rawType) ?? normalizePowersportsType(subtype));
    if (!type) throw Error("Dealer Spike contains an unmapped vehicle type.");
    const make = powersportsMake(field("make", "manufacturer", "itemmake", "brand"));
    const exactModel = field("model", "itemmodel", "modelname");
    const { model, trim } = powersportsModelAndTrim(
      make,
      type,
      exactModel,
      field("trim", "itemtrim", "variant", "trimname"),
    );
    const year = field("year", "modelyear", "itemyear");
    const stock = field("stocknumber", "stockno", "stock");
    const vin = normalizeVin(field("vin", "vehicleidentificationnumber"));
    const validVin = vin && /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? vin : "";
    const condition = field("usage", "usagestatus", "inventorytype", "condition").toLowerCase();
    const description = field("description", "dealerdescription", "comments");
    const displacement = description
      .match(/<(?:b|strong)>\s*Displacement\s*:?\s*<\/(?:b|strong)>([^<]*)/i)?.[1]
      ?.match(/[\d,.]+\s*cc\b/i)?.[0];
    const metricType = field("metrictype").toLowerCase();
    const availability = field("status", "availability", "inventorystatus").toLowerCase();
    const status = /^(sold|unavailable|inactive|out of stock)$/.test(availability)
      ? "removed"
      : /^(on order|in transit|coming soon|pre[ -]?order)$/.test(availability)
        ? "pending"
        : !availability || availability === "for sale"
          ? "active"
          : Object.hasOwn(STATUS_ALIASES, availability)
            ? STATUS_ALIASES[availability]
            : null;
    if (!status) throw Error("Dealer Spike contains an unmapped inventory status.");
    const photos = [
      field("imageurl", "photourl", "imageurls", "itemthumbnailurl"),
      ...Object.entries(unit)
        .filter(([key]) => /^(images?|photos?|pictures?)$/i.test(key))
        .flatMap(([, value]) => {
          const links: string[] = [];
          function append(entry: unknown) {
            if (typeof entry === "string") links.push(entry);
            else if (entry && typeof entry === "object") {
              for (const [key, nested] of Object.entries(entry)) {
                if (
                  Array.isArray(entry) ||
                  /^(image|imageurl|photo|photourl|picture|url|src|href|#text|@_url)$/i.test(key)
                )
                  append(nested);
              }
            }
          }
          append(value);
          return links;
        }),
    ]
      .flatMap((value) => value.split(/\s*[|;\n]\s*|,\s*(?=https?:\/\/|\/\/)/i))
      .map((value) => clean(value).replace(/^\/\//, "https://"))
      .filter(
        (value) =>
          /^https:\/\//i.test(value) && !/[?&](?:api_?key|key|token|access_token)=/i.test(value),
      );
    const numeric = (value: string, limit: number, integer = false) => {
      const raw = value.match(
        /^([\d,]+(?:\.\d{1,2})?)\s*(?:cc|hours?|hrs?|miles?|mi|seats?)?$/i,
      )?.[1];
      const number = Number(raw?.replaceAll(",", ""));
      return Number.isFinite(number) &&
        number >= 0 &&
        number <= limit &&
        (!integer || Number.isInteger(number))
        ? String(number)
        : "";
    };
    const url = field("vehicleurl", "itemurl", "detailurl", "vdpurl", "url", "link").replace(
      /^\/\//,
      "https://",
    );
    return {
      source_record_key:
        field("id", "unitid", "inventoryid", "productid", "itemid") || stock || validVin,
      stock_number: stock,
      vin: validVin,
      title: [year, make, model, trim].filter(Boolean).join(" "),
      description: description.replace(/<[^>]*>/g, " "),
      price: field("saleprice", "internetprice", "webprice", "itemprice", "price"),
      msrp: field("msrp", "retailprice").replace(/[$,]/g, ""),
      city: field("city", "dealercity") || clean(mapping.__dealer_city),
      state: field("state", "dealerstate") || clean(mapping.__dealer_state),
      postal_code: (
        field("zip", "zipcode", "postalcode") || clean(mapping.__dealer_postal_code)
      ).replace(/^(\d{5})-\d{4}$/, "$1"),
      status,
      condition: /^(new|n)$/.test(condition)
        ? "new"
        : /^(used|u|pre.?owned|certified)$/.test(condition)
          ? "used"
          : "",
      make,
      model,
      year,
      trim,
      mileage: numeric(
        field("mileage", "odometer", "miles") ||
          (metricType === "miles" ? field("metricvalue") : ""),
        2_000_000,
        true,
      ),
      body_style: type,
      transmission: field("transmission"),
      drivetrain: field("drivetrain", "drivetype", "drive"),
      fuel_type: field("fueltype", "fuel"),
      exterior_color: field("color", "exteriorcolor", "primarycolor"),
      photos: [...new Set(photos)].slice(0, 80).join("|"),
      category_slug: categoryForPowersportsType(type),
      item_type: type,
      powersports_subtype: normalizePowersportsSubtype(type, subtype),
      engine_cc: numeric(
        field("enginecc", "displacement", "enginedisplacement") || displacement || "",
        20_000,
      ),
      engine_hours: numeric(
        field("enginehours", "hours") || (metricType === "hours" ? field("metricvalue") : ""),
        100_000,
      ),
      seats: numeric(field("seats", "seatcount", "passengercapacity"), 30, true),
      url: /^https:\/\//i.test(url) ? url : "",
    };
  });
  return normalizeInventoryRows(
    rows,
    { source_record_key: "source_record_key" },
    { allowUnpriced: true },
  );
}

/** Reject incomplete snapshots before reconciliation can mark inventory missing. */
export function inventorySnapshotRejection(
  result: InventoryParseResult,
  minimumRows: number,
): string | null {
  if (result.errors.length > 0)
    return `Feed rejected: ${new Set(result.errors.map((error) => error.rowNumber)).size} invalid row(s); existing inventory retained.`;
  if (result.records.length < minimumRows)
    return `Feed rejected: at least ${minimumRows} valid row(s) are required.`;
  return null;
}

export const jsonInventoryAdapter: InventoryFeedAdapter = {
  format: "json",
  parse: parseAndNormalizeInventoryJson,
};

export const xmlInventoryAdapter: InventoryFeedAdapter = {
  format: "xml",
  parse: parseAndNormalizeInventoryXml,
};

export function calculateInventoryDiff(
  incoming: NormalizedInventoryRecord[],
  existing: ExistingInventoryRecord[],
): InventoryDiff {
  const existingByKey = new Map(existing.map((record) => [record.sourceRecordKey, record]));
  const existingByVin = new Map(
    existing.filter((record) => record.vin).map((record) => [record.vin as string, record]),
  );
  const incomingKeys = new Set(incoming.map((record) => record.sourceRecordKey));
  const incomingVins = new Set(incoming.flatMap((record) => (record.vin ? [record.vin] : [])));
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  for (const record of incoming) {
    const current =
      existingByKey.get(record.sourceRecordKey) ??
      (record.vin ? existingByVin.get(record.vin) : undefined);
    if (!current) created += 1;
    else if (current.contentHash === record.contentHash) unchanged += 1;
    else updated += 1;
  }
  return {
    created,
    updated,
    unchanged,
    stale: existing.filter(
      (record) =>
        !incomingKeys.has(record.sourceRecordKey) &&
        !(record.vin && incomingVins.has(record.vin)) &&
        !["sold", "removed"].includes(record.inventoryStatus),
    ).length,
  };
}

export function recordsForDatabase(records: NormalizedInventoryRecord[]) {
  return records.map((record) => ({
    source_record_key: record.sourceRecordKey,
    stock_number: record.stockNumber,
    vin: record.vin,
    title: record.title,
    description: record.description,
    price_cents: record.priceCents,
    city: record.city,
    state: record.state,
    postal_code: record.postalCode,
    inventory_status: record.inventoryStatus,
    vehicle_make: record.vehicleMake,
    vehicle_model: record.vehicleModel,
    vehicle_year: record.vehicleYear,
    vehicle_trim: record.vehicleTrim,
    vehicle_mileage: record.vehicleMileage,
    vehicle_body_style: record.vehicleBodyStyle,
    vehicle_transmission: record.vehicleTransmission,
    vehicle_drivetrain: record.vehicleDrivetrain,
    vehicle_fuel_type: record.vehicleFuelType,
    vehicle_exterior_color: record.vehicleExteriorColor,
    vehicle_title_status: record.vehicleTitleStatus,
    source_updated_at: record.sourceUpdatedAt,
    content_hash: record.contentHash,
    raw_record: record.rawRecord,
    media: record.media.map((media) => ({
      media_url: media.mediaUrl,
      position: media.position,
      alt_text: media.altText,
      content_hash: media.contentHash,
    })),
  }));
}
