import assert from "node:assert/strict";
import test from "node:test";
import { dealerFeedClassification } from "../src/lib/dealer-feed-contract.ts";
import {
  inventorySnapshotRejection,
  parseAndNormalizeInventoryCsv,
} from "../src/lib/dealer-inventory.ts";

const header =
  "uniqueadindentifier|categoryname|manufacturer|model|year|price|newused|itemurl|stocknumber|dealername|dealercity|dealerstate|dealerpostalcode|miles|photo1|photo2|description";
const fixture = (id, body, condition, dealer = "Example RV") =>
  `${id}|${body}|Example|Tour 20X|2025|20000|` +
  `${condition}|https://dealer.example/${id}|S${id}|${dealer}|Idaho Falls|ID|83406-7923|142|` +
  'https://dealer.example/rv.jpg|https://dealer.example/rv.jpg|"<p>Garage | 12 feet</p>\nNew tires"';
const parse = (...rows) =>
  parseAndNormalizeInventoryCsv([header, ...rows].join("\n"), {
    __provider: "virtualshowroom_cycletrader",
    __dealer_id: "Example RV",
  });

test("Virtual Business 360 pipe-delimited RVs retain condition, type, model, and ordered photos", () => {
  const result = parse(
    fixture(1, "Toy Hauler", "New"),
    fixture(2, "Travel Trailer", "New"),
    fixture(3, "Class B", "Used"),
  );
  assert.equal(inventorySnapshotRejection(result, 3), null);
  const [toyHauler, travelTrailer, camperVan] = result.records;
  assert.equal(toyHauler.vehicleModel, "Tour");
  assert.equal(toyHauler.vehicleTrim, "20X");
  assert.equal(toyHauler.title, "2025 Example Tour 20X");
  assert.equal(toyHauler.rawRecord.rvLength, undefined);
  assert.equal(toyHauler.description, "Garage | 12 feet\n\nNew tires");
  assert.equal(toyHauler.priceCents, 2000000);
  assert.equal(toyHauler.postalCode, "83406");
  assert.equal(toyHauler.vehicleMileage, null);
  assert.equal(toyHauler.media.length, 1);
  assert.equal(camperVan.vehicleMileage, 142);
  assert.equal(camperVan.rawRecord.condition, "used");
  for (const [record, subtype] of [
    [toyHauler, "Toy hauler"],
    [travelTrailer, "Travel trailer"],
    [camperVan, "Class B motorhome"],
  ]) {
    assert.equal(record.rawRecord.category_slug, "rvs-campers");
    const card = dealerFeedClassification({
      category_slug: "cars-trucks",
      vehicle_body_style: record.vehicleBodyStyle,
    });
    assert.equal(card.categorySlug, "rvs-campers");
    assert.equal(card.itemDetails.itemType, subtype);
  }
  assert.equal(dealerFeedClassification({ vehicle_body_style: "SUV" }).categorySlug, "cars-trucks");
});

test("Virtual Business 360 export rejects a foreign dealer, unrecognized unit, or malformed row", () => {
  assert.throws(
    () => parse(fixture(1, "Toy Hauler", "New", "Other Dealer")),
    /configured dealership/,
  );
  assert.throws(() => parse(fixture(1, "ATV", "New")), /unknown RV type/);
  assert.throws(() => parse(fixture(1, "Class B", "pending")), /unknown condition/);
  assert.throws(() => parse("1|Class B|Example"), /incorrect column count/);
});

test("Virtual Business 360 extracts labeled specs and retains zero slide-outs", () => {
  const [record] = parse(
    fixture(4, "Class C", "Used").replace(
      "Garage | 12 feet",
      "Exterior Length: 24 ft 6 in; Sleeps: 4; Slide-outs: 0; Dry weight: 6,400 lbs",
    ),
  ).records;
  assert.equal(record.rawRecord.item_type, "Class C motorhome");
  assert.equal(record.rawRecord.rvLength, "24.5");
  assert.equal(record.rawRecord.rvSleeps, "4");
  assert.equal(record.rawRecord.rvSlideOuts, "0");
  assert.equal(record.rawRecord.rvDryWeight, "6400");
  assert.equal(record.vehicleMileage, 142);
});
