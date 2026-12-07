import assert from "node:assert/strict";
import test from "node:test";
import {
  inventorySnapshotRejection,
  parseAndNormalizeInventoryCsv,
} from "../src/lib/dealer-inventory.ts";

const header =
  "DealerId,Vin,StockNumber,Type,Year,Make,Model,InternetPrice,Invoice,Comments,OriginalPhotos,FirstImage,StockPhotos";
const values = [
  "31975",
  "1GCUYEED9LZ123456",
  "W100",
  "U",
  "2020",
  "Chevrolet",
  "Silverado 1500",
  "0",
  "12000",
  "5.3L, 20\" wheels, driver's seat",
  "",
  "https://dealer.example/1.jpg",
  "https://dealer.example/1.jpg|https://dealer.example/2.jpg",
];
const mapping = {
  __provider: "dealeron",
  __dealer_id: "31975",
  __dealer_city: "Idaho Falls",
  __dealer_state: "ID",
  __dealer_postal_code: "83401",
};
const vendorLine = (row) => row.map((value) => "''" + value + "''").join(",");
const standardLine = (row) => row.map((value) => '"' + value.replaceAll('"', '""') + '"').join(",");

for (const [format, encode] of [
  ["DealerOn apostrophes", vendorLine],
  ["standard CSV", standardLine],
]) {
  test(`${format} retains descriptions, call-for-price units, and photos while excluding cost`, () => {
    const result = parseAndNormalizeInventoryCsv(header + "\n" + encode(values), mapping);
    assert.equal(inventorySnapshotRejection(result, 1), null);
    const [vehicle] = result.records;
    assert.equal(vehicle.vehicleModel, "Silverado 1500");
    assert.equal(vehicle.description, values[9]);
    assert.equal(vehicle.rawRecord.condition, "used");
    assert.equal(vehicle.priceCents, null);
    assert.equal(vehicle.postalCode, "83401");
    assert.deepEqual(
      vehicle.media.map((photo) => photo.mediaUrl),
      ["https://dealer.example/1.jpg", "https://dealer.example/2.jpg"],
    );
    assert.ok(!Object.hasOwn(vehicle.rawRecord, "Invoice"));
  });
}

test("a shared folder cannot import another dealership or an incomplete row", () => {
  const foreign = ["18965", ...values.slice(1)];
  assert.throws(
    () => parseAndNormalizeInventoryCsv(header + "\n" + vendorLine(foreign), mapping),
    /does not match the configured dealership/,
  );
  assert.throws(
    () => parseAndNormalizeInventoryCsv(header + "\n" + vendorLine(values.slice(0, -1)), mapping),
    /incorrect column count/,
  );
});
