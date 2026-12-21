import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BEST_MATCH_JUDGMENT_FEATURES,
  BEST_MATCH_MODEL,
  BEST_MATCH_RATING_DOMAINS,
} from "../src/lib/best-match.ts";
import {
  readHumanBestMatchModel,
  rerankHumanBestMatch,
} from "../src/lib/best-match-human-model.ts";
import {
  evaluateJudgments,
  evaluateSyntheticJudgments,
  judgedQueries,
} from "../scripts/best-match/train.mjs";

function fixture() {
  const queryList = BEST_MATCH_RATING_DOMAINS.flatMap((domain) =>
    Array.from({ length: 9 }, (_, i) => {
      const id = `${domain}-${i}`;
      return {
        id,
        domain,
        family: id,
        split: i < 5 ? "train" : "holdout",
        cards: Array.from({ length: 5 }, (_, j) => ({
          id: `${id}/${j}`,
          listingId: `${id}/${j}`,
          identity: `${id}/${j}`,
          features: BEST_MATCH_JUDGMENT_FEATURES.map((_, k) =>
            k === 0 ? j / 4 : k === BEST_MATCH_JUDGMENT_FEATURES.length - 1 ? 1 - j / 9 : 0,
          ),
        })),
      };
    }),
  );
  const dataset = {
    schema: 1,
    id: "aa000000-0000-4000-8000-000000000001",
    baselineModel: BEST_MATCH_MODEL,
    queries: queryList,
    packets: ["first", "second"].map((id) => ({ id, queries: queryList.map((q) => q.id) })),
  };
  const reviews = dataset.packets.map(({ id }) => ({
    schema: 1,
    datasetId: dataset.id,
    packetId: id,
    reviewer: "fixture " + id,
    humanAttestation: true,
    ratings: Object.fromEntries(
      queryList.map((query) => [
        query.id,
        Object.fromEntries(query.cards.map((card, i) => [card.id, Math.min(i, 3)])),
      ]),
    ),
  }));
  return { dataset, reviews };
}

test("a missing reviewer cannot create a production model", () => {
  const { dataset, reviews } = fixture();
  for (const inputs of [[], [reviews[0]]]) {
    const result = evaluateJudgments(dataset, inputs);
    assert.equal(result.status, "insufficient-human-ratings");
    assert.equal(result.artifact, undefined);
  }
});

test("query families, overlapping listings and duplicate reviewer codes are rejected", () => {
  const { dataset, reviews } = fixture();
  assert.throws(
    () => judgedQueries(dataset, [reviews[0], { ...reviews[1], reviewer: reviews[0].reviewer }]),
    /same reviewer/,
  );
  assert.throws(
    () => judgedQueries(dataset, [{ ...reviews[0], humanAttestation: false }]),
    /human reviewer/,
  );
  const [first] = dataset.queries;
  const held = dataset.queries.find((query) => query.split === "holdout");
  held.cards[0].identity = first.cards[0].identity;
  assert.throws(() => judgedQueries(dataset, reviews), /both splits/);
});

test("an independent extra reviewer can resolve an unclear listing without changing the split", () => {
  const { dataset, reviews } = fixture();
  const [query] = dataset.queries;
  const [card] = query.cards;
  const additional = { ...structuredClone(reviews[0]), reviewer: "fixture third" };
  reviews[0].ratings[query.id][card.id] = null;
  assert.equal(
    judgedQueries(dataset, reviews).some(({ id }) => id === query.id),
    false,
  );
  assert.equal(
    judgedQueries(dataset, [...reviews, additional]).some(({ id }) => id === query.id),
    true,
  );
});

test("an illustrative ranked fixture must beat the frozen baseline before producing an artifact", () => {
  const { dataset, reviews } = fixture();
  const result = evaluateJudgments(dataset, reviews);
  assert.equal(result.status, "eligible-for-reviewed-release");
  assert.ok(result.report.challenger > result.report.baseline);
  assert.equal(result.report.heldoutQueries, 12);
  assert.ok(readHumanBestMatchModel(JSON.stringify(result.artifact)));
  const alreadyIdeal = structuredClone(reviews);
  for (const review of alreadyIdeal)
    for (const query of dataset.queries)
      for (const [i, card] of query.cards.entries())
        review.ratings[query.id][card.id] = Math.min(4 - i, 3);
  assert.equal(evaluateJudgments(dataset, alreadyIdeal).status, "current-version-retained");
  assert.equal(readHumanBestMatchModel("{}"), undefined);
  const bad = { ...result.artifact, report: { ...result.report, lowerBound: 0 } };
  assert.equal(readHumanBestMatchModel(JSON.stringify(bad)), undefined);
});

test("synthetic scores can benchmark an improved ranker but cannot authorize release", () => {
  const { dataset, reviews } = fixture();
  const synthetic = reviews.map((review) => ({
    ...review,
    source: "synthetic",
    humanAttestation: false,
  }));
  const result = evaluateSyntheticJudgments(dataset, synthetic);
  assert.equal(result.status, "synthetic-evaluation-only");
  assert.equal(result.meetsOfflineThresholds, true);
  assert.equal(result.qualifiesForRelease, false);
  assert.equal(result.artifact, undefined);
  assert.throws(
    () =>
      evaluateJudgments(
        dataset,
        synthetic.map((review) => ({ ...review, humanAttestation: true })),
      ),
    /human reviewer/,
  );
  assert.throws(() => evaluateSyntheticJudgments(dataset, reviews), /synthetic provenance/);
});

test("the human challenger cannot add, remove, or rerank listings outside its reviewed window", () => {
  const { dataset, reviews } = fixture();
  const { artifact } = evaluateJudgments(dataset, reviews);
  const cards = Array.from({ length: 12 }, (_, i) => ({
    id: String(i),
    categorySlug: "furniture",
    title: i === 9 ? "walnut desk" : "Writing table",
    city: "Boise",
    state: "ID",
    createdAt: "2026-12-23",
    priceCents: 1500,
    vehicle: null,
    home: null,
  }));
  const input = { q: "walnut desk", sort: "best_match" };
  assert.deepEqual(rerankHumanBestMatch(cards, input, undefined).listings, cards);
  const ranked = rerankHumanBestMatch(cards, input, artifact);
  assert.equal(ranked.modelVersion, artifact.modelVersion);
  assert.deepEqual(ranked.listings.slice(10), cards.slice(10));
  assert.deepEqual(new Set(ranked.listings), new Set(cards));
  const mixed = [{ ...cards[0], categorySlug: "cars-trucks" }, ...cards.slice(1)];
  assert.equal(rerankHumanBestMatch(mixed, input, artifact).modelVersion, BEST_MATCH_MODEL);
});
