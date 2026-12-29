# Regional home feeds and the 300-call plan

Each market has one API owner. Other subscriptions cannot fill that region when its quota runs out.

- Zillow: Treasure Valley.
- Real-Time Real Estate Data (Zillow endpoints): Eastern Idaho and Southeast Idaho, plus a separate rental search for Magic Valley.
- Real-Time Redfin Data: North Idaho.

Search bounds do not overlap. Redfin uses the coordinate endpoint for the North Idaho rectangle; the polygon endpoint returned no homes for the same bounds during live verification. The imported city's county-based Bluebird region (or a nearby Idaho place for unknown localities) must match the owner. Property IDs are namespaced for Redfin. Canonical street/city/unit identities prevent duplicate cards and avoid repeat detail work where aliases coexist in the current cache; different units remain distinct.

## Monthly capacity

All three published Free plans include 100 requests/month with a hard limit. The database uses a conservative rolling 31-day cap of 100 per provider/account, with no artificial daily cap.

Searches run weekly. Over 31 days, budget five rounds:

- Treasure Valley: two for-sale pages plus one rental page per round: 15 searches, leaving 85 detail calls.
- Eastern Idaho and Magic Valley: three Eastern Idaho search pages plus two Magic Valley rental pages per round. The shared subscription budgets 25 searches, leaving 75 detail calls.
- North Idaho: one sale page and one rental page per round: 10 searches, leaving 90 detail calls.

With the primary subscriptions alone, the raw allowance is 50 scheduled search calls and 250 possible detail attempts. The rolling detail budget below spreads those attempts over the month and leaves capacity for search retries. Renewals and new detail lookups share this budget. Publishable inventory depends on which attempted lookups yield complete listings and which homes remain available.

The two Zillow search APIs return up to 41 summaries per page. Those summaries are not full galleries/descriptions. Redfin allows up to 350 summaries per search. Its cache key records this requested limit so the original 40-result diagnostic cannot prevent a full-size discovery search. Each complete property record normally needs an individual detail call. The extra sale pages keep the Zillow discovery pool larger than a single 41-sale/41-rental page window.

The importer protects remaining weekly-search credits before using requests on full details. The database also limits details across each provider's active accounts in any rolling 48 hours. It budgets five rounds of weekly searches and five extra search attempts, then divides the remaining 31-day allowance across 16 possible 48-hour blocks, rounded down. Each region can use up to five detail attempts per rolling 48 hours with one active subscription or eleven with two. Existing detail requests count toward the pace as soon as the migration is applied. Searches continue on their weekly schedule and use the existing per-account hard cap.

### Authorized backup account

The homes scheduler can use a separately activated backup account on the same provider when the primary account reaches its monthly allowance. Set server-only `OPENWEBNINJA_BACKUP_API_KEY` and explicitly list the activated subscriptions in `OPENWEBNINJA_BACKUP_HOME_PROVIDERS` (`zillow,realestate,redfin`). An absent allowlist disables the backup. The same credential cannot be counted as two accounts.

Apply `20261112030000_home_backup_account_budget.sql`, `20261112040000_fill_homes_preserve_weekly_updates.sql`, and `20261205211500_pace_home_detail_requests.sql`. Existing ledger entries remain `primary`. Every new request records its actual account, and each account/provider combination retains the 100-per-rolling-31-days limit. The primary is preferred. Weekly search reserves and detail pacing apply once across the active accounts because they update the same inventory. Both accounts share saved searches, full details, address deduplication, expiry rules, regional ownership, and the property retry lock. Public reads spend no requests. Removing the backup allowlist stops future backup calls and retains imported homes.

## Freshness and publication

Prices and availability refresh weekly; regional source caches expire after eight days. Once a regional source has been seeded, legacy searches cannot resurrect its inventory after expiry. Full photos/descriptions/specifications refresh every 31 days, and expired full records are hidden until renewed. Magic Valley has a rental-only search. Its detail queue prioritizes a house, townhome, or duplex while that collection is empty. Available detail calls refill an empty regional Buy or Rent tab first, then prioritize overdue detail renewals. Public pages and SSR only read saved data, never spend provider calls.

A public home requires at least two unique photos, a description, and two numeric property facts. Cards use a saved gallery photo rather than requiring the search result to supply a thumbnail. Redfin's documented detail endpoint returns the first 30 photo URLs; Bluebird uses the supplied URLs and does not invent image paths or source facts.

Redfin rental results additionally require an explicit per-property rental status. During live verification, its `for_rent` coordinate search returned known for-sale homes at the identical sale prices with generic `ACTIVE` status. Those results are quarantined and must never become monthly rental prices merely because the request asked for rentals. North Idaho rental inventory can remain empty until the provider supplies verifiable rental results.

## Activation and rollout

1. Apply `20261112010000_use_full_home_free_allowance.sql` and `20261112020000_regional_redfin_home_budget.sql` to GemList. The second migration adds the Redfin budget and ID constraints while preserving existing permissions and other provider formats.
2. Activate the separate Redfin **Free** subscription on the existing OpenWeb Ninja account and confirm its independent 100-request counter. No paid plan is needed.
3. Set server-only `OPENWEBNINJA_REDFIN_ENABLED=true` only after that subscription is active. It defaults to false; no Redfin provider call is permitted before activation. The existing server API key is used.
4. Deploy the code. Run the authenticated homes-only maintenance sweep until the configured search pages are seeded, then let the scheduler fill or renew complete records. An authenticated home-only sweep can target Magic Valley with `homesOnly=1&area=magic-valley`. API failure and budget exhaustion cannot publish previews or extend expired full records.
5. Refresh the homepage snapshot after seeding and verify region ownership, galleries, descriptions, saved homes, view tracking, and removed/expired listings.

The budget is a plan until subscription activation, migrations, and live imports are verified. Source references:

- https://www.openwebninja.com/api/real-time-zillow-data
- https://www.openwebninja.com/api/real-time-real-estate-data
- https://www.openwebninja.com/api/real-time-redfin-data
- https://www.openwebninja.com/api/real-time-redfin-data/docs
