import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesPowersportsDetails,
  powersportsMakes,
  powersportsModels,
  powersportsTypesForCategory,
} from "../src/config/powersports.ts";
import {
  inventorySnapshotRejection,
  parseAndNormalizeInventoryCsv,
  parseAndNormalizeInventoryXml,
  recordsForDatabase,
} from "../src/lib/dealer-inventory.ts";
import { dealerFeedClassification } from "../src/lib/dealer-feed-contract.ts";
import { normalizeClassifiedBrowseInput } from "../src/lib/classified-browse-contract.ts";
import { matchesShoppingSearch } from "../src/lib/shopping-contract.ts";
import { loadSourceModule } from "./helpers/load-source-module.mjs";

const map = {
  __provider: "dealerspike",
  __dealer_id: "1234",
  __dealer_city: "South Jordan",
  __dealer_state: "UT",
  __dealer_postal_code: "84095",
};
const units = [
  ["Street Bikes", "Dual Sport", "Honda", "Trail125"],
  ["Dirt Bikes", "Trail", "Honda", "CRF125F Big Wheel"],
  ["ATV", "Work &amp; Play", "Honda", "FourTrax Foreman 4x4"],
  ["Side x Side", "Rec/Utility", "Honda", "Pioneer 700-4 Deluxe"],
  ["Scooters", "Commuter", "Honda", "ADV160"],
  ["Motorcycle Trailers", "Open", "Karavan", "KHD"],
  ["Personal Watercraft", "Performance", "BRP Sea-Doo", "RXP-X"],
  ["Snowmobile", "Mountain", "Ski Doo", "Summit"],
  ["Off-road buggies", "Recreation", "Example Motors", "Trail Runner 700"],
];
const unit = ([type, subtype, make, model], id, status = "In Stock") => `<Unit id="U${id}">
  <DealerID>1234</DealerID><Type>${type}</Type><Class>${subtype}</Class><Make>${make}</Make><Model>${model}</Model>
  <ModelYear>2026</ModelYear><StockNumber>S-${id}</StockNumber><SalePrice>12345</SalePrice><Condition>New</Condition>
  <InventoryStatus>${status}</InventoryStatus><EngineDisplacement>675 cc</EngineDisplacement>
  <EngineHours>102.5 hr</EngineHours><Seats>4</Seats><DriveType>4WD</DriveType>
  <VDPUrl>https://dealer.example/inventory/${id}</VDPUrl><Cost>500</Cost><InternalNotes>private</InternalNotes>
  <Images><Image><Url>https://images.example/front.jpg</Url></Image><Image url="//images.example/side.jpg"/><Image>https://images.example/private.jpg?token=test</Image></Images></Unit>`;
const xml = (entries) => `<Inventory><Units>${entries.join("")}</Units></Inventory>`;
const parse = (document) => parseAndNormalizeInventoryXml(document, map);

test("Auction123 distinguishes off-road motorcycles and keeps provider IDs out of the VIN field", () => {
  const headers =
    "Dealer ID,VIN,Year,Make,Model,Type,Sub Type,Condition,Internet Price,Image Urls,Invoice Price";
  const road =
    '20825,1HD1KBC15AB123456,2025,Honda,Trail125,MotorCycle,Dual-Purpose,Used,3999,"http://images.auction123.com/a.jpg,https://images.auction123.com/b.jpg",999';
  const dirt =
    "20825,7A5DF824D1774A7A8132,2026,Honda,CRF125F,MotorCycle,Off-Road,New,2999,https://images.auction123.com/c.jpg,899";
  const mapping = { ...map, __provider: "auction123", __dealer_id: "20825" };
  const result = parseAndNormalizeInventoryCsv([headers, road, dirt].join("\n"), mapping);
  assert.equal(inventorySnapshotRejection(result, 2), null);
  const [street, offRoad] = recordsForDatabase(result.records);
  assert.equal(street.raw_record.powersports_subtype, "Dual sport");
  assert.equal(street.price_cents, 399900);
  assert.deepEqual(
    street.media.map(({ media_url }) => media_url),
    ["https://images.auction123.com/a.jpg", "https://images.auction123.com/b.jpg"],
  );
  assert.equal(offRoad.source_record_key, "7A5DF824D1774A7A8132");
  assert.equal(offRoad.vin, null);
  assert.equal(offRoad.raw_record.item_type, "Dirt bike");
  assert.equal(offRoad.raw_record.category_slug, "motorcycles");
  assert.equal(Object.hasOwn(street.raw_record, "Invoice Price"), false);
  assert.throws(
    () =>
      parseAndNormalizeInventoryCsv(
        [headers, road, dirt.replace("20825", "20826")].join("\n"),
        mapping,
      ),
    /configured dealership/,
  );
});

