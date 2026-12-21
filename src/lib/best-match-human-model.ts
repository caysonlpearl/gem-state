import {
  BEST_MATCH_JUDGMENT_FEATURES,
  BEST_MATCH_JUDGMENT_WINDOW,
  BEST_MATCH_MODEL,
  BEST_MATCH_RATING_DOMAINS,
  bestMatchJudgmentFeatures,
  bestMatchRatingDomain,
  type BestMatchJudgmentCard,
  type BestMatchRatingDomain,
} from "./best-match.ts";
import type { ClassifiedBrowseInput } from "./classified-browse-contract.ts";

export const HUMAN_BEST_MATCH_SCHEMA = 1;
export const HUMAN_BEST_MATCH_MIN_TRAIN = 5;
export const HUMAN_BEST_MATCH_MIN_HOLDOUT = 4;
export const HUMAN_BEST_MATCH_MIN_GAIN = 0.02;

export type HumanBestMatchReport = {
  trainingQueries: number;
  heldoutQueries: number;
  baseline: number;
  challenger: number;
  lowerBound: number;
  domains: Record<
    BestMatchRatingDomain,
    {
      trainingQueries: number;
      heldoutQueries: number;
      baseline: number;
      challenger: number;
    }
  >;
};
export type HumanBestMatchModel = {
  schema: typeof HUMAN_BEST_MATCH_SCHEMA;
  baselineModel: typeof BEST_MATCH_MODEL;
  modelVersion: string;
  features: readonly string[];
  window: number;
  weights: number[];
  report: HumanBestMatchReport;
};

const unit = (number: unknown): number is number =>
  typeof number === "number" && Number.isFinite(number) && number >= 0 && number <= 1;

export function passesHumanBestMatchGate(report: HumanBestMatchReport) {
  return (
    Number.isFinite(report.lowerBound) &&
    report.lowerBound > 0 &&
    unit(report.baseline) &&
    unit(report.challenger) &&
    report.challenger - report.baseline >= HUMAN_BEST_MATCH_MIN_GAIN &&
    BEST_MATCH_RATING_DOMAINS.every((domain) => {
      const row = report.domains?.[domain];
      return (
        row &&
        Number.isInteger(row.trainingQueries) &&
        row.trainingQueries >= HUMAN_BEST_MATCH_MIN_TRAIN &&
        Number.isInteger(row.heldoutQueries) &&
        row.heldoutQueries >= HUMAN_BEST_MATCH_MIN_HOLDOUT &&
        unit(row.baseline) &&
        unit(row.challenger) &&
        row.challenger >= row.baseline - 0.01
      );
    })
  );
}

export function readHumanBestMatchModel(value: string): HumanBestMatchModel | undefined {
  try {
    const model = JSON.parse(value) as HumanBestMatchModel;
    if (
      model.schema === HUMAN_BEST_MATCH_SCHEMA &&
      model.baselineModel === BEST_MATCH_MODEL &&
      /^best-match-human-[a-z0-9-]{6,48}$/.test(model.modelVersion) &&
      model.window === BEST_MATCH_JUDGMENT_WINDOW &&
      Array.isArray(model.features) &&
      JSON.stringify(model.features) === JSON.stringify(BEST_MATCH_JUDGMENT_FEATURES) &&
      Array.isArray(model.weights) &&
      model.weights.length === BEST_MATCH_JUDGMENT_FEATURES.length &&
      model.weights.every(
        (value) => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 8,
      ) &&
      passesHumanBestMatchGate(model.report)
    )
      return model;
  } catch {
    // An invalid or unreviewed artifact cannot replace the current ranker.
  }
  return undefined;
}

export function humanBestMatchScore(features: readonly number[], weights: readonly number[]) {
  return features.reduce((sum, value, i) => sum + value * weights[i]!, 0);
}

/** Hold the retrieval set and page boundaries fixed. Mixed domains and short
 * lists have no equivalent evaluation window and retain the current order. */
export function rerankHumanBestMatch<T extends BestMatchJudgmentCard>(
  baseline: T[],
  input: ClassifiedBrowseInput,
  model: HumanBestMatchModel | undefined,
  now = Date.now(),
): { listings: T[]; modelVersion: string } {
  const domain = baseline[0] && bestMatchRatingDomain(baseline[0].categorySlug);
  const window = baseline.slice(0, BEST_MATCH_JUDGMENT_WINDOW);
  if (
    !model ||
    !domain ||
    window.length < 5 ||
    window.some((card) => bestMatchRatingDomain(card.categorySlug) !== domain)
  )
    return { listings: baseline, modelVersion: BEST_MATCH_MODEL };
  const scored = window.map((card, i) => ({
    card,
    position: i,
    score: humanBestMatchScore(bestMatchJudgmentFeatures(card, input, i, now), model.weights),
  }));
  scored.sort((a, b) => b.score - a.score || a.position - b.position);
  return {
    listings: [...scored.map(({ card }) => card), ...baseline.slice(window.length)],
    modelVersion: model.modelVersion,
  };
}
