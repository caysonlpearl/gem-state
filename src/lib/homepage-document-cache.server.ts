// Cache only the canonical guest document. Browser-specific state is loaded
// after hydration, and any request with application credentials bypasses it.
const CACHE_KEY = "/?__bluebird_public_home=v1";
const MAX_TTL_SECONDS = 30;
const SHARED_HOME_MARKER = 'data-public-home-ready="true"';
type EdgeCache = Pick<Cache, "match" | "put">;
type SavedHomepage = { url: string; body: string; headers: Headers; expiresAt: number };

export function homepageDocumentKey(request: Request, hostname: string): Request | null {
  const url = new URL(request.url);
  const cookies = request.headers.get("cookie") ?? "";
  const hasApplicationCookie = cookies.split(";").some((cookie) => {
    const name = cookie.split("=", 1)[0].trim();
    return name && name !== "__cf_bm" && name !== "cf_clearance";
  });
  if (
    request.method !== "GET" ||
    url.hostname !== hostname ||
    url.pathname !== "/" ||
    url.search ||
    request.headers.has("authorization") ||
    request.headers.has("range") ||
    hasApplicationCookie
  )
    return null;
  return new Request(new URL(CACHE_KEY, url));
}

export function edgeHomepageCache(): EdgeCache | undefined {
  return (globalThis.caches as (CacheStorage & { default?: EdgeCache }) | undefined)?.default;
}

export function createHomepageDocumentCache(now = Date.now) {
  // Managed hosting can expose the Cache API without retaining its entries.
  // Keep one serialized document per worker, without reusing response streams.
  let local: SavedHomepage | undefined;

  function serve(body: BodyInit | null, sourceHeaders: Headers, source: "worker" | "edge") {
    const headers = new Headers(sourceHeaders);
    headers.set("Cache-Control", "no-cache");
    headers.set("Server-Timing", `home-${source};desc=hit`);
    return new Response(body, { headers });
  }

  return {
    async read(cache: EdgeCache | undefined, key: Request) {
      if (local?.url === key.url && local.expiresAt > now())
        return serve(local.body, local.headers, "worker");
      const hit = await cache?.match(key).catch(() => undefined);
      return hit && serve(hit.body, hit.headers, "edge");
    },
    async store(cache: EdgeCache | undefined, key: Request, response: Response) {
      const vary = response.headers.get("vary");
      if (
        response.status !== 200 ||
        !response.headers.get("content-type")?.includes("text/html") ||
        response.headers.has("set-cookie") ||
        /\b(?:private|no-store)\b/i.test(response.headers.get("cache-control") ?? "") ||
        vary?.split(",").some((name) => name.trim().toLowerCase() !== "accept-encoding")
      ) {
        void response.body?.cancel().catch(() => undefined);
        return;
      }
      const body = await response.text();
      if (body.length > 1_500_000 || !body.includes(SHARED_HOME_MARKER)) return;
      const headers = new Headers(response.headers);
      headers.delete("content-length");
      local = { url: key.url, body, headers, expiresAt: now() + MAX_TTL_SECONDS * 1000 };
      if (cache) {
        const cacheHeaders = new Headers(headers);
        cacheHeaders.set("Cache-Control", `public, max-age=${MAX_TTL_SECONDS}`);
        await cache.put(key, new Response(body, { headers: cacheHeaders }));
      }
    },
  };
}

export const homepageDocumentCache = createHomepageDocumentCache();
