import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  BEST_MATCH_JUDGMENT_FEATURES,
  BEST_MATCH_JUDGMENT_WINDOW,
  BEST_MATCH_MODEL,
  BEST_MATCH_RATING_DOMAINS,
} from "../../src/lib/best-match.ts";
import {
  HUMAN_BEST_MATCH_MIN_HOLDOUT,
  HUMAN_BEST_MATCH_MIN_TRAIN,
  HUMAN_BEST_MATCH_SCHEMA,
  humanBestMatchScore,
  passesHumanBestMatchGate,
} from "../../src/lib/best-match-human-model.ts";

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const featureCount = BEST_MATCH_JUDGMENT_FEATURES.length;
const finiteUnit = (n) => Number.isFinite(n) && n >= 0 && n <= 1;

function collectJudgedQueries(dataset, submissions, synthetic) {
  if (dataset.schema !== 1 || dataset.baselineModel !== BEST_MATCH_MODEL)
    throw new Error("Use the original Best Match review dataset.");
  const queries = new Map(dataset.queries.map((query) => [query.id, query]));
  const packets = new Map(dataset.packets.map((packet) => [packet.id, packet]));
  if (queries.size !== dataset.queries.length || packets.size !== dataset.packets.length)
    throw new Error("Duplicate query or packet in the frozen dataset.");
  const families = new Map();
  const listings = new Map();
  for (const query of queries.values()) {
    if (
      !BEST_MATCH_RATING_DOMAINS.includes(query.domain) ||
      !["train", "holdout"].includes(query.split) ||
      !query.family ||
      query.cards.length < 5 ||
      query.cards.length > BEST_MATCH_JUDGMENT_WINDOW ||
      new Set(query.cards.map((card) => card.id)).size !== query.cards.length ||
      query.cards.some(
        (card) =>
          !card.listingId ||
          !card.identity ||
          card.features.length !== featureCount ||
          !card.features.every(finiteUnit),
      )
    )
      throw new Error(`Invalid frozen query ${query.id}.`);
    const identifiers = query.cards.flatMap(({ listingId, identity }) => [
      `id:${listingId}`,
      `identity:${identity}`,
    ]);
    for (const [index, values] of [
      [families, [query.family]],
      [listings, identifiers],
    ]) {
      for (const identity of values) {
        if (index.has(identity) && index.get(identity) !== query.split)
          throw new Error("A listing or search family occurs in both splits.");
        index.set(identity, query.split);
      }
    }
  }

  const submissionsByReviewer = new Set();
  const reviewsByQuery = new Map();
  for (const submission of submissions) {
    const reviewer = String(submission.reviewer ?? "")
      .trim()
      .toLowerCase();
    const packet = packets.get(submission.packetId);
    if (
      submission.schema !== 1 ||
      submission.datasetId !== dataset.id ||
      !packet ||
      (synthetic
        ? submission.source !== "synthetic" || submission.humanAttestation !== false
        : submission.source === "synthetic" || submission.humanAttestation !== true) ||
      !/^[a-z0-9][a-z0-9 _-]{1,39}$/.test(reviewer)
    )
      throw new Error(
        synthetic
          ? "Synthetic submissions need their original packet and explicit synthetic provenance."
          : "Each submission needs its original packet and a human reviewer code.",
      );
    const submissionId = JSON.stringify([packet.id, reviewer]);
    if (submissionsByReviewer.has(submissionId))
      throw new Error(`Duplicate submission for ${packet.id} and this reviewer.`);
    submissionsByReviewer.add(submissionId);
    if (!submission.ratings || !sameKeys(Object.keys(submission.ratings), packet.queries))
      throw new Error(`Missing or unexpected queries for packet ${packet.id}.`);
    for (const queryId of packet.queries) {
      const query = queries.get(queryId);
      const grades = submission.ratings[queryId];
      if (
        !query ||
        !grades ||
        !sameKeys(
          Object.keys(grades),
          query.cards.map(({ id }) => id),
        ) ||
        Object.values(grades).some(
          (grade) => grade !== null && (!Number.isInteger(grade) || grade < 0 || grade > 3),
        )
      )
        throw new Error(`Missing or invalid grades in query ${queryId}.`);
      const ratings = reviewsByQuery.get(queryId) ?? new Map();
      if (ratings.has(reviewer)) throw new Error("The same reviewer rated a query twice.");
      ratings.set(reviewer, grades);
      reviewsByQuery.set(queryId, ratings);
    }
  }

  return [...queries.values()].flatMap((query) => {
    const reviews = reviewsByQuery.get(query.id);
    if (!reviews || reviews.size < 2) return [];
    const cards = query.cards.map((card) => {
      const ratings = [...reviews.values()]
        .map((grades) => grades[card.id])
        .filter((grade) => grade !== null);
      return { ...card, grade: ratings.length >= 2 ? mean(ratings) : null };
    });
    // Compare both rankings on exactly the same fully judged window.
    return cards.some(({ grade }) => grade === null) ? [] : [{ ...query, cards }];
  });
}
export function judgedQueries(dataset, submissions) {
  return collectJudgedQueries(dataset, submissions, false);
}
function sameKeys(a, b) {
  return a.length === b.length && a.every((key) => b.includes(key));
}

