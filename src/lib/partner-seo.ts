import type { ClassifiedDetail } from "./classifieds.functions";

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
  >,
  now = Date.now(),
) {
  if (listing.externalMerchandise) return Boolean(listing.retailProduct?.offers.length);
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
