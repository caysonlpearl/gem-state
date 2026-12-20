import assert from "node:assert/strict";
import test from "node:test";
import { retailComparisonKind, retailPriceComparisons } from "../src/lib/retail-comparison.ts";

const offer = (id, title, department = "Gear", category = "Apparel") => ({
  id,
  title,
  imageUrl: "https://images.example.com/photo.jpg",
  priceCents: 2000,
  externalMerchandise: { department, category },
});
const local = (id, title, price_cents, slug = "apparel-accessories") => ({
  id,
  price_cents,
  products: { name: title, categories: { slug } },
  classified_listing_details: { city: "Twin Falls", state: "ID" },
});

test("headwear filed as apparel and sweaters can qualify without widening the retailer scope", () => {
  assert.equal(retailComparisonKind(offer("a", "Retro cap")), "hats");
  assert.equal(retailComparisonKind(offer("b", "Christmas sweater")), "sweaters");
  assert.equal(retailComparisonKind(offer("c", "Retro cap", "Other Department")), undefined);
  const found = retailPriceComparisons(
    [offer("a", "Christmas sweater"), offer("b", "Christmas sweater")],
    [local("1", "Wool cardigan", 1600), local("2", "Long sleeve cardigan", 1200, "general")],
  );
  assert.deepEqual([...found.keys()], ["a"]);
  assert.deepEqual(
    found.get("a").comparison.alternatives.map((item) => item.id),
    ["1", "2"],
  );
});

test("a placeholder price does not supply the second local comparison", () => {
  const found = retailPriceComparisons(
    [offer("a", "Fleece beanie")],
    [local("1", "Knit beanie", 800), local("2", "Beanies", 1111100, "general")],
  );
  assert.equal(found.size, 0);
});
