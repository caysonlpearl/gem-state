import test from "node:test";
import assert from "node:assert/strict";
import {
  homepageListingImage,
  listingCardImageFallbackUrl,
  listingCardImageUrl,
  nativeListingCoverUrl,
} from "../src/lib/listing-card-image.ts";

test("card thumbnails use the verified Craigslist variant without touching detail URLs", () => {
  const original = "https://images.craigslist.org/00x0x_accRZPM5AdB_0CI0t2_1200x900.jpg";
  assert.equal(listingCardImageUrl(original), original.replace("1200x900", "600x450"));
  assert.equal(original.endsWith("1200x900.jpg"), true);
  for (const url of [
    original + "?signature=example",
    original + "#fragment",
    original.replace("images.craigslist.org", "images.craigslist.org.evil.test"),
    original.replace("https:", "http:"),
    "https://dealer.example/photo.jpg",
    "/images/local.jpg",
    "invalid",
  ])
    assert.equal(listingCardImageUrl(url), url);
});

test("RescueGroups cards use the smaller option and can recover the gallery original", () => {
  const original =
    "https://cdn.rescuegroups.org/2901/pictures/animals/23006/23006644/104350470.jpg?width=500";
  const card = original.replace("width=500", "width=320");
  assert.equal(listingCardImageUrl(original), card);
  assert.equal(listingCardImageUrl(card), card);
  assert.equal(listingCardImageFallbackUrl(original), original);
  assert.equal(listingCardImageUrl(original + "&token=abc"), original + "&token=abc");
});

test("opaque cover revisions change cache addresses without exposing storage paths", async () => {
  const { listingCoverRevision } = await import("../src/lib/listing-cover-revision.server.ts");
  const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const first = await listingCoverRevision("member/photos/first-object.jpg");
  const same = await listingCoverRevision("member/photos/first-object.jpg");
  const next = await listingCoverRevision("member/photos/replacement-object.jpg");
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(first, same);
  assert.notEqual(first, next);
  assert.notEqual(nativeListingCoverUrl(id, first), nativeListingCoverUrl(id, next));
  assert(!nativeListingCoverUrl(id, first).includes("member/photos"));
  assert.equal(nativeListingCoverUrl(id, "untrusted&key=value"), null);
  assert.equal(nativeListingCoverUrl("private/path", first), null);
});

test("native cards can retry the original at the same visibility-checked listing route", () => {
  const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const rev = "a".repeat(64);
  const original = `/media/listings/${id}/0`;
  assert.equal(
    listingCardImageFallbackUrl(nativeListingCoverUrl(id, rev)),
    `${original}?rev=${rev}`,
  );
  assert.equal(listingCardImageFallbackUrl(nativeListingCoverUrl(id)), original);
  assert.equal(listingCardImageFallbackUrl(original), null);
  assert.equal(listingCardImageFallbackUrl("https://photo.example/image?size=card"), null);
});

test("homepage photos use verified Redfin and DealerCenter card renditions", () => {
  const redfin = "https://ssl.cdn-redfin.com/photo/240/bigphoto/548/26-11548_0.jpg";
  const dealer = "https://imagescf.dealercenter.net/1024/768/202609-example/202611-photo.jpg";
  assert.equal(
    homepageListingImage({ imageUrl: redfin }),
    "https://ssl.cdn-redfin.com/photo/240/mbphoto/548/genMid.26-11548_0.jpg",
  );
  assert.equal(
    homepageListingImage({ imageUrl: dealer }),
    dealer.replace("/1024/768/", "/640/480/"),
  );
  for (const url of [
    redfin + "?signature=example",
    redfin.replace("ssl.cdn-redfin.com", "ssl.cdn-redfin.com.example"),
    dealer.replace("https://", "https://example@"),
    "https://imagescf.dealercenter.net/1024/768/private.jpg",
    "/media/listings/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/0?size=card",
  ]) {
    assert.equal(homepageListingImage({ imageUrl: url }), url);
  }
});

test("a known full-resolution dealer source leaves the homepage preview budget to card-size sources", () => {
  const url = "https://assets.cai-media-management.com/ps-vehicle-media/example.jpeg";
  assert.equal(homepageListingImage({ imageUrl: url }), null);
  assert.equal(listingCardImageUrl(url), url);
});

test("prioritized native card photos use same-origin delivery for browse and home", () => {
  const imageUrl = nativeListingCoverUrl("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");
  assert.equal(listingCardImageUrl(imageUrl), imageUrl);
  const directUrl = `${imageUrl}&delivery=direct`;
  assert.equal(listingCardImageUrl(imageUrl, true), directUrl);
  assert.equal(listingCardImageFallbackUrl(directUrl), imageUrl.split("?")[0]);
  assert.equal(homepageListingImage({ imageUrl }), imageUrl);
  assert.equal(homepageListingImage({ imageUrl }, true), `${imageUrl}&delivery=direct`);
});
