import { CategoryArtwork } from "./CategoryIcon";
import {
  activeVehicleSection,
  vehicleSections,
  type Search,
  type VehicleSection,
} from "../../lib/browse-search";

const sectionArtwork = {
  cars: "cars-trucks",
  recreational: "rvs-campers",
  commercial: "industrial",
} satisfies Record<VehicleSection, string>;

export function VehicleSectionTabs({
  search,
  onSelect,
}: {
  search: Search;
  onSelect: (section: VehicleSection) => void;
}) {
  const active = activeVehicleSection(search);

  return (
    <nav aria-label="Vehicle sections" className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-2">
      {vehicleSections.map(({ label, value }) => (
        <button
          key={value}
          type="button"
          aria-pressed={active === value}
          onClick={() => {
            if (active !== value) onSelect(value);
          }}
          className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-border bg-card px-1 py-1 text-xs font-semibold leading-tight text-foreground transition-colors hover:border-primary/50 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary/55 aria-pressed:bg-brand-blue/10 aria-pressed:text-primary sm:min-h-12 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm"
        >
          <CategoryArtwork slug={sectionArtwork[value]} size={30} className="shrink-0" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
