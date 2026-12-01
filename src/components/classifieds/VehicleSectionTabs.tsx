import {
  activeVehicleSection,
  vehicleSections,
  type Search,
  type VehicleSection,
} from "../../lib/browse-search";

export function VehicleSectionTabs({
  search,
  onSelect,
}: {
  search: Search;
  onSelect: (section: VehicleSection) => void;
}) {
  const active = activeVehicleSection(search);

  return (
    <nav aria-label="Vehicle sections" className="mt-3 grid grid-cols-3 border-b border-border">
      {vehicleSections.map(({ label, value }) => (
        <button
          key={value}
          type="button"
          aria-pressed={active === value}
          onClick={() => {
            if (active !== value) onSelect(value);
          }}
          className="min-h-10 border-b-2 border-transparent px-1.5 py-1 text-xs font-semibold leading-tight text-muted-foreground hover:bg-secondary/60 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary aria-pressed:border-primary aria-pressed:text-primary sm:text-sm"
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
