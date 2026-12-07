export const schowsInventoryProfile = "https://www.schows.com/inventory/";

/** Map the dealer's catalog sections and exact equipment labels to Bluebird filters. */
export function schowsImportClassification(category: string, sourceType: string) {
  const type = sourceType.replace(/\s+/g, " ").trim();
  if (category === "cars-trucks") return { category: "industrial", subcategory: "Commercial Trucks" };
  if (category === "trailers") return { category: "industrial", subcategory: "Trailers" };
  if (category === "powersports")
    return {
      category,
      subcategory: "Side-by-side",
      subtype: /^sport\b/i.test(type) ? "Sport" : /^utility\b/i.test(type) ? "Utility" : undefined,
    };
  if (category === "industrial") {
    const equipment: ReadonlyArray<readonly [RegExp, string]> = [
      [/\bbucket trucks?\b/i, "Commercial Trucks"],
      [/\b(?:bale spear|snow plow)\b/i, "Parts - Heavy Equipment/Industrial/Semi Truck"],
      [/\bbackhoes?\b/i, "Backhoe Loaders"],
      [/\bexcavators?\b/i, "Excavators"],
      [/\btelehandlers?\b/i, "Telehandlers"],
      [/\bskid steers?\b/i, "Skid Steer Loaders"],
      [/\bwheel loaders?\b/i, "Wheel Loaders"],
    ];
    return { category, subcategory: equipment.find(([match]) => match.test(type))?.[1] ?? type };
  }
  return { category, subcategory: type };
}
