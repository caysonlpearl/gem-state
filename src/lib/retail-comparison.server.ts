import { everydayMerchandiseCards } from "./avantlink-listings.server";
import { fetchLiveListings, type LiveListingRow } from "./landing-pages.server";
import { LOCAL_COMPARISON_CATEGORIES, LOCAL_COMPARISON_TITLE_PATTERN } from "./retail-comparison";
import { retailProductCatalog } from "./retail-product";
import { PUBLIC_PAGE_CACHE_MS, shortCache } from "./short-cache.server";

export function savedRetailProducts(preparedLocal?: LiveListingRow[]) {
  return shortCache("public-retail-products", PUBLIC_PAGE_CACHE_MS, async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [retail, local] = await Promise.all([
      everydayMerchandiseCards({ sort: "newest" }, supabaseAdmin),
      preparedLocal ??
        fetchLiveListings(supabaseAdmin, {
          state: "ID",
          titlePattern: LOCAL_COMPARISON_TITLE_PATTERN,
          categorySlugs: LOCAL_COMPARISON_CATEGORIES,
        }),
    ]);
    return retailProductCatalog(retail, local ?? []);
  });
}
