import { merchandiseCards } from "./avantlink-listings.server";
import { fetchLiveListings, type LiveListingRow } from "./landing-pages.server";
import {
  COMPARISON_RETAIL_SCOPES,
  LOCAL_COMPARISON_CATEGORIES,
  LOCAL_COMPARISON_TITLE_PATTERN,
  retailPriceComparisons,
} from "./retail-comparison";
import { PUBLIC_PAGE_CACHE_MS, shortCache } from "./short-cache.server";

export function savedRetailComparisons(preparedLocal?: LiveListingRow[]) {
  return shortCache("public-retail-price-comparisons", PUBLIC_PAGE_CACHE_MS, async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [retail, local] = await Promise.all([
      merchandiseCards({ sort: "newest" }, supabaseAdmin, 5000, {
        scopeKeys: COMPARISON_RETAIL_SCOPES,
        requireSuccessfulRead: true,
      }),
      preparedLocal ??
        fetchLiveListings(supabaseAdmin, {
          state: "ID",
          titlePattern: LOCAL_COMPARISON_TITLE_PATTERN,
          categorySlugs: LOCAL_COMPARISON_CATEGORIES,
        }),
    ]);
    if (retail.limited || !local) throw new Error("Retail comparison inventory could not be read.");
    return retailPriceComparisons(retail.cards, local);
  });
}
