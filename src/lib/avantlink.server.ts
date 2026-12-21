/* eslint-disable @typescript-eslint/no-explicit-any -- new provider tables predate generated types */
import {
  MERCHANDISE_SCOPES,
  merchandisePageSize,
  merchandiseSearchUrl,
  normalizeMerchandise,
  scopeKey,
  type MerchandiseScope,
} from "./avantlink-contract.ts";

type Database = any;
const bounded = (query: any) =>
  typeof query.abortSignal === "function" ? query.abortSignal(AbortSignal.timeout(8000)) : query;
async function database(): Promise<Database> {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

export async function refreshMerchandisePage(
  scope: MerchandiseScope,
  db?: Database,
  request = fetch,
) {
  db ??= await database();
  const key = scopeKey(scope);
  if (!MERCHANDISE_SCOPES.some((s) => scopeKey(s) === key))
    throw new Error("Invalid merchandise scope");
  const { data: reservation, error: reserveError } = await bounded(
    db.rpc("reserve_avantlink_merchandise_page", { p_scope_key: key }),
  );
  if (reserveError)
    return { scope: key, skipped: false, error: "Merchandise refresh is temporarily unavailable." };
  if (!reservation?.allowed)
    return { scope: key, skipped: true, reason: reservation?.reason ?? "unavailable" };
  const offset = Number(reservation.offset);
  const pageSize = merchandisePageSize(scope);
  try {
    const response = await request(merchandiseSearchUrl(scope, offset), {
      headers: {
        Accept: "application/json",
        "User-Agent": "BluebirdMarketplace/1.0 (+https://onbluebird.com)",
      },
      // workerd rejects redirect:"error"; treat any redirect as a failure instead.
      redirect: "manual",
      signal: AbortSignal.timeout(55000),
    });
    if (response.status >= 300 && response.status < 400)
      throw new Error(`provider_redirect_${response.status}`);
    if (!response.ok) throw new Error(`provider_http_${response.status}`);
    const body: unknown = await response.json();
    if (!Array.isArray(body) || body.length > pageSize)
      throw new Error(
        Array.isArray(body) ? "invalid_response_oversized" : "invalid_response_shape",
      );
    const byId = new Map(
      body
        .map((r) => normalizeMerchandise(r, scope))
        .filter((p) => p != null)
        .map((p) => [p.id, p]),
    );
    const products = [...byId.values()];
    // The provider sometimes wraps an error in a one-item JSON array with
    // HTTP 200. It is not evidence that the catalog ended or items disappeared.
    if (body.length && !products.length) throw new Error("invalid_response_products");
    const now = new Date().toISOString();
    if (products.length) {
      const { error } = await bounded(
        db.from("avantlink_merchandise").upsert(
          products.map((p) => ({
            id: p.id,
            sku: p.sku,
            scope_key: key,
            title: p.title,
            description: p.description,
            category_slug: p.categorySlug,
            price_cents: p.priceCents,
            payload: p,
            source_refreshed_at: now,
            active: true,
          })),
          { onConflict: "id" },
        ),
      );
      if (error) throw new Error("cache_write_failed");
    }
    const complete = body.length < pageSize;
    // Only a complete, successful scan can retire missing inventory. A failed
    // or truncated refresh leaves the last good records intact.
    if (complete) {
      const { error } = await bounded(
        db
          .from("avantlink_merchandise")
          .update({ active: false })
          .eq("scope_key", key)
          .lt("source_refreshed_at", reservation.generation),
      );
      if (error) throw new Error("cache_write_failed");
    }
    const { error } = await bounded(
      db
        .from("avantlink_merchandise_scopes")
        .update({
          lease_until: complete ? null : now,
          next_offset: complete ? 0 : offset + pageSize,
          ...(complete ? { completed_at: now } : {}),
          last_error: !complete && offset + pageSize >= 10000 ? "scope_limit" : null,
          received_count: Number(reservation.received ?? 0) + body.length,
          accepted_count: Number(reservation.accepted ?? 0) + products.length,
        })
        .eq("scope_key", key),
    );
    if (error) throw new Error("cache_write_failed");
    return {
      scope: key,
      skipped: false,
      received: body.length,
      accepted: products.length,
      complete,
    };
  } catch (err) {
    const reason = refreshFailureReason(err);
    console.error("[avantlink] merchandise refresh failed", key, reason);
    await bounded(
      db
        .from("avantlink_merchandise_scopes")
        .update({
          lease_until: new Date(Date.now() + 31 * 60000).toISOString(),
          last_error: `refresh_failed:${reason}`,
        })
        .eq("scope_key", key),
    );
    return {
      scope: key,
      skipped: false,
      error: "Could not refresh merchandise; cached results remain available.",
    };
  }
}

/** Refresh the oldest eligible category page, retaining cooldowns on failures. */
export async function advanceMerchandiseFeed(db?: Database) {
  db ??= await database();
  const { data, error } = await bounded(
    db
      .from("avantlink_merchandise_scopes")
      .select("scope_key,completed_at,next_offset,lease_until,generation_started_at"),
  );
  if (error) return { skipped: true, reason: "cache_unavailable" };
  const states = new Map<string, any>((data ?? []).map((r: any) => [r.scope_key, r]));
  const lastAttempt = (scope: MerchandiseScope) => {
    const state = states.get(scopeKey(scope));
    // A page or failed attempt leaves a cooldown timestamp even when the full
    // scan has never completed. Count it so large scopes cannot starve others.
    return Math.max(
      Date.parse(state?.completed_at ?? "") || 0,
      Date.parse(state?.generation_started_at ?? "") || 0,
      Date.parse(state?.lease_until ?? "") || 0,
    );
  };
  const due = MERCHANDISE_SCOPES.filter((scope) => {
    const s = states.get(scopeKey(scope));
    return (
      (!s?.lease_until || Date.parse(s.lease_until) < Date.now()) &&
      Number(s?.next_offset ?? 0) < 10000 &&
      (s?.next_offset || !s?.completed_at || Date.parse(s.completed_at) < Date.now() - 86400000)
    );
  }).sort((a, b) => lastAttempt(a) - lastAttempt(b));
  return due[0] ? refreshMerchandisePage(due[0], db) : { skipped: true, reason: "fresh" };
}

/** Pages per scheduled run. 48 runs a day cover the ~135-page catalog daily
 * while staying under the database's 200-request daily budget. */
export const MERCHANDISE_BATCH_PAGES = 4;

/** A bounded batch per existing scheduled run; reservations still enforce
 * global budgets, and a provider failure ends the run instead of spreading
 * cooldowns to other sections. */
export async function advanceMerchandiseBatch(db?: Database) {
  const started = Date.now();
  const pages: Awaited<ReturnType<typeof advanceMerchandiseFeed>>[] = [];
  for (let step = 0; step < MERCHANDISE_BATCH_PAGES; step++) {
    const result = await advanceMerchandiseFeed(db);
    pages.push(result);
    if (result.skipped || "error" in result || Date.now() - started >= 15000) break;
  }
  return { pages, completedSteps: pages.length };
}

/** Short, secret-free description of why a provider refresh failed. */
export function refreshFailureReason(err: unknown): string {
  if (err instanceof Error) {
    const name = err.name === "Error" ? "" : `${err.name}:`;
    return `${name}${err.message}`.replace(/https?:\/\/\S+/g, "[url]").slice(0, 200);
  }
  return "unknown";
}
