import { lazy, Suspense, type ComponentProps } from "react";

const LocationRadiusPicker = lazy(() =>
  import("./LocationRadiusPicker").then((module) => ({ default: module.LocationRadiusPicker })),
);

export function LazyLocationRadiusPicker(props: ComponentProps<typeof LocationRadiusPicker>) {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          className="grid h-56 place-items-center rounded-2xl bg-secondary text-sm text-muted-foreground"
        >
          Loading map…
        </div>
      }
    >
      <LocationRadiusPicker {...props} />
    </Suspense>
  );
}
