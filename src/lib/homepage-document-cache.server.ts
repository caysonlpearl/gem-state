// Cache only the canonical guest document. Browser-specific state is loaded
// after hydration, and any request with application credentials bypasses it.
const CACHE_KEY = "/?__bluebird_public_home=v1";
const MAX_TTL_SECONDS = 30;
const SHARED_HOME_MARKER = 'data-public-home-ready="true"';
type EdgeCache = Pick<Cache, "match" | "put">;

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

export async function readHomepageDocument(cache: EdgeCache, key: Request) {
  const hit = await cache.match(key);
  if (!hit) return undefined;
  const headers = new Headers(hit.headers);
  headers.set("Cache-Control", "no-cache");
  headers.set("Server-Timing", "home-edge;desc=hit");
  return new Response(hit.body, { headers });
}

export async function storeHomepageDocument(cache: EdgeCache, key: Request, response: Response) {
  const vary = response.headers.get("vary");
  if (
    response.status !== 200 ||
    !response.headers.get("content-type")?.includes("text/html") ||
    response.headers.has("set-cookie") ||
    /\b(?:private|no-store)\b/i.test(response.headers.get("cache-control") ?? "") ||
    vary?.split(",").some((name) => name.trim().toLowerCase() !== "accept-encoding")
  ) {
    await response.body?.cancel().catch(() => undefined);
    return;
  }
  const html = await response.text();
  if (html.length > 1_500_000 || !html.includes(SHARED_HOME_MARKER)) return;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", `public, max-age=${MAX_TTL_SECONDS}`);
  headers.delete("content-length");
  await cache.put(key, new Response(html, { headers }));
}
