// Cache only the canonical guest document. Browser-specific state is loaded
// after hydration, and any request with application credentials bypasses it.
const MAX_TTL_SECONDS = 30;
const MAX_SEARCH_DOCUMENTS = 12;
const MAX_SEARCH_DOCUMENT_CHARS = 450_000;
const HOME_MARKER = 'data-public-home-ready="true"';
const BROWSE_MARKER = 'data-public-browse-ready="true"';
type EdgeCache = Pick<Cache, "match" | "put">;
type SavedDocument = { body: string; headers: Headers; expiresAt: number };

export function guestDocumentKey(request: Request, hostname: string): Request | null {
  const url = new URL(request.url);
  const cookies = request.headers.get("cookie") ?? "";
  const hasApplicationCookie = cookies.split(";").some((cookie) => {
    const name = cookie.split("=", 1)[0].trim();
    return name && name !== "__cf_bm" && name !== "cf_clearance";
  });
  if (
    request.method !== "GET" ||
    url.hostname !== hostname ||
    request.headers.has("authorization") ||
    request.headers.has("range") ||
    hasApplicationCookie
  )
    return null;
  if (url.pathname === "/" && !url.search)
    return new Request(new URL("/?__bluebird_public_home=v1", url));
  if (url.pathname !== "/browse") return null;
  if (url.search && url.search !== "?allCategories=true") {
    const term = url.searchParams.get("q");
    if (
      url.searchParams.size !== 1 ||
      !term ||
      !/^[\p{L}\p{N}][\p{L}\p{N} -]{0,39}$/u.test(term) ||
      term !== term.trim()
    )
      return null;
  }
  url.searchParams.set("__bluebird_public_browse", "v1");
  return new Request(url);
}

export function edgeGuestCache(): EdgeCache | undefined {
  return (globalThis.caches as (CacheStorage & { default?: EdgeCache }) | undefined)?.default;
}

export function createGuestDocumentCache(now = Date.now) {
  // Managed hosting can expose the Cache API without retaining its entries.
  // A small separate cache keeps repeated searches from evicting navigation
  // pages. Keyword documents stay in process memory and expire within 30s.
  const localDocuments = new Map<string, SavedDocument>();
  const searchDocuments = new Map<string, SavedDocument>();

  function serve(
    key: Request,
    body: BodyInit | null,
    sourceHeaders: Headers,
    source: "worker" | "edge",
  ) {
    const headers = new Headers(sourceHeaders);
    headers.set("Cache-Control", "no-cache");
    const page = new URL(key.url).pathname === "/" ? "home" : "browse";
    headers.set("Server-Timing", `${page}-${source};desc=hit`);
    return new Response(body, { headers });
  }

  return {
    async read(cache: EdgeCache | undefined, key: Request) {
      const search = new URL(key.url).searchParams.has("q");
      const documents = search ? searchDocuments : localDocuments;
      const local = documents.get(key.url);
      if (local && local.expiresAt > now()) return serve(key, local.body, local.headers, "worker");
      if (local) documents.delete(key.url);
      if (search) return undefined;
      const hit = await cache?.match(key).catch(() => undefined);
      return hit && serve(key, hit.body, hit.headers, "edge");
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
      const url = new URL(key.url);
      const home = url.pathname === "/";
      const search = url.searchParams.has("q");
      if (body.length > (search ? MAX_SEARCH_DOCUMENT_CHARS : home ? 1_500_000 : 2_100_000)) return;
      if (!body.includes(home ? HOME_MARKER : BROWSE_MARKER)) return;
      const headers = new Headers(response.headers);
      headers.delete("content-length");
      const documents = search ? searchDocuments : localDocuments;
      documents.delete(key.url);
      documents.set(key.url, { body, headers, expiresAt: now() + MAX_TTL_SECONDS * 1000 });
      if (searchDocuments.size > MAX_SEARCH_DOCUMENTS) {
        const oldest = searchDocuments.keys().next().value;
        if (oldest) searchDocuments.delete(oldest);
      }
      if (cache && !search) {
        const cacheHeaders = new Headers(headers);
        cacheHeaders.set("Cache-Control", `public, max-age=${MAX_TTL_SECONDS}`);
        await cache.put(key, new Response(body, { headers: cacheHeaders }));
      }
    },
  };
}

export const guestDocumentCache = createGuestDocumentCache();
