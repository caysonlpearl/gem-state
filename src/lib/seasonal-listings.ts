import { isGeneralHomepageListing } from "./homepage-listing-rows.ts";
import type { ListingCardSummary } from "./listing-card-summary.ts";

export const seasonalThemes = {
  christmas: {
    title: "Christmas finds",
    search: "Christmas",
    pattern:
      /\b(?:christmas|xmas|santa claus|nativity|nutcrackers?|reindeer|tree ornaments?|stocking holders?|gingerbread houses?)\b/,
  },
  halloween: {
    title: "Halloween finds",
    search: "Halloween",
    pattern:
      /\b(?:halloween|jack o lanterns?|trick or treat|haunted house|costume masks?)\b|\bcostumes?$/,
  },
  easter: {
    title: "Easter finds",
    search: "Easter",
    pattern: /\b(?:easter|egg hunts?|egg decorating kits?|bunny baskets?)\b/,
  },
  winter: {
    title: "Winter finds",
    search: "winter",
    pattern:
      /\b(?:winter(?: coat| jacket| boots| gear| decor| wonderland)?|ski(?:s| boots| poles| jacket| goggles)?|snowboards?|snowshoes?|snow blowers?|snow shovels?|sleds?|toboggans?|ice skates?|ice fishing|parkas?|firewood|thermal underwear|space heaters?)\b/,
  },
  spring: {
    title: "Spring finds",
    search: "garden",
    pattern:
      /\b(?:gardens?|gardening|planters?|greenhouses?|seed trays?|raised beds?|potting|lawn mowers?|tillers?|rain boots?|rain suits?|spring decor|spring cleaning|patio furniture)\b/,
  },
  summer: {
    title: "Summer finds",
    search: "camping",
    pattern:
      /\b(?:summer|camping|camp stoves?|tents?|sleeping bags?|kayaks?|paddle ?boards?|canoes?|fishing rods?|fishing poles?|tackle boxes?|swimwear|swimsuits?|beach umbrellas?|ice chests?|insulated coolers?|bbq grills?|gas grills?|patio furniture|hiking boots?|bicycles?)\b/,
  },
  fall: {
    title: "Fall finds",
    search: "fall decor",
    pattern:
      /\b(?:autumn|fall decor|harvest decor|pumpkin decorations?|pumpkin spice|leaf blowers?|leaf rakes?|garden rakes?|flannel shirts?|fleece jackets?|hunting jackets?|football gear|firewood)\b/,
  },
} as const;

export type SeasonalTheme = keyof typeof seasonalThemes;

const marketplaceCalendar = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Boise",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

// Gregorian Easter, using Oudin's calculation as documented by the USNO.
// https://aa.usno.navy.mil/faq/easter
function easterSunday(year: number) {
  const century = Math.floor(year / 100);
  const lunarYear = year % 19;
  const correction = Math.floor((century - 17) / 25);
  const epact =
    (century -
      Math.floor(century / 4) -
      Math.floor((century - correction) / 3) +
      19 * lunarYear +
      15) %
    30;
  const adjustedEpact =
    epact -
    Math.floor(epact / 28) *
      (1 -
        Math.floor(epact / 28) * Math.floor(29 / (epact + 1)) * Math.floor((21 - lunarYear) / 11));
  const weekday =
    (year + Math.floor(year / 4) + adjustedEpact + 2 - century + Math.floor(century / 4)) % 7;
  const offset = adjustedEpact - weekday;
  const month = 3 + Math.floor((offset + 40) / 44);
  return Date.UTC(year, month - 1, offset + 28 - 31 * Math.floor(month / 4));
}

export function activeSeasonalThemes(now = Date.now()): SeasonalTheme[] {
  const [month, day, year] = marketplaceCalendar.format(now).split("/").map(Number);
  if (month === 11 && day >= 15) return ["christmas", "fall"];
  if (month === 12) return day <= 25 ? ["christmas", "winter"] : ["winter"];
  if (month <= 2) return ["winter"];
  if (month <= 5) {
    const daysUntilEaster = (easterSunday(year) - Date.UTC(year, month - 1, day)) / 86_400_000;
    return daysUntilEaster >= 0 && daysUntilEaster <= 21 ? ["easter", "spring"] : ["spring"];
  }
  if (month <= 8) return ["summer"];
  return month === 10 ? ["halloween", "fall"] : ["fall"];
}

export function matchesSeasonalTheme(listing: ListingCardSummary, theme: SeasonalTheme) {
  return (
    listing.categorySlug !== "firearms" &&
    !listing.externalJob &&
    !listing.directory &&
    isGeneralHomepageListing(listing) &&
    seasonalThemes[theme].pattern.test(
      listing.title
        .toLowerCase()
        .replace(/['’]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim(),
    )
  );
}

export function seasonalListingRow(
  candidates: readonly ListingCardSummary[],
  themes = activeSeasonalThemes(),
) {
  for (const theme of themes) {
    const listings = candidates.filter((listing) => matchesSeasonalTheme(listing, theme));
    if (listings.length) {
      const { title, search } = seasonalThemes[theme];
      return { theme, title, search, listings };
    }
  }
  return undefined;
}
