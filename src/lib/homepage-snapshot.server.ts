import { filterDealerHomepageHolds } from "./dealer-inventory-controls.ts";
import { serverEnv } from "./runtime-env.server.ts";
import {
  HOME_MAX_STALE_MS,
  HOME_CACHE_LAYOUT_VERSION,
  HOME_REFRESH_MS,
  validHomepageSnapshot,
  type HomepageSnapshot,
} from "./homepage-snapshot-contract.ts";

export const HOMEPAGE_BUCKET = "homepage-snapshots";
export const HOMEPAGE_OBJECT = "v1/home.json";
const STORAGE_WRITE_TIMEOUT_MS = 8_000;
const refreshSlot = (now: number) => Math.floor(now / HOME_REFRESH_MS);
export const homepageRefreshLeaseKey = (slot = refreshSlot(Date.now())) =>
  `leases/layout-${HOME_CACHE_LAYOUT_VERSION}/${slot}.json`;
type Store = {
  read(): Promise<unknown>;
  readForRefresh(): Promise<unknown | null>;
  write(value: HomepageSnapshot): Promise<void>;
  acquire(slot: number): Promise<boolean>;
};
type Builder = (previous: HomepageSnapshot | null) => Promise<HomepageSnapshot>;

/** Fast shared reads and a distributed refresh lease. A visitor never builds
 * inventory, reserves provider calls, signs photos, or waits for a refresh. */
export function createHomepageSnapshotCache(store: Store, build: Builder, clock = Date.now) {
  let memory: HomepageSnapshot | null = null;
  let checkedAt = 0;
  let reading: Promise<HomepageSnapshot> | undefined;
  let refreshing: Promise<{ refreshed: boolean; reason?: string }> | undefined;
  const usable = (value: HomepageSnapshot | null) =>
    value &&
    Object.values(value.sections).some((s) => s && clock() - s.updatedAt <= HOME_MAX_STALE_MS);
  const fresh = (value: HomepageSnapshot | null) =>
    value?.layoutVersion === HOME_CACHE_LAYOUT_VERSION &&
    clock() - value.generatedAt < HOME_REFRESH_MS &&
    !Object.keys(value.sourceFailures ?? {}).length;
  async function read(): Promise<HomepageSnapshot> {
    if (usable(memory) && clock() - checkedAt < 30_000) return memory!;
    if (reading) return reading;
    reading = (async () => {
      try {
        const value = await store.read();
        if (!validHomepageSnapshot(value) || !usable(value))
          throw new Error("No current homepage snapshot.");
        // A CDN hit can lag a write this instance has already seen.
        if (!memory || value.generatedAt >= memory.generatedAt || !usable(memory)) memory = value;
        checkedAt = clock();
        return memory;
      } catch {
        if (usable(memory)) {
          checkedAt = clock();
          return memory!;
        }
        throw new Error("Homepage listings are temporarily unavailable. Please try again.");
      }
    })().finally(() => {
      reading = undefined;
    });
    return reading;
  }
  async function refresh(force = false) {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      if (!force && fresh(await read().catch(() => null)))
        return { refreshed: false, reason: "fresh" };
      const slot = refreshSlot(clock());
      if (!(await store.acquire(slot))) return { refreshed: false, reason: "in_progress" };
      // Public CDN and process memory are hints for the cheap no-op path.
      // A failed lookup is not evidence that the previous inventory is empty.
      const previous = await store.readForRefresh();
      if (previous !== null && !validHomepageSnapshot(previous))
        throw new Error("Previous homepage inventory could not be verified.");
      if (!force && fresh(previous)) return { refreshed: false, reason: "fresh" };
      const next = await build(previous);
      if (!validHomepageSnapshot(next) || !usable(next))
        throw new Error("No successful homepage sources; previous snapshot retained.");
      // Leave enough time for the bounded upload within this lease. A worker
      // from the previous slot must not finish after the next slot can write.
      if (refreshSlot(clock() + STORAGE_WRITE_TIMEOUT_MS) !== slot)
        return { refreshed: false, reason: "lease_elapsed" };
      await store.write(next);
      memory = next;
      checkedAt = clock();
      return { refreshed: true };
    })().finally(() => {
      refreshing = undefined;
    });
    return refreshing;
  }
  return { read, refresh };
}

