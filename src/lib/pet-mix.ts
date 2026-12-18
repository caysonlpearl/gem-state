import { normalizePetSpecies } from "../config/pets.ts";

type PetListing = { pet?: { species?: string | null; subcategory?: string | null } | null };

export function petSpeciesKey({ pet }: PetListing) {
  const species = normalizePetSpecies(pet?.species)?.toLowerCase();
  if (species && species !== "pet" && species !== "other") return species;
  const subcategory = pet?.subcategory;
  if (subcategory === "dogs-studs-breeding" || subcategory === "stock-dogs") return "dog";
  return normalizePetSpecies(subcategory?.replace(/-/g, " "))?.toLowerCase() ?? "other";
}

/** Round-robins pet listings by species so mixed rows aren't all cats. */
export function mixPetSpecies<T extends PetListing>(listings: readonly T[]): T[] {
  if (!listings.some((listing) => listing.pet)) return [...listings];
  const groups = new Map<string, T[]>();
  for (const listing of listings) {
    const key = petSpeciesKey(listing);
    const group = groups.get(key) ?? [];
    group.push(listing);
    groups.set(key, group);
  }
  const queues = [...groups.values()];
  const mixed: T[] = [];
  while (mixed.length < listings.length)
    for (const queue of queues) {
      const next = queue.shift();
      if (next) mixed.push(next);
    }
  return mixed;
}
