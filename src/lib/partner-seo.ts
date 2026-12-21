import type { ClassifiedDetail } from "./classifieds.functions";
import { firearmDetails, merchandiseFreshSince } from "./avantlink-contract.ts";
import { isSeoTestListing } from "./seo-policy.ts";

/** Public detail pages need useful listing-specific information. Partner jobs
 * can appear in ordinary search without advertising a full JobPosting. */
export function isIndexablePartnerDetail(
  listing: Pick<
    ClassifiedDetail,
    | "directory"
    | "service"
    | "externalJob"
    | "externalMerchandise"
    | "job"
    | "city"
    | "state"
    | "retailProduct"
  > &
    Partial<Pick<ClassifiedDetail, "title" | "description" | "priceCents" | "imageUrl">>,
  now = Date.now(),
) {
  if (listing.externalMerchandise) {
    const offer = listing.externalMerchandise;
    if (!firearmDetails(offer.department, offer.category))
      return Boolean(listing.retailProduct?.offers.length);
    const refreshed = Date.parse(offer.refreshedAt);
    return Boolean(
      listing.title?.trim() &&
      !isSeoTestListing(listing.title) &&
      (listing.description?.trim().length ?? 0) >= 80 &&
      listing.imageUrl &&
      (listing.priceCents ?? 0) > 0 &&
      offer.sku?.trim() &&
      offer.brand?.trim() &&
      /^https:\/\//i.test(offer.buyUrl) &&
      Number.isFinite(refreshed) &&
      refreshed <= now &&
      refreshed >= Date.parse(merchandiseFreshSince(now)),
    );
  }
  if (listing.externalJob) {
    return Boolean(
      listing.city.trim() &&
      listing.state.trim() &&
      listing.job?.employerName?.trim() &&
      listing.job.jobSummary?.trim() &&
      /^https:\/\//i.test(listing.externalJob.url),
    );
  }
  if (!listing.directory) return true;
  const business = listing.directory;
  const verified = Date.parse(business.verifiedAt ?? "");
  return (
    listing.state === "ID" &&
    Boolean(listing.city) &&
    Number.isFinite(verified) &&
    verified <= now &&
    verified >= now - 90 * 86400000 &&
    Boolean(business.phone || business.website) &&
    Boolean(business.address?.trim()) &&
    business.trades.length > 0 &&
    (business.hours.length > 0 ||
      (listing.service?.serviceSummary?.trim().length ?? 0) >= 80 ||
      (listing.service?.offerings?.length ?? 0) >= 2)
  );
}
