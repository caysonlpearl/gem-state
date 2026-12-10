import assert from "node:assert/strict";
import test from "node:test";
import { parseAndNormalizeInventoryXml } from "../src/lib/dealer-inventory.ts";

const mapping = { __provider: "rvonedata", __dealer_id: "157", __dealer_location: "466" };
const unit = (id, type, pitch = "") => `
  <unit>
    <id>${id}</id><stockNumber>S-${id}</stockNumber><year>2027</year>
    <manufacturer>Northwood</manufacturer><make>Arctic Fox</make><model>27SX</model>
    <productType>${type}</productType><isNew>true</isNew><status>Active</status>
    <salesPitch>${pitch}</salesPitch><details><![CDATA[<p>Dealer description</p>]]></details>
    <itemDetailUrl>https://dealer.example/inventory/${id}</itemDetailUrl>
    <prices><msrp>104280.00</msrp><sales>73070.00</sales><total>73500.00</total></prices>
    <assets>
      <asset><assetType>Unit Photo</assetType><url>https://cdn.example/photo.jpg</url></asset>
      <asset><assetType>Unit Technical Drawing</assetType><url>https://cdn.example/diagram.jpg</url></asset>
      <asset><assetType>Unit Photo</assetType><url>https://cdn.example/photo.jpg</url></asset>
    </assets>
  </unit>`;
const feed = (units) => `<account><id>157</id><locations><location>
  <id>466</id><city>Helena</city><state>MT</state><zip>59601</zip><units>${units}</units>
</location></locations></account>`;

test("RVOneData retains floor plans, dealer price, and actual unit photos", () => {
  const result = parseAndNormalizeInventoryXml(
    feed(unit("123", "Toy Hauler Fifth Wheel")),
    mapping,
  );
  assert.deepEqual(result.errors, []);
  const [record] = result.records;
  assert.equal(record.sourceRecordKey, "123");
  assert.equal(record.title, "2027 Northwood Arctic Fox 27SX");
  assert.equal(record.priceCents, 7307000);
  assert.equal(record.rawRecord.item_type, "Toy hauler");
  assert.equal(record.rawRecord.category_slug, "rvs-campers");
  assert.deepEqual(
    record.media.map(({ mediaUrl }) => mediaUrl),
    ["https://cdn.example/photo.jpg"],
  );
});

test("RVOneData keeps order-only vehicles pending and rejects a different lot", () => {
  const xml = feed(unit("124", "Truck Camper", "NOT IN STOCK; AVAILABLE TO ORDER"));
  const [record] = parseAndNormalizeInventoryXml(xml, mapping).records;
  assert.equal(record.inventoryStatus, "pending");
  assert.equal(record.rawRecord.item_type, "Truck camper");
  assert.throws(
    () => parseAndNormalizeInventoryXml(xml, { ...mapping, __dealer_location: "2" }),
    /account and location/,
  );
  assert.throws(
    () => parseAndNormalizeInventoryXml(feed(unit("125", "Sedan")), mapping),
    /RV type/,
  );
});
