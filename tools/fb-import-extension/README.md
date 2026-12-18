# Bluebird Listing Import 1.5.36

The Chrome extension reads authorized listings in the operator's browser session. Seller imports run on demand. Bluebird admins can also enable a daily scan of the three configured groups. Publication happens in Bluebird's review queue.

## Update

Version 1.5.36 reads Facebook group listing details in two windows, including the window used for group discovery. Both readers stop opening Facebook listings when the scan encounters a rate limit or verification request.

Version 1.5.29 reads the photo controls in Facebook listings that begin with a video. It keeps version 1.5.28's listing-only photo capture and resumable group scans.

Version 1.5.10 distinguishes actual zero availability from quantities ending in zero (10, 20, 80, 100, and 1,000). Status checks stop before product descriptions and recommendation text.

Version 1.5.9 stops requests to a source when it returns an explicit rate-limit page and leaves unread listings unchanged. Vinted uses one reader with a 3–5 second pause between listings; other sources retain two readers. A rate limit is separate from a human-verification check and does not trigger automatic retries.

Version 1.5.8 also allows seller-profile discovery to use a matching hydrated document while ads or other resources keep the browser tab loading. This uses the same readiness check as detail readers; source identity and incomplete-scan protections still apply.

Version 1.5.7 also reads Facebook rental and home-sale layouts using Unit Details or Property Details, without requiring a Condition field. Property facts and the description stay inside the listing content, excluding school and recommendation sections.

Version 1.5.6 waits for Vinted wardrobe hydration and captures cards before incremental scrolling, accepts a verified interactive listing document while ads load, retries delayed details, and reads current discounted/decimal Facebook prices. Unreadable pages remain unchanged.

Version 1.5.6 stops treating the gallery favorite button's hidden “Removed!” announcement as an inventory removal. Only item-status notices and structured availability establish removal. It also reads the current itemprop description fallback. Previously applied removals are not automatically reversed; verify their source pages before restoring listings.

In Chrome's Extensions page, reload the installed unpacked extension from this folder, then reload the Bluebird admin import page. The admin page requires version 1.5.10 or later for profile Refresh. Updating the website does not update an unpacked Chrome extension. The Imported sellers panel now shows whether the extension is connected, missing, or outdated. Its connection check retries briefly and can be run again with Check extension again; checking the seller-authorization box also rechecks a missing bridge. These connection checks never start a scan. Refresh still requires both a supported extension and seller authorization.

Server-side refresh safeguards preserve existing listing visibility even when a source reports unavailable or omits an item.

Refresh scans profiles for new listings and re-reads existing URLs through the two-window pool. Scrolling that merely stops producing cards is not proof of completion. Unknown totals, missing pages, challenges or unreadable details report an incomplete scan; unseen existing rows stay unchanged. Re-run Refresh to retry. Pending edits are preserved, never overwritten by another scan. Clearing an item from review does not permanently exclude an unpublished source listing: a fresh available read with photos and a description can return it as a draft. Existing published/offline listings are never recreated this way. Live/offline counts come from the actual listing state, including listings whose older review changes were cleared.

Review loads exact-count pages with a visible Show next 50 control; selection covers the whole queue, not just visible rows. Staging sends idempotent chunks of up to 50 rows, so a large selection is never one long server request and a failed row stays retryable on its own. Application then applies one row per resumable request and reports progress as it goes. Committed rows are safe to retry, failed rows stay selected. Application never generates/replaces a claim link. Use the explicit Prepare claim control only when a new link is actually needed; replacement intentionally invalidates the previous token.

## Supported seller pages

- Facebook Marketplace seller profiles
- KSL member listings
- Vinted member profiles
- Whatnot user shops
- Diesel Depot inventory at `https://www.diesel-depot.com/inventory/`
- Schow’s Truck & Equipment at `https://www.schows.com/`

Open the source seller/catalog page and click the extension's toolbar icon. Review and stage the returned batch on Bluebird's admin import page. The operator must have the seller's permission; publishing and seller ownership remain separate admin steps.

Imports use two reusable reader windows. Refresh and Refresh all share a single two-window pool across all supported sources. Only one import or refresh runs at a time. If the site asks for human verification, complete it manually in the foreground window; readers pause instead of treating the challenge as a removed listing.

Version 1.5.11 stops requests to a source for the remainder of the run if verification fails or a challenge returns. Later sellers on that source are skipped, other sources can continue, and unread listings stay unchanged. It does not retry through another browser or session.

## Dealer website inventory

