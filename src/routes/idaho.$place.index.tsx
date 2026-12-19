import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";

import { PlacePage } from "@/components/classifieds/PlacePage";
import { placePageHead, placePageQuery } from "@/lib/place-page-route";

import {
  categoryFromUrlSlug,
  resolvedCategoryUrlSlug,
  categoryPagePath,
  placeFromSlug,
} from "@/lib/place-pages";

const CITY_SNIPPETS: Record<string, { title: string; description: string }> = {
  Boise: {
    title: "Boise Marketplace Classifieds | Buy & Sell on Bluebird",
    description:
      "Find used cars, furniture and local listings in Boise, Meridian and nearby towns. Compare prices, contact sellers or post a free listing on Bluebird.",
  },
  Nampa: {
    title: "Nampa Marketplace | Local Classifieds on Bluebird",
    description:
      "Shop Nampa and nearby Canyon County for used cars, furniture and other local finds. See current prices, contact sellers or post a free listing.",
  },
  Emmett: {
    title: "Emmett Marketplace | Local Classifieds on Bluebird",
    description:
      "Browse used vehicles, furniture, tools and more from sellers in and around Emmett, Idaho. Compare local listings or post your own for free.",
  },
};

// /idaho/boise (a city or region hub) or /idaho/trailers (a category across Idaho).
export const Route = createFileRoute("/idaho/$place/")({
  loader: async ({ context, params }) => {
    const category = placeFromSlug(params.place) ? null : categoryFromUrlSlug(params.place);
    if (category && params.place !== resolvedCategoryUrlSlug(category)) {
      throw redirect({ href: categoryPagePath(category.slug), statusCode: 301 });
    }
    const data = await context.queryClient.ensureQueryData(placePageQuery(params.place));
    if (!data) throw notFound();
    return data;
  },
  head: ({ loaderData }) => {
    const city = loaderData?.browseSearch.city;
    const snippet =
      typeof city === "string" && !loaderData?.browseSearch.category
        ? CITY_SNIPPETS[city]
        : undefined;
    return placePageHead(loaderData && snippet ? { ...loaderData, ...snippet } : loaderData);
  },
  component: PlaceRoute,
});

function PlaceRoute() {
  const { place } = Route.useParams();
  const { data } = useSuspenseQuery(placePageQuery(place));
  return data ? <PlacePage data={data} /> : null;
}