test("browse suggestions are type specific and cover the Honda gaps and major makes", () => {
  const motorcycle = powersportsTypesForCategory("motorcycles");
  const offRoad = powersportsTypesForCategory("powersports");
  assert.deepEqual(motorcycle, ["Street bike", "Dirt bike", "Scooter"]);
  assert.ok(!offRoad.includes("Street bike") && offRoad.includes("Side-by-side"));
  const makes = powersportsMakes(offRoad);
  for (const name of ["Can-Am", "CFMOTO", "Sea-Doo", "Ski-Doo"]) assert.ok(makes.includes(name));
  const honda = powersportsModels(["Honda"], motorcycle);
  for (const name of ["CRF50F", "CRF110F", "CRF125F", "ADV160"]) assert.ok(honda.includes(name));
  assert.ok(!honda.includes("Accord") && !honda.includes("Talon 1000R"));
});

test("seller listings accept powersports and marine details while car fields remain required", () => {
  const { classifiedListingSchema } = loadSourceModule("lib/classified-listing-contracts.ts");
  const draft = {
    title: "2026 Honda Pioneer",
    description: "Utility side-by-side with four seats and 102.5 engine hours.",
    category: "powersports",
    condition: "used_good",
    priceCents: 1200000,
    state: "ID",
    region: "Treasure Valley",
    city: "Boise",
    fulfillmentMode: "local_pickup",
    vehicle: { make: "honda", model: "Pioneer 700-4 Deluxe", year: 2026 },
    itemDetails: { itemType: "Side x Side", engineHours: "102.5", seats: "4" },
  };
  const listing = classifiedListingSchema.parse(draft);
  assert.equal(listing.vehicle.make, "Honda");
  assert.equal(listing.vehicle.model, "Pioneer 700-4");
  assert.equal(listing.vehicle.trim, "Deluxe");
  assert.equal(listing.vehicle.mileage, undefined);
  assert.equal(listing.itemDetails.itemType, "Side-by-side");
  assert.equal(listing.itemDetails.engineHours, "102.5");
  assert.equal(
    classifiedListingSchema.safeParse({ ...draft, category: "cars-trucks" }).success,
    false,
  );
  const boat = classifiedListingSchema.parse({
    ...draft,
    category: "boats",
    title: "2026 Lowe Jon Boat",
    vehicle: { make: "Lowe", model: "L1648", year: 2026 },
    itemDetails: { itemType: "Jon boat" },
  });
  assert.equal(boat.itemDetails.itemType, "Jon boat");
  assert.equal(boat.vehicle.mileage, undefined);
  for (const invalid of [{ itemType: "Street bike" }, { seats: "3.5" }, { engineHours: "-4" }]) {
    assert.equal(
      classifiedListingSchema.safeParse({
        ...draft,
        itemDetails: { ...draft.itemDetails, ...invalid },
      }).success,
      false,
    );
  }
});

