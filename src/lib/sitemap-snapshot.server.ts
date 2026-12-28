import { serverEnv } from "./runtime-env.server";
import { runRequestBackground } from "./request-background.server";
import {
  createSitemapSnapshots,
  type SitemapBuild,
  type SitemapScope,
  type SitemapSnapshot,
} from "./sitemap-snapshot";

// Public sitemap XML only. The shared bucket accepts JSON up to 2 MB, so the
// XML is stored compressed inside a small JSON envelope.
const bucket = "homepage-snapshots";
const objectPath = (scope: SitemapScope) => `sitemaps/v1/${scope}.json`;
const MAX_OBJECT_BYTES = 1_900_000;

async function gzipBase64(text: string) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return Buffer.from(await new Response(stream).arrayBuffer()).toString("base64");
}
async function gunzipBase64(value: string) {
  const stream = new Blob([Buffer.from(value, "base64")])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

const shared = createSitemapSnapshots({
  async read(scope) {
    const base = serverEnv("GEM_STATE_SUPABASE_URL") || serverEnv("SUPABASE_URL");
    if (!base) throw new Error("Sitemap storage is not configured.");
    const response = await fetch(
      `${base}/storage/v1/object/public/${bucket}/${objectPath(scope)}`,
      {
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) throw new Error("Saved sitemap unavailable.");
    const saved = (await response.json()) as Omit<SitemapSnapshot, "xml"> & { gzip?: unknown };
    if (typeof saved.gzip !== "string") throw new Error("Saved sitemap unreadable.");
    const { gzip, ...rest } = saved;
    return { ...rest, xml: await gunzipBase64(gzip) };
  },
  async write(snapshot) {
    const { xml, ...rest } = snapshot;
    const body = JSON.stringify({ ...rest, gzip: await gzipBase64(xml) });
    if (body.length > MAX_OBJECT_BYTES) {
      console.error("Sitemap snapshot exceeds the storage limit and was not saved.");
      throw new Error("Sitemap snapshot too large.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.storage
      .from(bucket)
      .upload(objectPath(snapshot.scope), body, {
        contentType: "application/json",
        cacheControl: "60",
        upsert: true,
      });
    if (error) {
      console.error("Sitemap snapshot could not be saved.");
      throw new Error("Sitemap snapshot could not be saved.");
    }
  },
});

export const serveSitemap = (scope: SitemapScope, build: () => Promise<SitemapBuild>) =>
  shared.serve(scope, build, (task) => {
    void runRequestBackground(() => task);
  });

export const refreshSitemap = (scope: SitemapScope, build: () => Promise<SitemapBuild>) =>
  shared.refresh(scope, build);

/** Rebuild both public sitemap views from saved inventory. Used by cron. */
export async function refreshPublicSitemaps() {
  const { buildSitemap } = await import("@/routes/sitemap[.]xml");
  const listings = await refreshSitemap("listings", async () => {
    const response = await buildSitemap(true);
    if (response.status !== 200)
      return { stage: response.headers.get("X-Bluebird-Sitemap-Stage") ?? "build" };
    return {
      xml: await response.text(),
      urls: Number(response.headers.get("X-Bluebird-Sitemap-URLs")),
    };
  });
  const full = await refreshSitemap("full", async () => {
    const response = await buildSitemap(false);
    if (response.status !== 200)
      return { stage: response.headers.get("X-Bluebird-Sitemap-Stage") ?? "build" };
    return {
      xml: await response.text(),
      urls: Number(response.headers.get("X-Bluebird-Sitemap-URLs")),
    };
  });
  return { listings: listings?.urls ?? 0, full: full?.urls ?? 0 };
}
