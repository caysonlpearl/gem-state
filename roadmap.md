# Gem State Classifieds conversion

## Guns.com restoration and sitemap
- [x] Expand refresh pages, advance up to three budgeted pages per scheduled run, and align browse/detail/home/fast-prefix freshness at 21 days.
- [x] Backfill available firearm scopes within existing provider budgets; 16,794 active products now pass the freshness window.
- [ ] Finish Rifle Ammo, Bolt Action Rifles, Semi Auto Shotguns and Over Under Shotguns when the provider returns valid pages; progress and failure cooldowns remain intact.
- [x] Homepage Search button shows the full site total, counting the whole live Guns.com catalog rather than the newest 5,000.
- [x] Scheduled refresh advances four pages per run (covers the catalog daily within the 200-request budget) and stops a run on a provider failure. Takes effect on the live site after publishing, since the scheduler calls the published site.
- [ ] All-listings browse (no category or search) still merges only the newest 5,000 Guns.com items and its result count is capped to match; deep paging the full catalog there needs a keyed paging design. Category and search results already read the full catalog.
- [x] Include eligible active firearm and related-gear links in both sitemap views and match detail indexing: 15,041 unique Guns.com URLs verified.
- [x] Verify 123 focused tests, both HTTP 200 sitemaps, a restored listing and 240 retailer links on the firearm landing; automatic build checks passed. Code changes await publishing.

## Pet landing inventory
- [x] Restore cached dogs to pet previews and mix available species in both general pet rows.
- [x] Verified both mixed rows, five real dog preview cards and clickable adoption results; 15 focused tests passed. Other-pet adoption inventory is empty in Idaho, so that row remains honest. Not published.

## Search growth follow-up
- [x] Recheck remaining SEO findings and vehicle discoverability; corrected the unsupported inventory recommendation. Eight fresh foundations checks pass; fixed cached-vehicle sitemap coverage and generation-time report lastmod; 20 tests and 678 unique preview sitemap URLs verified. Not published.
- [x] Improve the existing Boise page's search summary and links to buyer resources without changing inventory or indexing thresholds.
- [x] Improve the existing Idaho registration guide using current official DMV guidance.
- [x] Verify both pages and mark preview-only work in the marketing plan; 22 tests and browser checks passed. No outreach, advertising or publishing performed.

## Latest firearms row
- [x] Restrict Latest firearm listings to firearms, excluding ammunition and accessories, and prefer different available firearm types.
- [x] Make this row smaller and horizontally swipeable on phones; preserve desktop and other categories.
- [x] Verified 118 focused tests, automatic code checks and real firearm cards in a 220px swipeable phone row. Retailer photos remain blocked in the automated browser; not published.

## Missing shotguns and ammunition
- [x] Confirmed scheduled shotgun requests timed out; reduced shotgun/ammo pages to ten items while retaining budgets, leases and safe pagination.
- [x] Refreshed ten real products in each section; verified both rows on onbluebird.com with carried Twin Falls location. All 22 focused tests and automatic code checks passed. Code change not published.

## Firearms showcase rows
- [x] Ignore carried geography in firearm landing subcategory previews while keeping each row's type filters.
- [x] Interleave listing rows between firearm type, popular brands and accessory navigation sections.
- [x] Verify 114 tests and populated rifle, handgun and optics rows in the browser; database confirms no cached shotguns, ammunition, cases, safes or range gear, so those rows retain honest empty states.

## Firearms landing location
- [x] Ignore carried geographic filters on the Firearms landing page; retain results filtering.
- [x] Verify 50 regression tests, automatic build checks, four real retailer cards with Twin Falls carried into the landing URL, and Browse all opening the full results filters.

## Guns.com firearms and gear
- [x] Expand merchant catalog coverage and fix stalled large feed requests.
- [x] Verify 16 focused tests, 542 full-suite tests, lint, automatic build and 1,500 real cached retailer items in browse/detail without changing member listings.

## Industrial category
- [x] Add Industrial to every category selector and register it for listing creation.
- [x] Add the 22 supplied subcategories to create/edit/display and browse filtering.
- [x] Verify category navigation and existing marketplace tests (93 passing); authenticated submission unavailable on external Supabase.

## Current category homepage cleanup
- [x] Remove fabricated category listing cards without deleting database rows.
- [x] Retain category listing sections and show the homepage getting-started card.
- [x] Verify category homepages and resolve existing page-check errors.

## Vehicles navigation label
- [x] Rename the header, mobile menu and homepage chip from Cars to Vehicles.
- [x] Route that link to the whole motors group (cars, trucks, motorcycles, RVs, powersports, trailers) instead of cars only.
- [x] Match the vehicles landing heading, filter pill and page title; keep the honest empty state.

## Dropdown arrow spacing
- [x] Replace the browser's edge-flush select arrow with the shared inset chevron used by the custom dropdowns (14px, 12px off the border).
- [x] Apply it to the sidebar filters, the sort control and the compact sort controls so every dropdown matches.
- [x] Verify the arrows sit clear of the border in the preview; code check and tests pass.

## Phase 1 — Foundation (done)
- [x] Brand config, colors, Sora/Manrope fonts, Gem State mark
- [x] Classifieds taxonomy + Idaho regions + listing contracts
- [x] Compatibility layer (classified metadata table + secure create function)
- [x] Header and footer rebuilt around classifieds nav (Post a listing, categories, regions)
- [x] Sitemap/robots on the Gem State domain
- [x] Google Search Console connected in the new workspace

## Phase 2 — Public marketplace (awaiting approval)
- [ ] Home page: search-first, motors lead, category tiles, live shelves
- [ ] Browse/search: grid+list, sorting, vehicle filters in URL state
- [ ] Individual listing detail page

## Phase 3 — Seller experience (awaiting approval)
## Phase 4 — Buyer and account experience (awaiting approval)
## Phase 5 — Admin, policies, emails, launch pass (awaiting approval)

## Workspace move follow-up
- [ ] Reconnect Google Search Console in the new workspace

## Migrate off Lovable Cloud to user's own Supabase
- [x] Explain why connect was blocked (Cloud attached; connect lives in Project Settings → Integrations)
- [x] Export: schema (69 tables, 148 functions, 131 policies, grants), data, 8 auth accounts, 8 buckets, 18 storage files → /mnt/documents/gemstate-classifieds-db-backup.zip
- [ ] User disconnects Cloud (Project Settings → Integrations) — destructive, backup confirmed
- [ ] User connects their Supabase project in Project Settings → Integrations
- [ ] Restore schema + data + storage into the new project
- [ ] Re-wire secrets (Stripe, Shippo, webhook secrets, site URL), auth providers, email templates/domains
- [ ] Verify checkout, sign-in, listing flows end-to-end on the new backend

## Account menu redesign
- Dropdown: "Signed in as" identity header (avatar/name/email, links to /account), Marketplace group with aligned icons (Selling, Saved, Messages, Notifications) and unread count badges, Account settings row, Sign out action (global sign-out + cache clear) at the bottom. 244px wide, rounded-xl, shared query keys with AccountCenter/NotificationBell.

## Mashvisor homes feed
- [x] Homes for sale from Mashvisor in Homes browse + listing page, within the 30 requests/month free plan (cap ~20/month, 7-day cache)
- [ ] Add "On Bluebird since" + profile strength to all listing profile cards (keep verified dealer blue box untouched)
