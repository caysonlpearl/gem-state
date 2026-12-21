## Project guidance

Boise hub editorial content is scoped to the uncategorized Boise page; shared inventory queries and SEO eligibility gates remain authoritative so content work cannot manufacture inventory or index thin pages.
Vehicle sitemap landing eligibility includes the existing public cached provider inventory without provider calls or member writes; seen dates are freshness evidence, not lastmod, and failed source reads return an unavailable sitemap rather than partial XML.
Both sitemap views reuse a recently built complete copy from shared storage and fall back to that bounded last-good copy when a source read fails; only complete XML is ever saved or served, so a transient read failure neither errors nor truncates the sitemap.

This repository is deployed independently of the original hosted builder. Keep
Supabase credentials server-side where required, preserve the generated route
tree when routes change, and verify production configuration before deployment.

## TypeScript configuration

Homepage category and location menus use HomeSearchDropdown for a shared appearance while location retains free-text input.

Category landing listing previews use the homepage's horizontal rows and render only when matching inventory exists. Search results retain the shared Bluebird empty-state component. Showcase metadata must not supply listing cards.

Industrial uses the shared classifieds taxonomy and stores its subcategory in item_details.itemType; create, edit, display and browse reuse the existing item-details pipeline without a parallel schema.

Keep `noPropertyAccessFromIndexSignature`, `noUncheckedIndexedAccess`, and
`exactOptionalPropertyTypes` off in tsconfig.json. These three extra-strict
settings flag safe code across the whole app (index-signature property access,
index reads, and optional-property spreads) without catching real bugs; the
codebase is deliberately written against `strict: true` only. If a fresh
typecheck floods with TS4111/TS2375/TS18048 errors, restore these settings to
`false` before hand-fixing files.

- External listing feeds (Adzuna jobs, Mashvisor homes) are merged into browse at read time, cached in service-role-only tables with a DB-enforced request budget, and never written as marketplace listings — keeps provider quotas and terms safe.
- Employer-filtered job searches use the full active Adzuna cache with the shared filters, not the first page of a generic provider search — keeps employer links consistent with existing job detail inventory without spending provider calls.
- Guns.com uses pinned merchant/feed scopes, scope-sized pages, failure cooldowns and DB-enforced budgets; successful pages release their lease for bounded continuation, and cache refreshes never alter member listings. Browse/detail/home previews share a 21-day freshness window; cache-only sitemap reads use the same detail indexing policy and never treat seen dates as lastmod.
- Firearms landing and subcategory-preview queries omit geographic constraints in inputFromSearch while retaining URL search state and row taxonomy filters; results queries use the original location so hidden filters cannot empty a landing page.
- The Firearms landing's primary query uses latestListingsInput for firearm-only inventory; subcategory previews keep inputFromSearch so accessory rows remain independent.
- Pet landing rows supplement the homepage projection with one cache-only RescueGroups read; apply the shared location/taxonomy filters and round-robin available species in mixed rows so newest cats cannot crowd out real dogs.
