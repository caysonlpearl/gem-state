import { isAutoManagerCardPhoto } from "../../supabase/functions/_shared/dealer-card-source.ts";

export function dealerListingCoverUrl(id: string, original: string): string | null {
  return /^dealerfeed-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) &&
    isAutoManagerCardPhoto(original)
    ? `/media/listings/${id}/0?size=card`
    : null;
}

/** Use the provider's existing thumbnail variant only on listing cards.
 * Detail galleries keep the original image. Unknown and signed URLs stay untouched.
 */
export function listingCardImageUrl(value: string, priority = false): string {
  if (priority && listingCardImageFallbackUrl(value)?.startsWith("/media/listings/"))
    return `${value}&delivery=direct`;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash)
      return value;
    if (
      url.hostname === "cdn.rescuegroups.org" &&
      /^\/\d+\/pictures\/animals\/\d+\/\d+\/\d+\.jpg$/.test(url.pathname) &&
      url.search === "?width=500"
    ) {
      url.searchParams.set("width", "320");
      return url.toString();
    }
    if (url.hostname !== "images.craigslist.org" || url.search) return value;
    if (!/^\/[A-Za-z0-9_]+_1200x900\.jpg$/.test(url.pathname)) return value;
    url.pathname = url.pathname.replace(/_1200x900\.jpg$/, "_600x450.jpg");
    return url.toString();
  } catch {
    return value;
  }
}

/** Give a card with an unavailable rendition one chance to show its original. */
export function listingCardImageFallbackUrl(value: string): string | null {
  if (listingCardImageUrl(value) !== value) return value;
  const [path, query] = value.split("?", 2);
  if (
    !/^\/media\/listings\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/0$/i.test(
      path,
    )
  )
    return null;
  const params = new URLSearchParams(query);
  if (params.get("size") !== "card") return null;
  params.delete("size");
  params.delete("delivery");
  return params.size ? `${path}?${params}` : path;
}

/** Stable public resolver rechecks publication before signing private bytes.
 * Cached cards must not depend on a thumbnail signer succeeding at build time. */
export function nativeListingCoverUrl(id: string, revision?: string): string | null {
  if (revision !== undefined && !/^[0-9a-f]{64}$/.test(revision)) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ? `/media/listings/${id}/0?size=card${revision ? `&rev=${revision}` : ""}`
    : null;
}

/** Use an upstream card rendition when a saved photo matches a supported
 * public CDN path. Gallery photos and signed URLs keep their original size. */
export function homepageListingImage(listing: { imageUrl?: string | null }, priority = false) {
  const original = listing.imageUrl;
  if (!original) return null;
  try {
    const url = new URL(original);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.search ||
      url.hash
    )
      return original;

    // This feed supplies full-resolution originals and has no verified card
    // variant. The card keeps its category art and opens the exact gallery.
    if (url.hostname === "assets.cai-media-management.com") return null;

    if (
      url.hostname === "ssl.cdn-redfin.com" &&
      /^\/photo\/\d+\/bigphoto\/\d+\/[A-Za-z0-9_-]+\.jpg$/.test(url.pathname)
    ) {
      url.pathname = url.pathname.replace(/\/bigphoto\/(\d+)\//, "/mbphoto/$1/genMid.");
      return url.toString();
    }

    if (
      url.hostname === "imagescf.dealercenter.net" &&
      /^\/1024\/768\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.jpg$/.test(url.pathname)
    ) {
      url.pathname = url.pathname.replace(/^\/1024\/768\//, "/640/480/");
      return url.toString();
    }
  } catch {
    // Relative URLs, including native card covers, already select their size.
  }
  return listingCardImageUrl(original, priority);
}
