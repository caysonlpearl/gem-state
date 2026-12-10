import assert from "node:assert/strict";
import test from "node:test";
import { matchesShoppingSearch } from "../src/lib/shopping-contract.ts";
import {
  matchesRvSpecs,
  parseRvFilters,
  rvCatalogChoices,
  rvCatalogOptions,
  rvHasOdometer,
  rvMakeKey,
} from "../src/config/recreational-vehicles.ts";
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
    <properties><length>374</length><sleeps>4</sleeps><slideCount>2</slideCount><dryWeight>8335</dryWeight><mileage>789</mileage></properties>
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
  assert.equal(record.rawRecord.rvLength, "31.17");
  assert.equal(record.rawRecord.rvSleeps, "4");
  assert.equal(record.rawRecord.rvSlideOuts, "2");
  assert.equal(record.rawRecord.rvDryWeight, "8335");
  assert.equal(record.vehicleMileage, null);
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

test("RVOneData keeps motorhome classes and their odometers", () => {
  const result = parseAndNormalizeInventoryXml(
    feed(
      ["A", "B", "C"]
        .map((letter, index) => unit(200 + index, "Motor Home Class " + letter))
        .join(""),
    ),
    mapping,
  );
  assert.deepEqual(result.errors, []);
  assert.deepEqual(
    result.records.map((record) => record.rawRecord.item_type),
    ["Class A motorhome", "Class B motorhome", "Class C motorhome"],
  );
  assert.deepEqual(
    result.records.map((record) => record.vehicleMileage),
    [789, 789, 789],
  );
});

test("RV filters treat Keystone and Keystone RV alike and expose stock-dependent floorplans", () => {
  const catalog = rvCatalogOptions([
    {
      categorySlug: "rvs-campers",
      itemDetails: { itemType: "Fifth wheel" },
      vehicle: { make: "Keystone RV", model: "Cougar", year: 2025, trim: "30WFO" },
    },
    {
      categorySlug: "rvs-campers",
      itemDetails: { itemType: "Travel trailer" },
      vehicle: { make: "Keystone", model: "Cougar", year: 2024, trim: "22RBS" },
    },
    { categorySlug: "cars-trucks", vehicle: { make: "Toyota", model: "Tacoma" } },
  ]);
  assert.equal(rvMakeKey(" Keystone RV "), rvMakeKey("Keystone"));
  assert.deepEqual(rvCatalogChoices(catalog, { make: "KEYSTONE", yearMin: 2025 }), {
    makes: ["Keystone"],
    models: ["Cougar"],
    years: ["2025", "2024"],
    floorplans: ["30WFO"],
  });
  const bounds = parseRvFilters({ rvLengthMax: "32", rvSleepsMin: "4", rvSlideOutsMin: "0" });
  assert.equal(
    matchesRvSpecs({ rvLength: "31.17", rvSleeps: "4", rvSlideOuts: "0" }, bounds),
    true,
  );
  assert.equal(
    matchesRvSpecs({ rvLength: "32.5", rvSleeps: "4", rvSlideOuts: "0" }, bounds),
    false,
  );
  assert.equal(matchesRvSpecs({ rvLength: "31.17", rvSleeps: "4" }, bounds), false);
});

test("saved RV searches retain make aliases and numeric specifications", () => {
  const search = {
    category: "rvs-campers",
    make: "Keystone",
    model: "cougar",
    rvLengthMax: 32,
    rvSleepsMin: 4,
  };
  const listing = {
    id: "fixture-rv",
    title: "2024 Keystone RV Cougar",
    categorySlug: "rvs-campers",
    createdAt: "2026-12-09T12:00:00Z",
    vehicle: { make: "Keystone RV", model: "Cougar" },
    itemDetails: { rvLength: "31.17", rvSleeps: "4" },
  };
  assert.equal(matchesShoppingSearch(listing, search), true);
  assert.equal(
    matchesShoppingSearch({ ...listing, itemDetails: { rvLength: "31.17" } }, search),
    false,
  );
  assert.equal(matchesShoppingSearch(listing, { ...search, rvLengthMax: 30 }), false);
});
