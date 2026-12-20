import { createServerFn } from "@tanstack/react-start";
import { gunsComProfile } from "@/config/retailers";

export const getPublicRetailer = createServerFn({ method: "GET" })
  .validator((input: { slug: string; page?: number; everyday?: boolean }) => ({
    slug: String(input?.slug ?? ""),
    page: Math.max(1, Math.floor(Number(input?.page) || 1)),
    everyday: input?.everyday === true,
  }))
  .handler(async ({ data }) => {
    if (data.slug !== gunsComProfile.slug) return null;
    const { everydayMerchandiseCards, merchandiseCards, mergeMerchandiseCards } =
      await import("./avantlink-listings.server");
    const { shortCache, PUBLIC_PAGE_CACHE_MS } = await import("./short-cache.server");
    const cards = data.everyday
      ? await shortCache("retailer-everyday-catalog", PUBLIC_PAGE_CACHE_MS, () =>
          everydayMerchandiseCards({ sort: "newest" }),
        )
      : await shortCache("retailer-guns-com-catalog", PUBLIC_PAGE_CACHE_MS, async () => {
          const [result, everyday] = await Promise.all([
            merchandiseCards({ sort: "newest" }),
            everydayMerchandiseCards({ sort: "newest" }),
          ]);
          return mergeMerchandiseCards(result.cards, everyday);
        });
    const pageCount = Math.max(1, Math.ceil(cards.length / 24));
    const page = Math.min(data.page, pageCount);
    return {
      ...gunsComProfile,
      page,
      pageCount,
      listingCount: cards.length,
      listings: cards.slice((page - 1) * 24, page * 24),
    };
  });
