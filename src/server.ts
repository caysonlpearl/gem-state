import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { registerRuntimeBindings } from "./lib/runtime-env.server";
import { handleStripeWebhook } from "./lib/stripe-marketplace.server";
import { seoHostPolicy } from "./lib/seo-policy";
import { brand } from "./config/brand";
import { withRequestBackground } from "./lib/request-background.server";
import {
  edgeGuestCache,
  guestDocumentCache,
  guestDocumentKey,
} from "./lib/guest-document-cache.server";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

const MODULE_PRELOAD = '<link rel="modulepreload"';
const MODULE_PRELOAD_LOW = '<link rel="modulepreload" fetchpriority="low"';
const MODULE_PRELOAD_TAG = /<link rel="modulepreload"[^>]*>/g;
const ASYNC_BOOTSTRAP = '<script type="module" async="" src="/assets/';
const LOW_PRIORITY_BOOTSTRAP = '<script type="module" async="" fetchpriority="low" src="/assets/';

// Home and browse already render their first screen on the server. Give CSS
// and visible content the connection before the module graph. The bootstrap
// script still loads normally and discovers its own dependencies.
function prioritizeDocumentResources(
  response: Response,
  deferModulePreloads: boolean,
  preferBrowseVisualAssets: boolean,
): Response {
  const contentType = response.headers.get("content-type") ?? "";
  if (!response.body || !contentType.includes("text/html")) return response;

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const prefixes = preferBrowseVisualAssets ? [MODULE_PRELOAD, ASYNC_BOOTSTRAP] : [MODULE_PRELOAD];
  const rewrite = (html: string) => {
    const withPreloads = deferModulePreloads
      ? html.replace(MODULE_PRELOAD_TAG, "")
      : html.replaceAll(MODULE_PRELOAD, MODULE_PRELOAD_LOW);
    return preferBrowseVisualAssets
      ? withPreloads.replaceAll(ASYNC_BOOTSTRAP, LOW_PRIORITY_BOOTSTRAP)
      : withPreloads;
  };
  let carry = "";
  const body = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        const html = carry + decoder.decode(chunk, { stream: true });
        const lastTagStart = html.lastIndexOf("<");
        const tail = lastTagStart < 0 ? "" : html.slice(lastTagStart);
        // Keep the unfinished prefix until it can be rewritten. Stream the
        // other HTML as soon as it arrives.
        if (
          tail &&
          prefixes.some(
            (prefix) => prefix.startsWith(tail) || (tail.startsWith(prefix) && !tail.includes(">")),
          )
        ) {
          carry = tail;
          if (lastTagStart > 0) {
            controller.enqueue(encoder.encode(rewrite(html.slice(0, lastTagStart))));
          }
        } else {
          carry = "";
          if (html) controller.enqueue(encoder.encode(rewrite(html)));
        }
      },
      flush(controller) {
        const html = carry + decoder.decode();
        if (html) controller.enqueue(encoder.encode(rewrite(html)));
      },
    }),
  );
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      registerRuntimeBindings(env);
      const url = new URL(request.url);
      const runtime = ctx as { waitUntil?: (task: Promise<unknown>) => void } | undefined;
      const extended = request as Request & { waitUntil?: (task: Promise<unknown>) => void };
      const background = runtime?.waitUntil?.bind(runtime) ?? extended.waitUntil?.bind(extended);
      const hostPolicy = seoHostPolicy(url);
      if (hostPolicy.redirect && ["GET", "HEAD"].includes(request.method)) {
        return Response.redirect(hostPolicy.redirect, 301);
      }
      if (url.pathname === "/api/stripe/webhook") {
        if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
        return await handleStripeWebhook(request, env);
      }
      const cacheKey = guestDocumentKey(request, brand.domain);
      const cache = cacheKey && background ? edgeGuestCache() : undefined;
      if (cacheKey) {
        const hit = await guestDocumentCache.read(cache, cacheKey);
        if (hit) return hit;
      }
      const entryStarted = performance.now();
      const handler = await getServerEntry();
      const entryMs = performance.now() - entryStarted;
      const renderStarted = performance.now();
      const response = await withRequestBackground(background, () =>
        handler.fetch(request, env, ctx),
      );
      // Hosting may attach waitUntil to the Request rather than the context.
      // Honor the same hook as homepage warming so stale landing pages also
      // refresh after their saved HTML has been served.
      if (request.method === "GET" && background)
        background(
          (async () => {
            // Let homepage reads finish first. Inventory refresh, SEO and the
            // request all draw from the same outgoing connection allowance.
            if (url.pathname === "/") {
              await refreshHomepageInventory();
              await import("./lib/seo-prewarm.server")
                .then((module) => module.prewarmSeoPages())
                .catch(() => null);
            }
            await import("./lib/seo-page-cache.server")
              .then((module) => Promise.all(module.pendingSeoPageRefreshes()))
              .catch(() => null);
          })(),
        );
      const renderMs = performance.now() - renderStarted;
      const normalized = prioritizeDocumentResources(
        await normalizeCatastrophicSsrResponse(response),
        (url.pathname === "/" || url.pathname === "/browse") &&
          !hostPolicy.preview &&
          response.status === 200,
        url.pathname === "/browse" && !hostPolicy.preview && response.status === 200,
      );
      // Numeric timings only: no queries, user IDs, headers or credentials.
      normalized.headers.append(
        "Server-Timing",
        `app-entry;dur=${entryMs.toFixed(1)}, app-render;dur=${renderMs.toFixed(1)}`,
      );
      // Preview is embedded by the editing host. Restrict framing on the
      // published marketplace without disabling the editor's preview.
      if (!hostPolicy.preview && normalized.headers.get("content-type")?.includes("text/html")) {
        if (!normalized.headers.has("content-security-policy"))
          normalized.headers.set(
            "Content-Security-Policy",
            "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
          );
        if (!normalized.headers.has("x-frame-options"))
          normalized.headers.set("X-Frame-Options", "SAMEORIGIN");
        if (!normalized.headers.has("permissions-policy"))
          normalized.headers.set(
            "Permissions-Policy",
            "geolocation=(self), camera=(self), microphone=()",
          );
      }
      if (hostPolicy.preview) normalized.headers.set("X-Robots-Tag", "noindex, nofollow");
      if (cacheKey && normalized.status === 200) {
        const save = guestDocumentCache
          .store(cache, cacheKey, normalized.clone())
          .catch(() => null);
        if (background) background(save);
        // The response clone reads alongside the outgoing stream on hosts
        // without waitUntil. A cache miss should never buffer the guest page.
      }
      return normalized;
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
  async scheduled(controller: unknown, env: unknown, ctx: unknown) {
    registerRuntimeBindings(env);
    const task = refreshHomepageInventory().then(() =>
      Promise.all([
        import("./lib/dealer-inquiry.server")
          .then((module) => module.processDealerInquiryNotifications())
          .catch(() => console.warn("Dealer notifications deferred; inquiries retained.")),
        import("./lib/seo-review-reports.server")
          .then((module) => module.refreshSeoReviewReports())
          .catch(() => null),
        import("./lib/seo-prewarm.server")
          .then((module) => module.prewarmSeoPages())
          .catch(() => null),
        import("./lib/sitemap-snapshot.server")
          .then((module) => module.refreshPublicSitemaps())
          .catch(() => console.warn("Sitemap refresh deferred; last complete copy retained.")),
        import("./lib/saved-search-worker.server").then(({ processSavedSearchAlerts }) =>
          processSavedSearchAlerts(),
        ),
        import("./lib/dealer-inventory.functions").then(
          ({ processScheduledDealerInventorySources }) => processScheduledDealerInventorySources(),
        ),
        import("./lib/editorial-store.server")
          .then(({ refreshEditorialSources }) => refreshEditorialSources())
          .catch(() => console.warn("Bluebird Local refresh deferred; stored stories retained.")),

        ...(typeof controller === "object" &&
        controller !== null &&
        (controller as { cron?: string }).cron === "0 16 * * 4"
          ? [
              import("./lib/openwebninja-listings.server").then(({ refreshOpenWebNinjaSearches }) =>
                refreshOpenWebNinjaSearches(),
              ),
              import("./lib/marketcheck.server").then(({ refreshMarketCheckSearches }) =>
                refreshMarketCheckSearches(),
              ),
            ]
          : []),
      ]),
    );
    const runtime = ctx as { waitUntil?: (promise: Promise<unknown>) => void };
    if (typeof runtime.waitUntil === "function") runtime.waitUntil(task);
    else await task;
  },
};

async function refreshHomepageInventory() {
  try {
    const { refreshHomepageSnapshot } = await import("./lib/homepage-snapshot.server");
    await refreshHomepageSnapshot();
  } catch {
    console.warn("Homepage refresh deferred; saved inventory retained.");
  }
}