function trainingPairs(query) {
  const out = [];
  for (const a of query.cards) {
    for (const b of query.cards) {
      if (a.grade - b.grade >= 0.5)
        out.push({
          features: a.features.map((value, i) => value - b.features[i]),
          weight: (a.grade - b.grade) / 3,
        });
    }
  }
  return out;
}

function fit(queries) {
  const groups = queries.map(trainingPairs);
  const prior = Array(featureCount).fill(0);
  prior[featureCount - 1] = 2;
  const weights = [...prior];
  // Query-balanced pairwise logistic loss with shrinkage toward the V1 order.
  for (let step = 0; step < 500; step++) {
    const gradient = weights.map((w, i) => 0.035 * (w - prior[i]));
    for (const pairs of groups)
      for (const pair of pairs) {
        const margin = humanBestMatchScore(pair.features, weights);
        const scale = pair.weight / (1 + Math.exp(margin)) / (groups.length * pairs.length);
        for (let i = 0; i < featureCount; i++) gradient[i] -= scale * pair.features[i];
      }
    for (let i = 0; i < featureCount; i++)
      weights[i] = Math.min(8, Math.max(-8, weights[i] - 0.35 * gradient[i]));
  }
  return weights;
}

export function ndcgAtFive(grades) {
  const dcg = (values) =>
    values.slice(0, 5).reduce((sum, grade, i) => sum + (2 ** grade - 1) / Math.log2(i + 2), 0);
  const ideal = dcg([...grades].sort((a, b) => b - a));
  return ideal > 0 ? dcg(grades) / ideal : 0;
}

function bootstrapLowerBound(strata) {
  let state = 4271927;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const samples = Array.from({ length: 2000 }, () =>
    mean(strata.map((rows) => mean(rows.map(() => rows[Math.floor(random() * rows.length)])))),
  );
  samples.sort((a, b) => a - b);
  return samples[100];
}

