import { bestMatchIntent } from "./best-match.ts";
import { readHumanBestMatchModel } from "./best-match-human-model.ts";
import { serverEnv } from "./runtime-env.server.ts";

export function bestMatchEnabled() {
  return serverEnv("BLUEBIRD_BEST_MATCH_ENABLED").toLowerCase() !== "false";
}

/** Promotion requires its own switch and a held-out, release-gated artifact. */
export function bestMatchHumanModel() {
  if (serverEnv("BLUEBIRD_BEST_MATCH_HUMAN_ENABLED") !== "true") return undefined;
  return readHumanBestMatchModel(serverEnv("BLUEBIRD_BEST_MATCH_HUMAN_MODEL"));
}

/** One bounded read of the union of keyword and concept matches. Category,
 * ownership, price, geography and other constraints remain on the outer query. */
export function bestMatchTextFilter(query: string, searchDescriptions: boolean) {
  const intent = bestMatchIntent(query);
  if (!intent.terms.length || intent.terms.length > 12) return undefined;
  const fields = searchDescriptions ? ["name", "description"] : ["name"];
  const groups = intent.alternatives.map((alternatives) => {
    const clauses = alternatives.flatMap((term) => {
      // All terms have passed the letter/number tokenizer. SQL wildcards here
      // also bridge punctuation between words, which the ranker checks exactly.
      const pattern = term.replace(/ /g, "%");
      return fields.map((field) => `${field}.ilike.%${pattern}%`);
    });
    return clauses.length === 1 ? clauses[0]! : `or(${clauses.join(",")})`;
  });
  return groups.length === 1 ? groups[0]! : `and(${groups.join(",")})`;
}

/** Query terms with comparable structured facts can enter independently of text. */
export function bestMatchStructuredFilter(input: {
  category?: string;
  group?: string;
  q?: string;
}) {
  const { terms, alternatives } = bestMatchIntent(input.q);
  if (!terms.length || terms.length > 8) return undefined;
  if (input.category === "other-real-estate") {
    const rooms = alternatives.flatMap((group) => {
      const parts = /^(\d{1,2}) (bedroom|bathroom)$/.exec(
        group.find((term) => / (bedroom|bathroom)$/.test(term)) ?? "",
      );
      return parts ? [`home_${parts[2]}s.eq.${parts[1]}`] : [];
    });
    return rooms.length > 1 ? `and(${rooms.join(",")})` : rooms[0];
  }
  if (input.category !== "cars-trucks" && input.group !== "motors") return undefined;
  const fields = ["vehicle_make", "vehicle_model", "vehicle_trim", "vehicle_drivetrain"];
  const groups = terms.map((term, index) => {
    if (/^\d{4}$/.test(term)) return `vehicle_year.eq.${term}`;
    if (/^[a-hj-npr-z0-9]{17}$/.test(term)) return `vin.ilike.${term}`;
    return `or(${alternatives[index]!.flatMap((name) =>
      fields.map((field) => `${field}.ilike.%${name.replace(/ /g, "%")}%`),
    ).join(",")})`;
  });
  return groups.length > 1 ? `and(${groups.join(",")})` : groups[0];
}
