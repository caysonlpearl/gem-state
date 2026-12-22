import { listingPreviewCards } from "./listing-preview.ts";
import { assertAccountSession, accountDeletionPending } from "./account-deletion-access.server.ts";
import { shoppingListingInput } from "./shopping-listing-input.ts";
/* eslint-disable @typescript-eslint/no-explicit-any -- private migration-backed tables */
import {
  interests,
  rankShopping,
  balancedShoppingFeed,
  shoppingRankingVersion,
  shoppingEvent,
  SHOPPING_MODEL,
  SHOPPING_POLICY_VERSION,
  type ShoppingCard,
  type ShoppingEvent,
} from "./shopping-contract.ts";
import {
  loadShoppingSeedContexts,
  shoppingRecommendationSeeds,
  shoppingSearchCandidateScopes,
  type ShoppingSeedContext,
} from "./shopping-recommendation-context.server.ts";

export async function shoppingDb(): Promise<any> {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
export async function shoppingControls(db: any) {
  const { data, error } = await db.from("shopping_controls").select("*").eq("id", true).single();
  if (error) throw Error("Shopping personalization is temporarily unavailable.");
  return data;
}
export async function shoppingActor(request: Request, db: any) {
  const authorization = request.headers.get("authorization") ?? "";
  let user: any = null;
  if (authorization.startsWith("Bearer ")) {
    const result = await db.auth.getClaims(authorization.slice(7));
    if (result.error || !result.data?.claims?.sub) throw Error("Please sign in again.");
    await assertAccountSession(db, result.data.claims.sub, result.data.claims.session_id);
    user = { id: result.data.claims.sub };
  }
  const match = request.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)__Host-bb_shopper=([0-9a-f-]{36})(?:;|$)/i);
  const guest = match?.[1] ?? crypto.randomUUID();
  return {
    user,
    subject: user ? `u:${user.id}` : `g:${guest}`,
    cookie: `__Host-bb_shopper=${guest}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=7776000`,
  };
}
export function sameShoppingOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
export async function shoppingActivity(db: any, subject: string): Promise<ShoppingEvent[]> {
  return (await import("./shopping-activity.server.ts")).loadShoppingActivity(db, subject);
}
export async function recordShoppingActivity(
  db: any,
  actor: Awaited<ReturnType<typeof shoppingActor>>,
  inputs: unknown[],
) {
  const controls = await shoppingControls(db);
  const permission = await shoppingPermission(db, actor.subject);
  if (!controls.tracking || !permission?.personalization) return { accepted: 0 };
  if (actor.user) {
    const roles = await Promise.all(
      ["admin", "moderator"].map((role) =>
        db.rpc("has_role", { _user_id: actor.user.id, _role: role }),
      ),
    );
    if (roles.some((r) => r.error || r.data === true)) return { accepted: 0 };
  }
  // One bounded batch per caller; refuse abnormal bursts rather than growing history indefinitely.
  const recent = await db
    .from("shopping_events")
    .select("id", { count: "exact", head: true })
    .eq("subject", actor.subject)
    .gte("occurred_at", new Date(Date.now() - 60000).toISOString());
  if (recent.error || recent.count > 200) return { accepted: 0 };
  const valid = inputs
    .slice(0, 50)
    .map((e) => shoppingEvent(e))
    .filter((e): e is ShoppingEvent => Boolean(e));
  const rows = valid.map((e) => ({
    id: e.id,
    subject: actor.subject,
    user_id: actor.user?.id ?? null,
    session_id: e.session,
    kind: e.kind,
    listing_id: e.listingId ?? null,
    search: e.search ?? {},
    context: e.context ?? {},
    occurred_at: e.at,
  }));
  if (!rows.length) return { accepted: 0 };
  const { data: inserted, error } = await db
    .from("shopping_events")
    .upsert(rows, { onConflict: "id", ignoreDuplicates: true })
    .select("id");
  if (error) throw Error("Shopping activity could not be saved.");
  // Member favorites already live in watchlist/partner saves. Do not build a
  // second state from delayed analytics; it cannot observe every removal.
  if (actor.user) return { accepted: inserted?.length ?? 0 };
  for (const e of valid.filter((e) => (inserted ?? []).some((r: any) => r.id === e.id))) {
    if (e.kind === "save")
      await db
        .from("shopping_favorites")
        .upsert(
          { subject: actor.subject, listing_id: e.listingId, saved_at: e.at },
          { onConflict: "subject,listing_id" },
        );
    if (e.kind === "unsave")
      await db
        .from("shopping_favorites")
        .delete()
        .eq("subject", actor.subject)
        .eq("listing_id", e.listingId);
  }
  return { accepted: inserted?.length ?? 0 };
}
/** Public publication and moderation state, without calling listing providers. */
export async function shoppingExternalEligibility(db: any, ids: string[], homeFeed = false) {
  const allowed = new Set(ids);
  if (!ids.length) return allowed;
  const direct = ids.filter((id) => id.startsWith("dealerfeed-"));
  const [jobs, vehicles, feed] = await Promise.all([
    db
      .from("partner_job_reports")
      .select("listing_id")
      .in("listing_id", ids)
      .eq("status", "reviewed"),
    db
      .from("partner_vehicle_reports")
      .select("listing_id")
      .in("listing_id", ids)
      .eq("status", "reviewed"),
    direct.length
      ? homeFeed
        ? db.rpc("shopping_published_dealer_ids", {
            p_record_ids: direct.map((id) => id.slice("dealerfeed-".length)),
          })
        : db.rpc("read_published_dealer_inventory", {
            _dealer_slug: null,
            _record_id: null,
            _full_photos: false,
          })
      : { data: null },
  ]);
  if (jobs.error || vehicles.error || (feed.error && !homeFeed))
    throw Error("Publication status unavailable.");
  for (const row of [...(jobs.data ?? []), ...(vehicles.data ?? [])])
    allowed.delete(row.listing_id);
  if (direct.length) {
    const published = new Set<string>(
      homeFeed
        ? (Array.isArray(feed.data) && !feed.error ? feed.data : [])
        : (feed.data?.vehicles ?? []).map((r: any) => `dealerfeed-${r.id}`),
    );
    for (const id of direct) if (!published.has(id)) allowed.delete(id);
  }
  return allowed;
}
export async function shoppingRecommendations(
  db: any,
  subject: string,
  options: {
    eligible?: (card: ShoppingCard) => boolean;
    categories?: string[];
    limit?: number;
    homeFeed?: boolean;
  } = {},
) {
  const [controls, permission] = await Promise.all([
    shoppingControls(db),
    shoppingPermission(db, subject),
  ]);
  if (!permission?.personalization || !controls.recommendations)
    return { recent: [], continuing: [], recommended: [], model: controls.model_version, personalized: false };
  const historyAfter = permission.history_after;
  if (typeof historyAfter !== "string" || !Number.isFinite(Date.parse(historyAfter)))
    throw Error("Privacy preferences unavailable.");
  const baseline = shoppingRankingVersion(controls.model_version);
  const [allActivity, inventory, experiment] = await Promise.all([
    shoppingActivity(db, subject),
    (options.categories
      ? db.from("shopping_inventory").select("card,content_hash").in("category", options.categories)
      : db.from("shopping_inventory").select("card,content_hash")
    )
      .gt("valid_until", new Date().toISOString())
      .order("first_seen_at", { ascending: false })
      .limit(200),
    shoppingHoldout(db, subject),
  ]);
  if (inventory.error) throw Error("Recommendations could not be loaded.");
  const holdout = experiment;
  // The home comparison group gets the existing personalized rules. Everyone
  // with eligible history can use the feed under the same privacy choices.
  const useHistory = options.homeFeed || !holdout;
  const structuredIntent = options.homeFeed === true && !holdout;
  const model = structuredIntent ? `${baseline}:for-you-v1` : baseline;
  const contexts = new Map<string, ShoppingSeedContext>();
  const rememberContext = (card: ShoppingCard) => {
    const mode = (card.home as { mode?: unknown } | null)?.mode ?? null;
    if (
      typeof card.categorySlug === "string" &&
      /^[a-z0-9-]{1,80}$/.test(card.categorySlug) &&
      (mode === null || (typeof mode === "string" && mode.length <= 40))
    )
      contexts.set(card.id, { category: card.categorySlug, mode });
  };
  const inventoryCards = new Map<string, ShoppingCard>();
  for (const { card } of inventory.data ?? []) {
    inventoryCards.set(card.id, card);
    rememberContext(card);
  }
  let activity = allActivity;
  if (options.eligible) {
    // Store clients cannot learn from or seed recommendations with restricted
    // website inventory. Resolve references from our own projection only.
    const ids: string[] = [];
    const permitted = new Set<string>();
    for (const id of new Set(allActivity.flatMap((e) => (e.listingId ? [e.listingId] : [])))) {
      const card = inventoryCards.get(id);
      if (!card) ids.push(id);
      else if (options.eligible(card)) permitted.add(id);
    }
    for (let offset = 0; offset < ids.length; offset += 200) {
      const rows = await db
        .from("shopping_inventory")
        .select("listing_id,card")
        .in("listing_id", ids.slice(offset, offset + 200));
      if (rows.error) throw Error("Recommendation references unavailable.");
      for (const row of rows.data ?? [])
        if (options.eligible(row.card)) {
          permitted.add(row.listing_id);
          rememberContext(row.card);
        }
    }
    activity = allActivity.filter((e) =>
      e.listingId
        ? permitted.has(e.listingId)
        : !e.search?.category ||
          options.eligible!({
            id: "search",
            title: "",
            categorySlug: String(e.search.category),
            priceCents: 0,
            createdAt: "",
          }),
    );
  }
  const profile = interests(activity);
  // Native catalog checks and the latest public pool already supply most
  // contexts. Read minimal metadata only for references absent from those reads.
  if (useHistory) {
    const missing = [...profile.values()]
      .filter((i) => !i.dismissed && i.score > 0 && !contexts.has(i.listingId))
      .map((i) => i.listingId);
    for (const [id, context] of await loadShoppingSeedContexts(db, missing))
      contexts.set(id, context);
  }
  const seedIds = useHistory ? shoppingRecommendationSeeds(profile, contexts) : [];
  // History rows use their own chronology/continuation rules, independent of
  // the eight visual seeds and the latest 200 public inventory rows.
  const recentIds = [
    ...new Set(
      activity
        .filter(
          (e) =>
            e.kind === "view" &&
            e.listingId &&
            Date.parse(e.at ?? "") >= Date.now() - 30 * 86400000 &&
            !profile.get(e.listingId)?.dismissed &&
            !profile.get(e.listingId)?.purchased,
        )
        .sort((a, b) => Date.parse(b.at ?? "") - Date.parse(a.at ?? ""))
        .map((e) => e.listingId!),
    ),
  ];
  const continuingIds = [...profile.values()]
    .filter((i) => !i.dismissed && !i.purchased && (i.favorite || i.recentSessions.size >= 2))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((i) => i.listingId);
  const referenceIds = [...new Set([...seedIds, ...recentIds.slice(0, 8), ...continuingIds])];
  // The newest global page can be entirely unrelated to a shopper's interests.
  // Reserve a bounded cache-only candidate pool for each seeded category/intent,
  // including installations whose background vectors are not available yet.
  const scopes = [
    ...new Map(
      seedIds.flatMap((id) => {
        const context = contexts.get(id);
        return context
          ? [[JSON.stringify([context.category, context.mode]), context] as const]
          : [];
      }),
    ).values(),
  ];
  const candidateScopes = [
    ...new Map(
      [
        ...scopes.map((context) => ({ ...context, words: [] as string[] })),
        ...(useHistory ? shoppingSearchCandidateScopes(activity) : []),
      ].map((context) => [
        JSON.stringify([context.category, context.mode, [...context.words].sort()]),
        context,
      ]),
    ).values(),
  ];
  async function readCategories() {
    const categoryRows: any[] = [];
    const candidateDeadline = AbortSignal.timeout(6000);
    for (let offset = 0; offset < candidateScopes.length; offset += 4) {
      const results = await Promise.all(
        candidateScopes.slice(offset, offset + 4).map(async (context) => {
          let query = db
            .from("shopping_inventory")
            .select("card,content_hash,valid_until")
            .gt("valid_until", new Date().toISOString());
          if (context.category) query = query.eq("category", context.category);
          for (const word of context.words) query = query.ilike("card->>title", `%${word}%`);
          if (context.mode !== null) query = query.eq("card->home->>mode", context.mode);
          return query
            .order("first_seen_at", { ascending: false })
            .limit(80)
            .abortSignal(candidateDeadline)
            .retry(false);
        }),
      );
      categoryRows.push(
        ...results.flatMap((result) =>
          !result.error && Array.isArray(result.data) ? result.data : [],
        ),
      );
      if (candidateDeadline.aborted) break;
    }
    return categoryRows;
  }
  const [references, visualRows, categoryRows] = await Promise.all([
    referenceIds.length
      ? db
          .from("shopping_inventory")
          .select("card,content_hash,valid_until")
          .in("listing_id", referenceIds)
      : { data: [] },
    seedIds.length
      ? db.rpc("shopping_visual_candidates", { seed_ids: seedIds })
      : { data: [] },
    readCategories(),
  ]);
  if (references.error) throw Error("Recommendation references unavailable.");
  const visual = visualRows.error ? [] : visualRows.data ?? [];
  // Preserve which candidate pools supplied each result, even when a listing
  // appears in several pools. The mask uses fresh=1, scoped=2, history=4, visual=8.
  const pools = [
    inventory.data ?? [],
    categoryRows,
    (references.data ?? []).filter((r: any) => Date.parse(r.valid_until) > Date.now()),
    visual,
  ];
  const current = new Map<string, ShoppingCard>();
  const retrieval = new Map<string, number>();
  for (const [index, pool] of pools.entries()) {
    for (const { card } of pool) {
      if (options.eligible && !options.eligible(card)) continue;
      current.set(card.id, card);
      retrieval.set(card.id, (retrieval.get(card.id) ?? 0) | (1 << index));
    }
  }
  // SQL eligibility applies to vector candidates. Native references receive the same current-state gate.
  const nativeIds = [...current.keys()].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (nativeIds.length) {
    const live = await db
      .from("asks")
      .select("id,products!inner(status)")
      .in("id", nativeIds)
      .eq("status", "active")
      .eq("is_demo", false)
      .not("approved_at", "is", null)
      .gt("expires_at", new Date().toISOString())
      .eq("products.status", "published");
    if (live.error) throw Error("Listing eligibility unavailable.");
    const ids = new Set(live.data.map((r: any) => r.id));
    for (const id of nativeIds) if (!ids.has(id)) current.delete(id);
  }
  const cards = [
    ...new Map(
      [
        ...current.values(),
        ...(references.data ?? [])
          .filter((r: any) => !options.eligible || options.eligible(r.card))
          .map((r: any) => r.card as ShoppingCard),
      ].map((c) => [c.id, c]),
    ).values(),
  ];
  // Apply the display limit after current-state filtering so an older eligible
  // view already in the public pool can replace a removed recent listing.
  const recent = recentIds.flatMap((id) => (current.has(id) ? [current.get(id)!] : [])).slice(0, 8);
  const continuing = [...profile.values()]
    .filter((x) => !x.dismissed && !x.purchased && (x.favorite || x.recentSessions.size >= 2))
    .sort((a, b) => b.score - a.score)
    .flatMap((x) => (current.has(x.listingId) ? [current.get(x.listingId)!] : []))
    .slice(0, 8);
  const similarities = new Map<string, number>(
    visual.map((r: any) => [`${r.seed_id}:${r.listing_id}`, r.similarity]),
  );
  const ranked = !useHistory
    ? []
    : rankShopping(
        cards,
        activity,
        new Map(),
        Date.now(),
        controls.model?.weights,
        similarities,
        structuredIntent,
      ).filter(
        (r) =>
          Number.isFinite(r.score) &&
          current.has(r.card.id) &&
          !recent.some((c) => c.id === r.card.id),
      );
  const recommended: ShoppingCard[] = balancedShoppingFeed(
    ranked,
    activity,
    Date.now(),
    options.limit,
  ).map((row) => ({
    ...row.card,
    ...(row.reason ? { recommendationReason: row.reason } : {}),
    shoppingFeatures: { ...row.features, rank_retrieval: retrieval.get(row.card.id) ?? 0 },
  }));
  const allowed = await shoppingExternalEligibility(
    db,
    [...new Set([...recent, ...continuing, ...recommended].map((c) => c.id))],
    options.homeFeed,
  );
  const latestPermission = await shoppingPermission(db, subject);
  if (!latestPermission?.personalization || latestPermission.history_after !== historyAfter)
    return { recent: [], continuing: [], recommended: [], model, holdout, personalized: false };
  const available = recommended.filter((c) => allowed.has(c.id));
  return {
    recent: recent.filter((c) => allowed.has(c.id)),
    continuing: continuing.filter((c) => allowed.has(c.id)),
    recommended: available,
    personalized: available.some((c) => typeof c.recommendationReason === "string"),
    model,
    holdout,
  };
}
export async function updateShoppingConsent(
  db: any,
  actor: Awaited<ReturnType<typeof shoppingActor>>,
  input: any,
) {
  if (!actor.user) throw Error("Please sign in to update account preferences.");
  const { error } = await db.rpc("set_shopping_account", {
    member_id: actor.user.id,
    accept_terms: input.acceptTerms === true,
    alerts: typeof input.shoppingAlerts === "boolean" ? input.shoppingAlerts : null,
    policy: SHOPPING_POLICY_VERSION,
  });
  if (error) throw Error("Your preferences could not be saved.");
  return { ok: true };
}
export async function shoppingPermission(db: any, subject: string) {
  if (subject.startsWith("u:") && (await accountDeletionPending(db, subject.slice(2)))) return null;
  const r = await db
    .from("shopping_privacy")
    .select("personalization,advertising,history_after")
    .eq("subject", subject)
    .maybeSingle();
  if (r.error) throw Error("Privacy preferences unavailable.");
  return r.data;
}
export async function shoppingHoldout(db: any, subject: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(subject)),
  );
  const holdout = bytes[0] % 10 === 0;
  const r = await db
    .from("shopping_experiments")
    .upsert({ subject, holdout }, { onConflict: "subject", ignoreDuplicates: true });
  if (r.error) throw Error("Comparison assignment unavailable.");
  return holdout;
}
export async function handleShoppingRequest(request: Request) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    Vary: "Cookie, Authorization",
    "Content-Type": "application/json",
  });
  if (request.method !== "GET" && !sameShoppingOrigin(request))
    return new Response("Forbidden", { status: 403, headers });
  try {
    const db = await shoppingDb(),
      actor = await shoppingActor(request, db);
    const action = new URL(request.url).searchParams.get("action") ?? "status";
    if (request.method === "GET") {
      if (action === "privacy") {
        return Response.json({ privacy: await shoppingPermission(db, actor.subject) }, { headers });
      }
      if (action === "similar") {
        if (!(await shoppingControls(db)).recommendations)
          return Response.json({ cards: [] }, { headers });
        const id = new URL(request.url).searchParams.get("listing") ?? "";
        if (!/^[a-z0-9][a-z0-9._:-]{0,199}$/i.test(id))
          return Response.json({ cards: [] }, { headers });
        const r = await db.rpc("shopping_visual_candidates", { seed_ids: [id] });
        if (r.error) throw Error("Similar listings unavailable.");
        const allowed = await shoppingExternalEligibility(
          db,
          (r.data ?? []).map((r: any) => r.listing_id),
        );
        return Response.json(
          {
            cards: listingPreviewCards(
              (r.data ?? [])
                .filter((r: any) => r.listing_id !== id && allowed.has(r.listing_id))
                .map((r: any) => r.card as ShoppingCard),
              [id],
            ),
            model: SHOPPING_MODEL,
          },
          { headers },
        );
      }
      if (action === "recommendations") {
        const scope = new URL(request.url).searchParams.get("scope");
        return Response.json(
          await shoppingRecommendations(
            db,
            actor.subject,
            scope === "home"
              ? {
                  ...(await import("./mobile-shopping.ts")).homeRecommendationScope,
                  limit: (await import("./listing-preview.ts")).LISTING_PREVIEW_LIMIT,
                  homeFeed: true,
                }
              : undefined,
          ),
          { headers },
        );
      }
      const account = actor.user
        ? await db
            .from("shopping_accounts")
            .select("terms_version,shopping_alerts,marketing_preferences")
            .eq("user_id", actor.user.id)
            .maybeSingle()
        : { data: null };
      if ("error" in account && account.error) throw Error("Account preferences unavailable.");
      return Response.json(
        {
          account: account.data,
          signedIn: Boolean(actor.user),
          privacy: await shoppingPermission(db, actor.subject),
          advertising: (await shoppingControls(db)).advertising
            ? (await import("./shopping-advertising.server")).shoppingAdvertisingConfig()
            : {},
          version: SHOPPING_POLICY_VERSION,
        },
        { headers },
      );
    }
    if (Number(request.headers.get("content-length") ?? 0) > 64000)
      return new Response("Too large", { status: 413, headers });
    const raw = await request.text();
    if (raw.length > 64000) return new Response("Too large", { status: 413, headers });
    const body = JSON.parse(raw);
    if (Array.isArray(body.events))
      for (const event of body.events) {
        event.context = {
          ...event.context,
          country: (request as any).cf?.country,
          region: (request as any).cf?.regionCode,
        };
      }
    if (action === "consent")
      return Response.json(await updateShoppingConsent(db, actor, body), { headers });
    if (action === "email-preferences") {
      if (!actor.user) return new Response("Please sign in.", { status: 401, headers });
      const preferences = body.preferences;
      const allowed = ["dailySearches", "prices", "searches", "followups", "discovery"];
      if (
        !preferences ||
        typeof preferences !== "object" ||
        Array.isArray(preferences) ||
        Object.entries(preferences).some(
          ([key, value]) => !allowed.includes(key) || typeof value !== "boolean",
        )
      )
        return new Response("Invalid email preferences.", { status: 400, headers });
      const result = await db.rpc("set_shopping_marketing_preferences", {
        member_id: actor.user.id,
        preferences,
      });
      if (result.error) throw Error("Email preferences could not be saved.");
      return Response.json({ ok: true }, { headers });
    }
    if (action === "clear") {
      const { error } = await db.rpc("clear_shopping_history", { subject_key: actor.subject });
      if (error) throw Error("History could not be cleared.");
      return Response.json({ ok: true }, { headers });
    }
    if (action === "privacy") {
      const result = await db.rpc("set_shopping_privacy", {
        subject_key: actor.subject,
        member_id: actor.user?.id ?? null,
        personalize: body.personalization === true,
        advertise: body.advertising === true && request.headers.get("sec-gpc") !== "1",
        policy: SHOPPING_POLICY_VERSION,
      });
      if (result.error) throw Error("Privacy choices could not be saved.");
      headers.append("Set-Cookie", actor.cookie);
      return Response.json({ ok: true }, { headers });
    }
    await (
      await import("./shopping-advertising.server")
    ).queueShoppingAdvertising(db, actor, Array.isArray(body.events) ? body.events : [], request);
    if (body.personalization !== true) return Response.json({ accepted: 0 }, { headers });
    headers.append("Set-Cookie", actor.cookie);
    return Response.json(
      await recordShoppingActivity(db, actor, Array.isArray(body.events) ? body.events : []),
      { headers },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Shopping is temporarily unavailable." },
      { status: 503, headers },
    );
  }
}
export async function queueShopping(db: any, row: any) {
  const { error } = await db
    .from("shopping_queue")
    .upsert(row, { onConflict: "user_id,listing_id,event_key", ignoreDuplicates: true });
  if (error) throw Error("Shopping alert could not be queued.");
}
export async function syncShoppingInventory(db: any) {
  const startedAt = Date.now();
  const { readHomepageSnapshot } = await import("./homepage-snapshot.server");
  const { HOME_MAX_STALE_MS } = await import("./homepage-snapshot-contract");
  const snapshot = await (
      await import("./homepage-snapshot-build.server")
    ).buildHomepageSnapshot(await readHomepageSnapshot(), undefined, true),
    now = Date.now();
  const expiry = new Map<string, number>();
  const cards = new Map<string, ShoppingCard>();
  const failedSources = Object.keys(snapshot.sourceFailures ?? {});
  for (const [source, section] of Object.entries(snapshot.sections)) {
    if (failedSources.includes(source)) continue;
    if (!section || now - section.updatedAt > HOME_MAX_STALE_MS) continue;
    for (const card of section.cards) {
      cards.set(card.id, card as unknown as ShoppingCard);
      expiry.set(
        card.id,
        Math.min(
          section.updatedAt + HOME_MAX_STALE_MS,
          card.externalHome?.cacheExpiresAt
            ? Date.parse(card.externalHome.cacheExpiresAt)
            : Infinity,
        ),
      );
    }
  }
  const oldRows: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await db
      .from("shopping_inventory")
      .select("listing_id,price_cents,content_hash")
      .order("listing_id")
      .range(offset, offset + 999);
    if (page.error) throw Error("Inventory history unavailable.");
    oldRows.push(...page.data);
    if (page.data.length < 1000) break;
  }
  const prior = new Map(oldRows.map((r) => [r.listing_id, r]));
  // Missing candidates lose recommendation eligibility; disappearance is never a sale.
  const absent = failedSources.length
    ? []
    : oldRows.filter((r) => !cards.has(r.listing_id)).map((r) => r.listing_id);
  for (let i = 0; i < absent.length; i += 200) {
    const r = await db
      .from("shopping_inventory")
      .update({ valid_until: new Date(now).toISOString() })
      .in("listing_id", absent.slice(i, i + 200));
    if (r.error) throw Error("Inventory expiry could not be saved.");
  }
  const updates = await Promise.all(
    [...cards.values()].map(async (card) => {
      const old = prior.get(card.id),
        priceChanged = old && old.price_cents !== card.priceCents;
      const hash = await contentHash(shoppingListingInput(card).identity);
      const row: any = {
        listing_id: card.id,
        card,
        category: card.categorySlug,
        price_cents: card.priceCents,
        content_hash: hash,
        last_seen_at: new Date(now).toISOString(),
        valid_until: new Date(expiry.get(card.id)!).toISOString(),
      };
      if (priceChanged) {
        row.previous_price_cents = old.price_cents;
        row.price_version = crypto.randomUUID();
        row.price_changed_at = new Date(now).toISOString();
      }
      return row;
    }),
  );
  // Separate changed-price updates: omitted price history must remain intact.
  for (const changed of [false, true]) {
    const pool = updates.filter((r) => Boolean(r.price_version) === changed);
    for (let offset = 0; offset < pool.length; offset += 200) {
      const result = await db
        .from("shopping_inventory")
        .upsert(pool.slice(offset, offset + 200), { onConflict: "listing_id" });
      if (result.error) throw Error("Inventory projection could not be saved.");
    }
  }
  const controls = await shoppingControls(db);
  const saved = await db
    .from("shopping_controls")
    .update({
      model: {
        ...controls.model,
        catalogStatus: {
          at: new Date().toISOString(),
          sourceFailures: failedSources,
          sourceStatus: snapshot.sourceFailures ?? {},
          observed: cards.size,
          elapsedMs: Date.now() - startedAt,
        },
      },
    })
    .eq("id", true);
  if (saved.error) throw Error("Catalog status unavailable.");
  if (!failedSources.length)
    await db
      .from("shopping_controls")
      .update({ catalog_ready_at: new Date().toISOString() })
      .eq("id", true)
      .is("catalog_ready_at", null);
  return cards.size;
}
export async function contentHash(text: string) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
