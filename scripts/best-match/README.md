# Best Match human relevance review

Freeze complete Best Match V1 responses from a single production deployment. The first ten listings in each query form the shared comparison window. The plan assigns each query and intent family to training or holdout before any ratings arrive. Keep the plan and the captured listing order in the owner copy.

## Prepare reviewer packets

Use a plan JSON array with a unique `name`, `domain` (`vehicles`, `homes`, or `items`), `family`, `split` (`train` or `holdout`), and `params` using the public search API's filter names. Require at least five useful candidates in the reviewed result window. Capture writes only complete responses from the specified deployment. Preparation rejects a listing identity or query family crossing splits.

```sh
node --experimental-strip-types scripts/best-match/capture.mjs PLAN.json CAPTURES.json DEPLOYMENT_ID
node --experimental-strip-types scripts/best-match/prepare.mjs CAPTURES.json PLAN.json OUTPUT
```

Share the reviewer HTML files only. A1 and A2 show the same searches with independent presentation orders. B1 and B2 show the other searches. Two people can each review one A packet and one B packet. Use different reviewer codes for the two reviews of each search. The HTML stores progress in the reviewer's browser and exports a JSON file locally.

## Compare with the current version

```sh
node --experimental-strip-types scripts/best-match/train.mjs DATASET.json REPORT.json REVIEW*.json
```

The trainer accepts grades only for the assigned packet and requires two human ratings per judged listing. Listings with insufficient information leave that search out of the comparison if two usable grades are unavailable. An additional independent reviewer can complete the same packet when more ratings are needed. Each category needs at least five informative training searches and four informative held-out searches. Train once against the frozen plan. A new experiment after inspecting holdout results needs fresh holdout judgments.

The report compares exact V1 order and challenger order on the same held-out candidates using nDCG for the first five results. The challenger needs a two-point mean improvement on the 0–100 scale, a positive lower bound from a paired bootstrap across searches, and no category decline greater than one point. An eligible artifact still requires reviewing the report before deployment. Its scope is the first ten results of a single-domain result set, with the existing retrieval, filters and remaining result order preserved.

Only set `BLUEBIRD_BEST_MATCH_HUMAN_ENABLED=true` together with the eligible artifact JSON in `BLUEBIRD_BEST_MATCH_HUMAN_MODEL` after review. Omit the switch for V1. The API reports the applied model. Keep reviewer submissions and owner snapshots outside the Git repository.


For an offline simulation, pass `--synthetic` before the dataset path and label all exports `source: "synthetic"` with `humanAttestation: false`. The simulator writes a comparison report only. Simulated reviews are rejected by the human path even if their attestation flag is changed.
