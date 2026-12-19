import { createClient } from "@supabase/supabase-js";
import { withCatalogReadDeadline } from "./catalog-read-deadline";
import { serverEnv } from "./runtime-env.server";
import { normalizeAdzunaResult, type AdzunaSearch, type AdzunaResult } from "./adzuna-contract";

const empty = (status: "unavailable" | "limited"): AdzunaResult => ({ status, jobs: [], total: 0 });

/** Search landing pages use already-purchased jobs and cannot reserve calls. */
export async function cachedJobs(): Promise<AdzunaResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const jobsById = new Map<string, AdzunaResult["jobs"][number]>();
  const now = new Date().toISOString();
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    // The detail route selects the newest active copy. Keep that copy when
    // the same opening appears in several cached searches.
    const { data, error } = await withCatalogReadDeadline<{
      data: { payload: AdzunaResult }[] | null;
      error: unknown;
    }>(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Provider cache table is outside generated types.
      (supabaseAdmin as any)
        .from("adzuna_search_cache")
        .select("payload")
        .gt("expires_at", now)
        .order("expires_at", { ascending: false })
        .order("query_key")
        .range(offset, offset + pageSize - 1),
    );
    if (error) return empty("unavailable");
    for (const row of data ?? [])
      for (const job of row.payload.jobs ?? [])
        if (!jobsById.has(job.id)) jobsById.set(job.id, job);

    if ((data?.length ?? 0) < pageSize) break;
  }
  const jobs = [...jobsById.values()];
  return { status: "ok", jobs, total: jobs.length };
}

export async function searchJobs(
  input: AdzunaSearch,
  options?: { cacheOnly?: boolean },
): Promise<AdzunaResult> {
  const appId = serverEnv("ADZUNA_APP_ID");
  const appKey = serverEnv("ADZUNA_APP_KEY");
  const dbUrl = serverEnv("GEM_STATE_SUPABASE_URL") || serverEnv("SUPABASE_URL");
  const dbKey =
    serverEnv("GEM_STATE_SUPABASE_SERVICE_ROLE_KEY") || serverEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!appId || !appKey || !dbUrl || !dbKey) return empty("unavailable");
  // Untyped client is intentional: generated database types predate this migration.
  const db = createClient(dbUrl, dbKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (url, init) => {
        const headers = new Headers(init?.headers);
        if (dbKey.startsWith("sb_") && headers.get("Authorization") === `Bearer ${dbKey}`)
          headers.delete("Authorization");
        headers.set("apikey", dbKey);
        return fetch(url, { ...init, headers, signal: AbortSignal.timeout(8000) });
      },
    },
  });
  const query = {
    // 5: city normalization, salary ranges and category mapping.
    version: 5,
    category: input.category,
    employment: input.employment,
    what: input.what.toLowerCase(),
    where: input.where.toLowerCase(),
    page: input.page,
  };
  const key = JSON.stringify(query);
  try {
    if (options?.cacheOnly) {
      const { data, error } = await db
        .from("adzuna_search_cache")
        .select("payload")
        .eq("query_key", key)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      return !error && data?.payload ? (data.payload as AdzunaResult) : empty("unavailable");
    }
    const { data: reservation, error } = await db.rpc("reserve_adzuna_search", {
      p_query_key: key,
    });
    // Fail closed if the shared budget/cache is not available.
    if (error || !reservation) return empty("unavailable");
    if (reservation.cached) return reservation.payload as AdzunaResult;
    if (!reservation.allowed) return empty("limited");
    const url = new URL(`https://api.adzuna.com/v1/api/jobs/us/search/${query.page}`);
    url.search = new URLSearchParams({
      app_id: appId,
      app_key: appKey,
      what: query.what,
      where: query.where,
      results_per_page: "50",
      sort_by: "date",
      ...(query.category ? { category: query.category } : {}),
      ...(query.employment ? { [query.employment]: "1" } : {}),
      "content-type": "application/json",
    }).toString();
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) return empty(response.status === 429 ? "limited" : "unavailable");
    const result = normalizeAdzunaResult(await response.json());
    const { error: cacheError } = await db.from("adzuna_search_cache").upsert({
      query_key: key,
      payload: result,
      expires_at: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
    });
    if (cacheError) return empty("unavailable");
    return result;
  } catch {
    // Provider errors can contain the request URL, including credentials.
    // Never log or return raw upstream errors.
    return empty("unavailable");
  }
}