async function storageClient() {
  const { createSupabaseAdminClient } = await import("@/integrations/supabase/client.server");
  return createSupabaseAdminClient(AbortSignal.timeout(STORAGE_WRITE_TIMEOUT_MS)).storage.from(
    HOMEPAGE_BUCKET,
  );
}

function parseSnapshot(body: string): unknown {
  if (body.length > 2_000_000) throw new Error("Homepage cache is too large.");
  return JSON.parse(body);
}
const shared = createHomepageSnapshotCache(
  {
    async read() {
      const base = serverEnv("GEM_STATE_SUPABASE_URL") || serverEnv("SUPABASE_URL");
      if (!base) throw new Error("Homepage cache is not configured.");
      // Public card data only. No auth header, so the storage CDN can share this
      // small response across visitors instead of hitting Postgres every time.
      const response = await fetch(
        `${base}/storage/v1/object/public/${HOMEPAGE_BUCKET}/${HOMEPAGE_OBJECT}`,
        { signal: AbortSignal.timeout(2500) },
      );
      if (!response.ok) throw new Error("Homepage cache could not be read.");
      return parseSnapshot(await response.text());
    },
    async readForRefresh() {
      const { data, error } = await (
        await storageClient()
      ).download(HOMEPAGE_OBJECT, { cacheNonce: crypto.randomUUID() }, { cache: "no-store" });
      if (error) {
        if (("code" in error && error.code === "NoSuchKey") || error.statusCode === "404")
          return null;
        throw new Error("Previous homepage inventory could not be read.");
      }
      const previous = parseSnapshot(await data.text());
      if (!validHomepageSnapshot(previous))
        throw new Error("Previous homepage inventory could not be verified.");
      return previous;
    },
    async write(value) {
      const body = JSON.stringify(value);
      if (body.length > 2_000_000) throw new Error("Homepage cache is too large.");
      const { error } = await (
        await storageClient()
      ).upload(HOMEPAGE_OBJECT, body, {
        contentType: "application/json",
        cacheControl: "60",
        upsert: true,
      });
      if (error) throw new Error("Could not save the refreshed homepage.");
    },
    async acquire(slot) {
      // Storage's unique object key is a cross-instance five-minute lease.
      // Other workers lose this insert without doing the expensive source reads.
      const { error } = await (
        await storageClient()
      ).upload(homepageRefreshLeaseKey(slot), "{}", {
        contentType: "application/json",
        upsert: false,
      });
      if (error && !/already exists|duplicate/i.test(error.message))
        throw new Error("Homepage refresh lease is unavailable.");
      return !error;
    },
  },
  async (previous) =>
    (await import("./homepage-snapshot-build.server")).buildHomepageSnapshot(previous),
);

async function readHomepageDealerHolds(): Promise<Set<string> | null> {
  try {
    const { createSupabaseAdminClient } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (createSupabaseAdminClient(AbortSignal.timeout(750)) as any)
      .rpc("homepage_dealer_hold_ids")
      .retry(false);
    if (error || !Array.isArray(data) || data.some((id) => typeof id !== "string")) return null;
    return new Set(data);
  } catch {
    return null;
  }
}

// The lead and the other homepage rows share one in-flight read, even when
// storage and Postgres are cold. An unavailable fast read falls back to the
// existing card-scoped visibility check.
let pendingVisibility: Promise<HomepageSnapshot> | undefined;

export function readHomepageSnapshot() {
  if (pendingVisibility) return pendingVisibility;
  pendingVisibility = Promise.all([shared.read(), readHomepageDealerHolds()])
    .then(([snapshot, holds]) =>
      filterDealerHomepageHolds(snapshot, async (ids) => {
        if (holds) return ids.filter((id) => holds.has(id));
        const { publicServerClient } = await import("./supabase-public.server");
        const { data, error } = await (publicServerClient() as any)
          .rpc("suppressed_dealer_listing_ids", { _ids: ids })
          .abortSignal(AbortSignal.timeout(2500))
          .retry(false);
        if (error || !Array.isArray(data)) throw new Error("Dealer visibility could not be checked.");
        return data as string[];
      }),
    )
    .finally(() => {
      pendingVisibility = undefined;
    });
  return pendingVisibility;
}
export const refreshHomepageSnapshot = (force = false) => shared.refresh(force);