test("Dealer Spike XML routes every fixture type and keeps trim, specifications, and safe photos", () => {
  const result = parse(xml(units.map((row, index) => unit(row, index))));
  assert.equal(inventorySnapshotRejection(result, units.length), null);
  const rows = recordsForDatabase(result.records);
  assert.deepEqual(
    rows.map((r) => r.raw_record.category_slug),
    [
      "motorcycles",
      "motorcycles",
      "powersports",
      "powersports",
      "motorcycles",
      "trailers",
      "powersports",
      "powersports",
      "powersports",
    ],
  );
  assert.deepEqual(
    [rows[1].vehicle_model, rows[1].vehicle_year, rows[1].vehicle_trim],
    ["CRF125F", 2026, "Big Wheel"],
  );
  const r = rows[3];
  assert.deepEqual(
    [
      r.source_record_key,
      r.vehicle_model,
      r.vehicle_trim,
      r.city,
      r.state,
      r.postal_code,
      r.price_cents,
    ],
    ["U3", "Pioneer 700-4", "Deluxe", "South Jordan", "UT", "84095", 1234500],
  );
  assert.deepEqual(
    [r.raw_record.engine_cc, r.raw_record.engine_hours, r.raw_record.seats],
    ["675", "102.5", "4"],
  );
  assert.deepEqual(
    r.media.map((p) => p.media_url),
    ["https://images.example/front.jpg", "https://images.example/side.jpg"],
  );
  assert.ok(!("cost" in r.raw_record) && !("internalnotes" in r.raw_record));
  assert.equal(rows[6].vehicle_make, "Sea-Doo");
  assert.equal(rows[7].vehicle_make, "Ski-Doo");
  assert.equal(rows[8].vehicle_model, "Trail Runner 700");
});

test("Dealer Spike rejects unknown types, malformed or wrong-dealer snapshots and keeps unavailable units off-market", () => {
  const first = unit(units[0], 0);
  assert.throws(
    () => parse(xml([first.replace("Street Bikes", "Heavy Equipment").replace("Dual Sport", "")])),
    /unmapped vehicle type/,
  );
  assert.throws(() => parse(xml([first.replace("1234", "9999")])), /configured dealership/);
  assert.throws(() => parse(xml([unit(units[0], 0, "Unknown")])), /unmapped inventory status/);
  assert.throws(() => parse(first.slice(0, 90)), /malformed/);
  assert.throws(() => parse("<!DOCTYPE inventory><inventory/>"), /entities/);
  assert.deepEqual(
    parse(xml([unit(units[0], 0, "Sold"), unit(units[1], 1, "On Order")])).records.map(
      (r) => r.inventoryStatus,
    ),
    ["removed", "pending"],
  );
  assert.match(
    inventorySnapshotRejection(parse(xml([first.replace("2026", "")])), 1),
    /invalid row/,
  );
});

test("browse preserves exact trim and applies numeric filters without inventing missing specs", () => {
  const filters = normalizeClassifiedBrowseInput({
    category: "powersports",
    powersportsType: "Side-by-side",
    powersportsSubtype: "Utility",
    trim: "Deluxe",
    yearMin: 2026,
    engineCcMin: 650,
    engineCcMax: 700,
    engineHoursMax: 105,
    seatsMin: 4,
  });
  assert.equal(filters.trim, "Deluxe");
  const specs = {
    itemType: "Side-by-side",
    powersportsSubtype: "Utility",
    engineCc: "675",
    engineHours: "102.5",
    seats: "4",
  };
  assert.equal(matchesPowersportsDetails(specs, filters), true);
  for (const change of [
    { engineCc: "999" },
    { engineHours: "" },
    { seats: "2" },
    { itemType: "ATV" },
  ])
    assert.equal(matchesPowersportsDetails({ ...specs, ...change }, filters), false);
  const row = {
    id: "10000000-0000-4000-8000-000000000001",
    dealer_slug: "fixture",
    category_slug: "powersports",
    item_details: { ...specs, internalNotes: "private" },
  };
  assert.deepEqual(dealerFeedClassification(row).itemDetails, specs);
  assert.equal(
    dealerFeedClassification({ ...row, category_slug: undefined }).categorySlug,
    "cars-trucks",
  );
});

