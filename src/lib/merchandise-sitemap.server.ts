/* eslint-disable @typescript-eslint/no-explicit-any -- provider cache predates generated types */
import { merchandiseCard } from "./avantlink-listings.server.ts";
import {
  firearmDetails,
  merchandiseFreshSince,
  normalizeMerchandise,
} from "./avantlink-contract.ts";
import { withCatalogReadDeadline } from "./catalog-read-deadline.ts";
import { listingPath } from "./listing-url.ts";
import { isIndexablePartnerDetail } from "./partner-seo.ts";

/** Cache-only, paged reads: keep paths, not the full provider catalog, in memory. */
export async function merchandiseSitemapPaths(injectedDb?: any): Promise<string[]> {
  const db = injectedDb ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const removed = new Set<string>();
  for (let offset = 0; ; offset += 500) {
    const result: any = await withCatalogReadDeadline(
      db
        .from("partner_job_reports")
        .select("id,listing_id")
        .eq("status", "reviewed")
        .like("listing_id", "avantlink-%")
        .order("id")
        .range(offset, offset + 499),
    );
    if (result.error) throw new Error("Merchandise moderation could not be read.");
    for (const row of result.data ?? []) removed.add(row.listing_id);
    if ((result.data?.length ?? 0) < 500) break;
  }
  const paths = new Set<string>();
  const now = Date.now();
  for (let offset = 0; ; offset += 500) {
    const result: any = await withCatalogReadDeadline(
      db
        .from("avantlink_merchandise")
        .select("id,payload,first_seen_at,source_refreshed_at")
        .eq("active", true)
        .gte("source_refreshed_at", merchandiseFreshSince(now))
        .order("id")
        .range(offset, offset + 499),
    );
    if (result.error) throw new Error("Merchandise inventory could not be read.");
    for (const row of result.data ?? []) {
      const product = normalizeMerchandise(row.payload?.raw);
      if (
        !product ||
        product.id !== row.id ||
        !firearmDetails(product.department, product.category)
      )
        continue;
      const card = merchandiseCard(product, row);
      if (removed.has(card.id)) continue;
      if (
        isIndexablePartnerDetail(
          { ...card, description: product.description || product.shortDescription },
          now,
        )
      )
        paths.add(listingPath(card));
    }
    if ((result.data?.length ?? 0) < 500) break;
  }
  return [...paths];
}
