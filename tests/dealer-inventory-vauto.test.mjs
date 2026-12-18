import test from "node:test";
import assert from "node:assert/strict";
import { parseAndNormalizeInventoryCsv } from "../src/lib/dealer-inventory.ts";

const row = {
  DealerId: "gresham_ford",
  "Stock #": "GA100",
  VIN: "1HGCM82633A004352",
  "New/Used": "U",
  Year: "2023",
  Make: "Ford",
  Model: "F-150",
  Series: "XLT",
  Odometer: "15,000",
  Price: "25000",
  MSRP: "35,345",
  Certified: "Yes",
  Description: 'Local trade, with "tow package"',
  Photos: "https://example.com/one.jpg|https://example.com/one.jpg|https://example.com/two.jpg",
  "VDP Link": "https://www.greshamford.com/inventory/sample/",
  Cost: "11111",
};
const mapping = {
  __provider: "vauto",
  __dealer_id: "gresham_ford",
  __dealer_city: "Gresham",
  __dealer_state: "OR",
  __dealer_postal_code: "97080",
};
const csv = (rows) =>
  [Object.keys(row), ...rows.map((data) => Object.keys(row).map((key) => data[key] ?? ""))]
    .map((cells) => cells.map((value) => '"' + value.replaceAll('"', '""') + '"').join(","))
    .join("\r\n");

test("vAuto normalizes retail inventory and uses the verified dealership location", () => {
  const result = parseAndNormalizeInventoryCsv(csv([row]), mapping);
  assert.deepEqual(result.errors, []);
  const [vehicle] = result.records;
  assert.equal(vehicle.sourceRecordKey, row.VIN);
  assert.equal(vehicle.stockNumber, row["Stock #"]);
  assert.equal(vehicle.vehicleTrim, "XLT");
  assert.equal(vehicle.vehicleMileage, 15000);
  assert.equal(vehicle.priceCents, 2500000);
  assert.equal(vehicle.rawRecord.condition, "used");
  assert.equal(vehicle.rawRecord.certified, "Yes");
  assert.equal(vehicle.rawRecord.msrp, "35345");
  assert.equal(vehicle.rawRecord.url, row["VDP Link"]);
  assert.equal(vehicle.description, row.Description);
  assert.deepEqual([vehicle.city, vehicle.state, vehicle.postalCode], ["Gresham", "OR", "97080"]);
  assert.equal(vehicle.media.length, 2);
  assert.ok(!Object.hasOwn(vehicle.rawRecord, "Cost"));
});

test("vAuto rejects mixed dealers and preserves new condition with a missing advertised price", () => {
  assert.throws(
    () => parseAndNormalizeInventoryCsv(csv([row, { ...row, DealerId: "other" }]), mapping),
    /configured dealership/,
  );
  assert.throws(
    () => parseAndNormalizeInventoryCsv(csv([{ ...row, "New/Used": "?" }]), mapping),
    /unknown condition/,
  );
  const { records, errors } = parseAndNormalizeInventoryCsv(
    csv([{ ...row, "New/Used": "N", Price: "0" }]),
    mapping,
  );
  assert.deepEqual(errors, []);
  assert.equal(records[0].rawRecord.condition, "new");
  assert.equal(records[0].priceCents, null);
});
