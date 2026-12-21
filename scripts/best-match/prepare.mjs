import { createHash, randomUUID, randomInt } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  BEST_MATCH_JUDGMENT_WINDOW,
  BEST_MATCH_MODEL,
  BEST_MATCH_RATING_DOMAINS,
  bestMatchJudgmentFeatures,
  bestMatchRatingDomain,
} from "../../src/lib/best-match.ts";
import { mobileSearchInput } from "../../src/lib/mobile-search.ts";

const DOMAIN_NAMES = { vehicles: "Vehicles", homes: "Homes", items: "General items" };
const DISPLAY_FILTERS = {
  state: "State",
  city: "City",
  radiusMiles: "Radius (miles)",
  priceMin: "Minimum price",
  priceMax: "Maximum price",
  homeTab: "Housing mode",
  bedrooms: "Bedrooms",
  bathrooms: "Bathrooms",
  category: "Category",
  yearMin: "Earliest model year",
  mileageMax: "Maximum mileage",
  homeSquareFeet: "Square feet",
  propertyType: "Property type",
};
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function shuffled(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function reviewFacts(card) {
  const { vehicle, home, condition } = card.display ?? {};
  const address = [card.city, card.state].filter(Boolean).join(", ");
  const details = vehicle
    ? [
        vehicle.year,
        vehicle.make,
        vehicle.model,
        vehicle.trim,
        vehicle.mileage == null ? null : `${Number(vehicle.mileage).toLocaleString("en-US")} miles`,
        vehicle.drivetrain,
        vehicle.fuelType,
      ]
    : home
      ? [
          home.mode === "rent" ? "For rent" : "For sale",
          home.propertyType,
          home.bedrooms == null ? null : `${home.bedrooms} bedrooms`,
          home.bathrooms == null ? null : `${home.bathrooms} bathrooms`,
          home.squareFeet == null ? null : `${home.squareFeet} sq ft`,
        ]
      : [card.categoryName, condition?.replaceAll("_", " ")];
  return [
    card.priceCents > 0 ? dollars.format(card.priceCents / 100) : "Price unavailable",
    address,
    ...details,
  ]
    .filter(Boolean)
    .join(" · ");
}
function identity(card) {
  const vin = card.display?.vehicle?.vin?.trim().toUpperCase();
  const address = card.display?.externalHome?.address ?? card.title;
  const key =
    vin && /^[A-HJ-NPR-Z0-9]{17}$/.test(vin)
      ? `vin:${vin}`
      : card.display?.home && /^\d+\s/.test(address)
        ? [
            address.toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ").trim(),
            card.city,
            card.state,
            card.display.home.mode,
          ].join("|")
        : card.id;
  return createHash("sha256").update(key).digest("hex");
}

export function assemblePackets(captures, plan) {
  const id = randomUUID();
  const available = new Map(captures.map((entry) => [entry.name, entry]));
  const seen = new Map();
  const queries = plan.map(({ name, split, family }) => {
    const entry = available.get(name);
    if (!entry || entry.incomplete || entry.model !== BEST_MATCH_MODEL || !entry.deployment)
      throw new Error(`Capture a complete V1 search for ${name}.`);
    if (!["train", "holdout"].includes(split))
      throw new Error("Freeze a split before requesting ratings.");
    const input = mobileSearchInput(new URLSearchParams({ ...entry.params, sort: "best_match" }));
    const asOf = Date.parse(entry.capturedAt);
    if (!input || !Number.isFinite(asOf) || !BEST_MATCH_RATING_DOMAINS.includes(entry.domain))
      throw new Error(`Invalid snapshot for ${name}.`);
    const listings = entry.items.slice(0, BEST_MATCH_JUDGMENT_WINDOW);
    if (
      listings.length < 5 ||
      listings.some((card) => bestMatchRatingDomain(card.categorySlug) !== entry.domain)
    )
      throw new Error(`${name} needs five or more results in one category group.`);

    const cards = listings.map((card, position) => {
      const digest = identity(card);
      if ([card.id, digest, family].some((key) => seen.has(key) && seen.get(key) !== split))
        throw new Error(`Cross-split listing or search family in ${name}.`);
      for (const key of [card.id, digest, family]) seen.set(key, split);
      return {
        id: randomUUID(),
        listingId: card.id,
        identity: digest,
        title: card.title,
        facts: reviewFacts(card),
        features: bestMatchJudgmentFeatures({ ...card, ...card.display }, input, position, asOf),
      };
    });
    const filterText = Object.entries(entry.params)
      .filter(([key]) => key !== "q")
      .map(
        ([key, value]) =>
          `${DISPLAY_FILTERS[key] ?? key} ${key.startsWith("price") ? dollars.format(value) : value}`,
      );
    return {
      id: randomUUID(),
      name,
      domain: entry.domain,
      split,
      family,
      deployment: entry.deployment,
      capturedAt: entry.capturedAt,
      params: entry.params,
      cards,
      title: entry.params.q
        ? `Search for “${entry.params.q}”`
        : `Browse ${DOMAIN_NAMES[entry.domain].toLowerCase()}`,
      filters: filterText.join(" · "),
    };
  });
  const groups = [[], []];
  for (const domain of BEST_MATCH_RATING_DOMAINS) {
    const group = shuffled(queries.filter((query) => query.domain === domain));
    group.forEach((query, i) => groups[i % 2].push(query));
  }
  const reviewPackets = groups.flatMap((group, j) =>
    [1, 2].map((copy) => ({
      id: randomUUID(),
      datasetId: id,
      name: `${j === 0 ? "A" : "B"}${copy}`,
      queries: shuffled(group).map(({ id, title, filters, cards }) => ({
        id,
        title,
        filters,
        cards: shuffled(cards).map(({ id, title, facts }) => ({ id, title, facts })),
      })),
    })),
  );
  return {
    dataset: {
      id,
      schema: 1,
      baselineModel: BEST_MATCH_MODEL,
      queries: queries.map(({ cards, title, filters, ...query }) => ({
        ...query,
        cards: cards.map(({ id, listingId, identity, features }) => ({
          id,
          listingId,
          identity,
          features,
        })),
      })),
      packets: reviewPackets.map(({ id, name, queries }) => ({
        id,
        name,
        queries: queries.map(({ id }) => id),
      })),
    },
    reviewPackets,
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [capturesPath, planPath, directory] = process.argv.slice(2);
  if (!capturesPath || !planPath || !directory)
    throw new Error(
      "Usage: node --experimental-strip-types scripts/best-match/prepare.mjs CAPTURES PLAN OUTPUT_DIR",
    );
  const load = async (path) => JSON.parse(await readFile(path, "utf8"));
  const { dataset, reviewPackets } = assemblePackets(
    await load(capturesPath),
    await load(planPath),
  );
  const template = await readFile(new URL("./reviewer.html", import.meta.url), "utf8");
  const owner = resolve(directory, "Owner only");
  const packets = resolve(directory, "Reviewer packets");
  await mkdir(owner, { recursive: true, mode: 0o700 });
  await mkdir(packets, { recursive: true });
  await writeFile(
    resolve(owner, "evaluation-dataset.json"),
    JSON.stringify(dataset, null, 2) + "\n",
    { flag: "wx", mode: 0o600 },
  );
  for (const packet of reviewPackets)
    await writeFile(
      resolve(packets, `Bluebird review ${packet.name}.html`),
      template.replace("__PACKET_DATA__", () => JSON.stringify(packet).replaceAll("<", "\\u003c")),
      { flag: "wx" },
    );
  const counts = Object.fromEntries(
    reviewPackets.map((packet) => [
      packet.name,
      {
        queries: packet.queries.length,
        listings: packet.queries.reduce((sum, query) => sum + query.cards.length, 0),
      },
    ]),
  );
  console.log(JSON.stringify({ dataset: dataset.id, counts }));
}