function evaluateRankings(dataset, judged, synthetic) {
  const train = judged.filter((query) => query.split === "train" && trainingPairs(query).length);
  const holdout = judged.filter(
    (query) => query.split === "holdout" && trainingPairs(query).length,
  );
  const counts = Object.fromEntries(
    BEST_MATCH_RATING_DOMAINS.map((domain) => [
      domain,
      {
        prepared: dataset.queries.filter((query) => query.domain === domain).length,
        fullyRated: judged.filter((query) => query.domain === domain).length,
        train: train.filter((query) => query.domain === domain).length,
        holdout: holdout.filter((query) => query.domain === domain).length,
      },
    ]),
  );
  const sufficient = Object.values(counts).every(
    ({ train, holdout }) =>
      train >= HUMAN_BEST_MATCH_MIN_TRAIN && holdout >= HUMAN_BEST_MATCH_MIN_HOLDOUT,
  );
  // Simulated reviews can still diagnose behavior on a small sample.
  // They never qualify a production artifact.
  if (
    synthetic ? Object.values(counts).some(({ train, holdout }) => !train || !holdout) : !sufficient
  )
    return {
      status: synthetic ? "insufficient-synthetic-ratings" : "insufficient-human-ratings",
      counts,
    };

  const weights = fit(train);
  const rows = holdout.map(({ id, domain, cards }) => {
    const scored = cards.map((card, i) => ({
      i,
      grade: card.grade,
      score: humanBestMatchScore(card.features, weights),
    }));
    scored.sort((a, b) => b.score - a.score || a.i - b.i);
    return {
      id,
      domain,
      baseline: ndcgAtFive(cards.map(({ grade }) => grade)),
      challenger: ndcgAtFive(scored.map(({ grade }) => grade)),
      topFiveReordered: scored.slice(0, 5).some(({ i }, position) => i !== position),
    };
  });
  const domains = Object.fromEntries(
    BEST_MATCH_RATING_DOMAINS.map((domain) => {
      const group = rows.filter((row) => row.domain === domain);
      return [
        domain,
        {
          trainingQueries: counts[domain].train,
          heldoutQueries: group.length,
          baseline: mean(group.map((row) => row.baseline)),
          challenger: mean(group.map((row) => row.challenger)),
        },
      ];
    }),
  );
  const report = {
    trainingQueries: train.length,
    heldoutQueries: holdout.length,
    topFiveReorderedQueries: rows.filter((row) => row.topFiveReordered).length,
    baseline: mean(Object.values(domains).map((row) => row.baseline)),
    challenger: mean(Object.values(domains).map((row) => row.challenger)),
    lowerBound: bootstrapLowerBound(
      BEST_MATCH_RATING_DOMAINS.map((domain) =>
        rows.filter((row) => row.domain === domain).map((row) => row.challenger - row.baseline),
      ),
    ),
    domains,
  };
  const meetsOfflineThresholds = sufficient && passesHumanBestMatchGate(report);
  if (synthetic)
    return {
      status: "synthetic-evaluation-only",
      qualifiesForRelease: false,
      meetsOfflineThresholds,
      counts,
      report,
      rows,
    };
  const eligible = meetsOfflineThresholds;
  return {
    status: eligible ? "eligible-for-reviewed-release" : "current-version-retained",
    counts,
    report,
    rows,
    ...(eligible
      ? {
          artifact: {
            schema: HUMAN_BEST_MATCH_SCHEMA,
            baselineModel: BEST_MATCH_MODEL,
            modelVersion: `best-match-human-${dataset.id.slice(0, 16)}`,
            features: BEST_MATCH_JUDGMENT_FEATURES,
            window: BEST_MATCH_JUDGMENT_WINDOW,
            weights,
            report,
          },
        }
      : {}),
  };
}

export function evaluateJudgments(dataset, submissions) {
  return evaluateRankings(dataset, judgedQueries(dataset, submissions), false);
}

export function evaluateSyntheticJudgments(dataset, submissions) {
  return evaluateRankings(dataset, collectJudgedQueries(dataset, submissions, true), true);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const synthetic = args[0] === "--synthetic";
  const [datasetPath, reportPath, ...reviewPaths] = synthetic ? args.slice(1) : args;
  if (!datasetPath || !reportPath)
    throw new Error(
      "Usage: node --experimental-strip-types scripts/best-match/train.mjs [--synthetic] DATASET REPORT [REVIEW ...]",
    );
  const load = async (path) => JSON.parse(await readFile(path, "utf8"));
  const evaluate = synthetic ? evaluateSyntheticJudgments : evaluateJudgments;
  const result = evaluate(await load(datasetPath), await Promise.all(reviewPaths.map(load)));
  const { artifact, ...report } = result;
  await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  if (artifact)
    await writeFile(`${reportPath}.model.json`, JSON.stringify(artifact) + "\n", { flag: "wx" });
  console.log(JSON.stringify({ status: result.status, counts: result.counts }));
}
