import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";

import { PlacePage } from "@/components/classifieds/PlacePage";
import { placePageHead, placePageQuery } from "@/lib/place-page-route";

import {
  categoryFromUrlSlug,
  resolvedCategoryUrlSlug,
  placeFromSlug,
  placePath,
} from "@/lib/place-pages";

// /idaho/boise/trailers: one category in one city or region.
export const Route = createFileRoute("/idaho/$place/$category")({
  loader: async ({ context, params }) => {
    const place = placeFromSlug(params.place);
    const category = categoryFromUrlSlug(params.category);
    if (place && category && params.category !== resolvedCategoryUrlSlug(category)) {
      throw redirect({ href: placePath(place.name, category.slug), statusCode: 301 });
    }
    const data = await context.queryClient.ensureQueryData(
      placePageQuery(params.place, params.category),
    );
    if (!data) throw notFound();
    return data;
  },
  head: ({ loaderData }) => {
    const path = loaderData?.breadcrumbs.at(-1)?.path;
    if (loaderData && path === "/idaho/boise/pets") {
      return placePageHead({
        ...loaderData,
        title: "Boise Pets | Adoptable Pets & Local Listings on Bluebird",
        description:
          "Find adoptable dogs and cats and browse local pet listings in Boise and nearby Idaho communities. Contact the rescue or seller to confirm details.",
      });
    }
    if (loaderData && path === "/idaho/jerome/cars-trucks") {
      return placePageHead({
        ...loaderData,
        title: "Used Cars & Trucks Near Jerome, Idaho | Bluebird",
        description:
          "Compare current car and truck listings around Jerome, Idaho. See prices and seller locations, and find a guide to local dealerships before visiting.",
      });
    }
    return placePageHead(loaderData);
  },
  component: PlaceCategoryRoute,
});

function PlaceCategoryRoute() {
  const { place, category } = Route.useParams();
  const { data } = useSuspenseQuery(placePageQuery(place, category));
  return data ? <PlacePage data={data} /> : null;
}