The importer follows the dealer's own inventory navigation for trucks, trailers, truck bodies, construction equipment, farm equipment, attachments, truck parts, and other stock. Schow’s scans its six advertised inventory sections for trucks, trailers, construction equipment, farm equipment, motorsports, and attachments. Manufacturer showrooms and recommendations are excluded. Listings are deduplicated by source ID, preserving existing Bluebird records when titles or tracking parameters change.

Actual asking prices, conditions, machine locations, descriptions/specifications and up to eight gallery photos are collected. Price-on-request and rental-only listings are counted and skipped rather than creating false $0 sale ads. Profile Refresh reconciles cumulative counts across catalog pages. Refresh never queues removals from absence or unavailable/sold reader responses. It stages additions and content updates only; verified sales/removals must be handled separately on Bluebird. The server also rejects legacy removal suggestions during publication.

## Verification

Run the importer tests from the repository root:

```
node --experimental-strip-types --test tests/import-reader-concurrency.test.mjs tests/dealer-site-import.test.mjs tests/import-readers.test.mjs tests/ksl-import.test.mjs tests/seller-claims.test.mjs tests/facebook-import-photos.test.mjs tests/facebook-import-categories.test.mjs
```

Dealer fixtures were captured from the public catalog and representative detail pages on October 20, 2026. They cover 68 visible inventory records across eight sections; they are test snapshots, not a claim about current stock or a live extension run.

Source subcategories are carried into the admin review form and saved as category-specific listing details. KSL Industrial classifications take precedence over words such as Tractor or Semi Truck in the subcategory. Version 1.4.3 or newer is required to extract these fields.

Completed scans retain a recovery copy on the source page. Delivery waits for the admin form to acknowledge receipt; keep the source page open until the batch is staged.

Version 1.4.4 keeps recognized KSL source categories authoritative. When the source category is ambiguous, only the title is used for fallback inference; incidental description/specification words cannot imply Auto Parts. Ambiguous items stay in General for review. Diesel Depot's validated detail URL can resolve its shortened `Bottom` category when the URL explicitly identifies a semi-trailer. Explicit truck-parts categories still take precedence. These changes affect newly read imports; they do not reclassify existing Bluebird listings or change Motors/homepage grouping.

Version 1.5.12 adds a running-import status on Bluebird's Imported sellers panel, including progress, start time, and Show running importer. The status survives reloading or leaving the admin page while the extension is running. Show running importer focuses an existing reader (or the originating tab); it does not open source pages or start another scan. Wait for the current run to finish before reloading the extension. No new permissions are required.

Version 1.5.13 saves each completed seller scan before delivering it to the admin page. The admin page stages sellers as they finish and shows the outcome of the last refresh. If Chrome or the admin tab closes before staging completes, return to Imported sellers, confirm seller authorization, and use Save scan results. This saves completed reports without revisiting source sites. Retry the interrupted seller to finish reading its inventory.

Version 1.5.14 confirms whether Chrome started a scan and accepts requests from the seller import page after navigating there within Bluebird. Reload this unpacked extension in Chrome and reload the Bluebird admin tab to use the updated connection.

Version 1.5.15 uses one reader window for KSL seller scans, pauses for verification even when the check appears during detail extraction, and focuses the check from Show running importer. The last scan keeps per-seller unread counts and reasons after reloading the dashboard.

Version 1.5.16 starts Diesel Depot scans from the official homepage and follows its current inventory links. It follows the catalog’s Next Page button, recognizes explicitly empty sections, and verifies each category before accepting its listings. The Bluebird source URL stays the same.

Facebook discovery keeps listings even after their cards scroll out of view and allows slow result pages more time to load.

Version 1.5.17 recognizes Facebook's explicit unavailable message when a known listing redirects to Marketplace. The importer reports the source as unavailable and Bluebird keeps the existing listing live.

Version 1.5.18 recognizes KSL's unavailable-listing page and reports Facebook's explicit error page as a source error.

## Facebook group imports

In Bluebird's Seller listing import page, choose **Scan groups now** to check the three listed groups, or enable daily scans in that Chrome profile. Chrome checks for a due scan after 8 a.m. Boise time. It opens the import page if needed and uses the existing Bluebird and Facebook sign-ins. Keep the schedule enabled on one Chrome profile.

The scan uses Facebook's New posts order and selects up to 50 available Marketplace listings shared by their sellers in each group. Vehicles and seller opt-outs do not count toward the 50. Shared links count once per group and queue once in Bluebird. A rate limit or verification request pauses daily scans until an operator restores access and manually verifies a group scan. Published Marketplace imports use the same seller refresh as other imported listings.

If Chrome interrupts a scan, click **Scan groups now** again to continue that day's saved progress. A finished group keeps its 50 while the importer works on any group that is still short.
