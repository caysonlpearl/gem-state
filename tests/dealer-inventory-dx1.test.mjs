import assert from "node:assert/strict";
import test from "node:test";
import { parseAndNormalizeInventoryXml } from "../src/lib/dealer-inventory.ts";

const mapping = { __provider: "dx1", __dealer_website: "https://example.test/" };
const feed = ({
  hidden = "false",
  rental = "false",
  type = "Motorcycle Off Road",
  category = "Motorcycles",
  omitTotal = false,
} = {}) => `<inventoryFeed version="2.0">
  <provider><name>DX1</name></provider>
  <dealer id="dealer"><websiteUrl>https://www.example.test/</websiteUrl>
    <location><city>Blackfoot</city><state>ID</state><postalCode>83221</postalCode></location>
  </dealer>
  <inventoryUnits><inventoryUnit id="unit-1">
    <make>Honda</make><modelName>CRF110F</modelName><year>2026</year>
    <category>${category}</category><type>${type}</type><condition>new</condition>
    <stockNumber>0012</stockNumber><isRental>${rental}</isRental>
    <detailUrl>https://www.example.test/inventory/unit-1</detailUrl>
    <odometer><value>2.50</value><unit>hr</unit></odometer>
    <pricing currency="USD"><retailPrice>3500.00</retailPrice><currentPrice>3000.00</currentPrice>
      <specialPrice>2800.00</specialPrice>${omitTotal ? "" : "<totalPrice>2900.00</totalPrice>"}
      <isPriceHidden>${hidden}</isPriceHidden></pricing>
    <media><mediaItem><seq>2</seq><type>image</type><url>https://cdn.example.test/second.jpg</url></mediaItem>
      <mediaItem><seq>1</seq><type>image</type><url>https://cdn.example.test/first.jpg</url></mediaItem>
      <mediaItem><seq>3</seq><type>youtube</type><url>https://youtube.com/watch?v=example</url></mediaItem>
    </media></inventoryUnit></inventoryUnits></inventoryFeed>`;

test("DX1 maps off-road bikes, hours, displayed pricing, and ordered photos", () => {
  const result = parseAndNormalizeInventoryXml(feed(), mapping);
  assert.deepEqual(result.errors, []);
  const [bike] = result.records;
  assert.equal(bike.sourceRecordKey, "unit-1");
  assert.equal(bike.stockNumber, "0012");
  assert.equal(bike.priceCents, 290000);
  assert.equal(bike.vehicleMileage, null);
  assert.equal(bike.rawRecord.engine_hours, "2.50");
  assert.equal(bike.rawRecord.category_slug, "motorcycles");
  assert.equal(bike.rawRecord.item_type, "Dirt bike");
  assert.deepEqual(
    bike.media.map(({ mediaUrl }) => mediaUrl),
    ["https://cdn.example.test/first.jpg", "https://cdn.example.test/second.jpg"],
  );
});

test("DX1 keeps rental prices private and uses the display special for sales", () => {
  const [rental] = parseAndNormalizeInventoryXml(feed({ rental: "true" }), mapping).records;
  assert.equal(rental.priceCents, null);
  assert.equal(rental.rawRecord.msrp, "");
  assert.equal(rental.inventoryStatus, "active");
  assert.equal(rental.rawRecord.listing_mode, "rent");
  const [hidden] = parseAndNormalizeInventoryXml(feed({ hidden: "true" }), mapping).records;
  assert.equal(hidden.priceCents, null);
  const [utility] = parseAndNormalizeInventoryXml(
    feed({ type: "Utility Sport", category: "Utility Vehicles", omitTotal: true }),
    mapping,
  ).records;
  assert.equal(utility.priceCents, 280000);
  assert.equal(utility.rawRecord.item_type, "Side-by-side");
});

test("DX1 rejects unexpected sites, unsafe XML, and incomplete snapshots", () => {
  assert.throws(
    () =>
      parseAndNormalizeInventoryXml(feed(), { ...mapping, __dealer_website: "https://other.test" }),
    /configured dealership/,
  );
  assert.throws(
    () => parseAndNormalizeInventoryXml("<!DOCTYPE inventoryFeed>" + feed(), mapping),
    /unsafe or incomplete/,
  );
  assert.throws(() => parseAndNormalizeInventoryXml(feed().slice(0, -15), mapping), /incomplete/);
});

test("DX1 publishes marine and small electric units in their own types", () => {
  for (const [category, type, slug, itemType, subtype] of [
    ["Small Boats", "Jon Boats", "boats", "Jon boat", ""],
    ["Power Boats Outboard", "Pontoon Boats", "boats", "Pontoon boat", ""],
    ["Power Boats Outboard", "Outboards 4 Stroke", "boats", "Outboard motor", ""],
    ["Golf Carts", "Electric Golf Carts", "powersports", "Golf cart", "Electric"],
    ["Electric Bicycles", "E-Bikes Mountain", "powersports", "E-bike", "Mountain"],
    ["Scooters", "Personal Transporters", "powersports", "Personal transporter", ""],
  ]) {
    const {
      records: [unit],
      errors,
    } = parseAndNormalizeInventoryXml(feed({ category, type }), mapping);
    assert.deepEqual(errors, []);
    assert.equal(unit.inventoryStatus, "active");
    assert.equal(unit.rawRecord.category_slug, slug);
    assert.equal(unit.rawRecord.item_type, itemType);
    assert.equal(unit.rawRecord.powersports_subtype, subtype);
  }
});

test("DX1 publishes a trailer with an unknown year and holds unrecognized categories", () => {
  const trailer = feed({ category: "Equipment Trailers", type: "Gooseneck Trailers" }).replace(
    "<year>2026</year>",
    "<year>0</year>",
  );
  const trailerResult = parseAndNormalizeInventoryXml(trailer, mapping);
  assert.deepEqual(trailerResult.errors, []);
  assert.equal(trailerResult.records[0].vehicleYear, null);
  assert.equal(trailerResult.records[0].rawRecord.item_type, "Gooseneck trailer");
  assert.equal(trailerResult.records[0].inventoryStatus, "active");
  const [unknown] = parseAndNormalizeInventoryXml(
    feed({ category: "Unknown", type: "Unknown" }),
    mapping,
  ).records;
  assert.equal(unknown.inventoryStatus, "pending");
});