test("LeadVenture universal XML uses header identity, usage, nested photos and typed metrics", () => {
  const universal = `<feed><customer>11111</customer><item>
    <id>unit-1</id><stocknumber>REUSED</stocknumber><location>Example Motors</location>
    <manufacturer>Honda</manufacturer><year>2027</year><model_type>Dirt Bikes</model_type>
    <model_name>CRF125F (Big Wheel)</model_name><model_typestyle>Trail</model_typestyle>
    <price>3999.0000</price><condition>Excellent</condition><usage>New</usage>
    <metric_type>Hours</metric_type><metric_value>12.5</metric_value>
    <description><![CDATA[<b>Displacement:</b> 7.6 cu. in. (124.9 cc)</br>]]></description>
    <link>https://dealer.example/inventory/unit-1</link>
    <images><imageurl>https://images.example/one.jpg</imageurl><imageurl>https://images.example/two.jpg</imageurl></images>
  </item><item>
    <id>unit-2</id><stocknumber>REUSED</stocknumber><location>Example Motors</location>
    <manufacturer>Honda</manufacturer><year>2025</year><model_type>Cruiser/V-Twin</model_type>
    <model_name>Rebel 500</model_name><trim_name>ABS</trim_name>
    <price>5000</price><condition>Good</condition><usage>Used</usage>
    <metric_type>Miles</metric_type><metric_value>1200</metric_value>
  </item></feed>`;
  const univMapping = { ...map, __dealer_id: "11111", __dealer_location: "Example Motors" };
  const parsed = (payload) => parseAndNormalizeInventoryXml(payload, univMapping);
  const result = parsed(universal);
  assert.equal(inventorySnapshotRejection(result, 2), null);
  const [bike, cruiser] = result.records;
  assert.deepEqual(
    [bike.vehicleModel, bike.vehicleTrim, bike.vehicleMileage],
    ["CRF125F", "Big Wheel", null],
  );
  assert.deepEqual(
    [bike.rawRecord.condition, bike.rawRecord.engine_cc, bike.rawRecord.engine_hours],
    ["new", "124.9", "12.5"],
  );
  assert.equal(bike.rawRecord.url, "https://dealer.example/inventory/unit-1");
  assert.deepEqual(
    bike.media.map((p) => p.mediaUrl),
    ["https://images.example/one.jpg", "https://images.example/two.jpg"],
  );
  assert.deepEqual(
    [
      cruiser.vehicleBodyStyle,
      cruiser.vehicleTrim,
      cruiser.vehicleMileage,
      cruiser.rawRecord.condition,
      cruiser.rawRecord.powersports_subtype,
    ],
    ["Street bike", "ABS", 1200, "used", "Cruiser"],
  );
  assert.throws(() => parsed(universal.replace("11111", "22222")), /configured dealership/);
  assert.throws(
    () => parsed(universal.replace("Example Motors", "Other Dealer")),
    /another location/,
  );
});

test("saved searches still enforce powersports scope, exact trim and engine hours", () => {
  const search = {
    group: "motors",
    powersportsOnly: "true",
    make: "honda",
    model: "pioneer 700-4",
    powersportsType: "Side-by-side",
    trim: "deluxe",
    engineHoursMax: 105.5,
  };
  const listing = {
    id: "fixture-side-by-side",
    title: "2026 Honda Pioneer 700-4 Deluxe",
    categorySlug: "powersports",
    createdAt: "2026-11-30T12:00:00Z",
    vehicle: { make: "Honda", model: "Pioneer 700-4", trim: "Deluxe" },
    itemDetails: { itemType: "Side-by-side", engineHours: "105.4" },
  };
  assert.equal(matchesShoppingSearch(listing, search), true);
  assert.equal(matchesShoppingSearch({ ...listing, categorySlug: "cars-trucks" }, search), false);
  assert.equal(
    matchesShoppingSearch({ ...listing, vehicle: { ...listing.vehicle, trim: "Forest" } }, search),
    false,
  );
  assert.equal(
    matchesShoppingSearch(
      { ...listing, itemDetails: { ...listing.itemDetails, engineHours: "106" } },
      search,
    ),
    false,
  );
});
