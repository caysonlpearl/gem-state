/** A complete sitemap is reused briefly and kept as the last good copy, so a
 * slow or failed source read never turns into an error or a partial sitemap. */
export const SITEMAP_FRESH_MS = 30 * 60_000;
export const SITEMAP_MAX_STALE_MS = 12 * 60 * 60_000;

export type SitemapScope = "full" | "listings";
export type SitemapSnapshot = {
  version: 1;
  scope: SitemapScope;
  generatedAt: number;
  urls: number;
  xml: string;
};
export type SitemapBuild = { xml: string; urls: number } | { stage: string };
export type SitemapServed =
  { snapshot: SitemapSnapshot; source: "saved" | "built" | "last-good" } | { stage: string };
type Store = {
  read(scope: SitemapScope): Promise<unknown>;
  write(snapshot: SitemapSnapshot): Promise<void>;
};
type Schedule = (task: Promise<unknown>) => void;

const completeXml = (xml: unknown, urls: unknown) =>
  typeof xml === "string" &&
  xml.startsWith("<?xml") &&
  xml.trimEnd().endsWith("</urlset>") &&
  typeof urls === "number" &&
  Number.isInteger(urls) &&
  urls > 0;

export function usableSitemapSnapshot(
  value: unknown,
  scope: SitemapScope,
  now: number,
): value is SitemapSnapshot {
  const saved = value as SitemapSnapshot | null;
  return (
    !!saved &&
    saved.version === 1 &&
    saved.scope === scope &&
    Number.isFinite(saved.generatedAt) &&
    saved.generatedAt <= now &&
    now - saved.generatedAt <= SITEMAP_MAX_STALE_MS &&
    completeXml(saved.xml, saved.urls)
  );
}

export function createSitemapSnapshots(store: Store, clock: () => number = Date.now) {
  const building = new Map<SitemapScope, Promise<SitemapSnapshot | { stage: string }>>();
  async function rebuild(scope: SitemapScope, build: () => Promise<SitemapBuild>) {
    let built: SitemapBuild;
    try {
      built = await build();
    } catch {
      return { stage: "build" };
    }
    if (!("xml" in built)) return { stage: built.stage };
    if (!completeXml(built.xml, built.urls)) return { stage: "incomplete" };
    const snapshot: SitemapSnapshot = {
      version: 1,
      scope,
      generatedAt: clock(),
      urls: built.urls,
      xml: built.xml,
    };
    // A failed save keeps the earlier last-good copy; this response is still complete.
    await store.write(snapshot).catch(() => undefined);
    return snapshot;
  }
  function startBuild(scope: SitemapScope, build: () => Promise<SitemapBuild>) {
    // Simultaneous requests share one build instead of competing for the same reads.
    let task = building.get(scope);
    if (!task) {
      task = rebuild(scope, build).finally(() => building.delete(scope));
      building.set(scope, task);
    }
    return task;
  }
  async function serve(
    scope: SitemapScope,
    build: () => Promise<SitemapBuild>,
    schedule?: Schedule,
  ): Promise<SitemapServed> {
    const remote = await store.read(scope).catch(() => null);
    const saved = usableSitemapSnapshot(remote, scope, clock()) ? remote : null;
    if (saved && clock() - saved.generatedAt < SITEMAP_FRESH_MS)
      return { snapshot: saved, source: "saved" };
    const task = startBuild(scope, build);
    // A crawler should never wait on a multi-second rebuild when a complete
    // last-good copy is still inside the stale window.
    if (saved && schedule) {
      schedule(task.then(() => undefined));
      return { snapshot: saved, source: "last-good" };
    }
    const result = await task;
    if ("xml" in result) return { snapshot: result, source: "built" };
    if (saved && usableSitemapSnapshot(saved, scope, clock()))
      return { snapshot: saved, source: "last-good" };
    return { stage: result.stage };
  }
  async function refresh(scope: SitemapScope, build: () => Promise<SitemapBuild>) {
    const result = await startBuild(scope, build);
    return "xml" in result ? result : null;
  }
  return { serve, refresh };
}
