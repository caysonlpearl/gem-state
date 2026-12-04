const RV_SUBTYPES = new Map([
  ["class a", "Motorhome"],
  ["class b", "Camper van"],
  ["class c", "Motorhome"],
  ["motorhome", "Motorhome"],
  ["camper van", "Camper van"],
  ["travel trailer", "Travel trailer"],
  ["fifth wheel", "Fifth wheel"],
  ["toy hauler", "Toy hauler"],
  ["pop-up camper", "Pop-up camper"],
  ["truck camper", "Truck camper"],
]);

export function dealerRvSubtype(bodyStyle: unknown): string | undefined {
  return typeof bodyStyle === "string"
    ? RV_SUBTYPES.get(bodyStyle.trim().toLowerCase())
    : undefined;
}
