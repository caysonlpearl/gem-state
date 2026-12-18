import assert from "node:assert/strict";
import test from "node:test";
import { parseAndNormalizeInventoryXml } from "../src/lib/dealer-inventory.ts";

const mapping = {
  __provider: "automanager",
  __dealer_id: "014421",
  __dealer_website: "https://www.example.test",
};
const document = (extra = "", price = "24495.00") => `<Inventory clientId="014421">
  <Vehicle>
    <ID>abcdef0123456789</ID><StockNum>0032</StockNum><VIN>1GTU9FEL9KZ288614</VIN>
    <Year>2019</Year><Make><![CDATA[GMC]]></Make><Model>Sierra 1500</Model><ModelNum>Denali</ModelNum>
    <SaleStatus>Available</SaleStatus><Status1>A</Status1><Type>Used</Type>
    <City>Payson</City><State>UT</State><Zip>84651</Zip><Style>Truck</Style>
    <Mileage>76562</Mileage><Kilometers>123214</Kilometers><Description>Public description.</Description>
    <InternetPrice>${price}</InternetPrice><MonthlyPayment>550</MonthlyPayment><ShowroomPrice>30000</ShowroomPrice>
    <InventoryModified>2026-12-17T11:50:41+00:00</InventoryModified>
    <VdpUrl>http://example.test/vehicle-details/abcdef0123456789</VdpUrl>
    <PhotoURLs><PhotoURL>https://images.example.test/first.jpg</PhotoURL><PhotoURL>https://images.example.test/second.jpg</PhotoURL>
      <PhotoURL>https://images.example.test/private.jpg?sig=private</PhotoURL></PhotoURLs>
    <FirstName>Private buyer</FirstName><Cost>1000</Cost>${extra}
  </Vehicle>
</Inventory>`;

test("AutoManager reads public prices, stable IDs, and ordered public photos", () => {
  const result = parseAndNormalizeInventoryXml(document(), mapping);
  assert.deepEqual(result.errors, []);
  const [record] = result.records;
  assert.equal(record.inventoryStatus, "active");
  assert.equal(record.sourceRecordKey, "abcdef0123456789");
  assert.equal(record.stockNumber, "0032");
  assert.equal(record.vehicleTrim, "Denali");
  assert.equal(record.vehicleMileage, 76562);
  assert.equal(record.priceCents, 2449500);
  assert.equal(record.rawRecord.url, "https://www.example.test/vehicle-details/abcdef0123456789");
  assert.deepEqual(
    record.media.map(({ mediaUrl }) => mediaUrl),
    ["https://images.example.test/first.jpg", "https://images.example.test/second.jpg"],
  );
  assert.ok(!JSON.stringify(record).includes("Private buyer"));
  assert.ok(!Object.hasOwn(record.rawRecord, "cost"));
});

test("AutoManager excludes sales even when availability disagrees and preserves call-for-price", () => {
  const [sold] = parseAndNormalizeInventoryXml(
    document("<DateSold>12/12/2026</DateSold>"),
    mapping,
  ).records;
  assert.equal(sold.inventoryStatus, "sold");
  const [unpriced] = parseAndNormalizeInventoryXml(document("", "0.00"), mapping).records;
  assert.equal(unpriced.priceCents, null);
  assert.equal(unpriced.inventoryStatus, "active");
  const [held] = parseAndNormalizeInventoryXml(
    document().replace("<Status1>A</Status1>", "<Status1>H</Status1>"),
    mapping,
  ).records;
  assert.equal(held.inventoryStatus, "pending");
});

test("AutoManager fails closed on a wrong dealership or interrupted snapshot", () => {
  assert.throws(
    () => parseAndNormalizeInventoryXml(document(), { ...mapping, __dealer_id: "014422" }),
    /configured dealership/,
  );
  assert.throws(
    () =>
      parseAndNormalizeInventoryXml(
        document().replace("http://example.test/", "http://other.test/"),
        mapping,
      ),
    /another dealership/,
  );
  assert.throws(
    () => parseAndNormalizeInventoryXml(document().slice(0, -12), mapping),
    /unsafe or incomplete/,
  );
});
