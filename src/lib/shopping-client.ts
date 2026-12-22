import { clearHomepageActivity } from "./homepage-for-you";
import { isInternalAnalyticsBrowser } from "./analytics-browser";
import { isKnownAutomatedAgent } from "./analytics-policy";
import { loadSupabase } from "@/integrations/supabase/lazy-client";
import {
  SHOPPING_POLICY_VERSION,
  SHOPPING_PRIVACY_STORAGE_KEY as PRIVACY,
  shoppingFields,
  type ShoppingEvent,
  type ShoppingPrivacy,
} from "./shopping-contract";

type ShoppingNavigator = Navigator & {
  globalPrivacyControl?: boolean;
  connection?: { effectiveType?: string; rtt?: number; downlink?: number };
};
const EVENTS = "bb.shopping.events.v1",
  SESSION = "bb.shopping.session.v1";
type AccountPrivacy = Pick<ShoppingPrivacy, "personalization" | "advertising"> & {
  history_after: string;
};
const essential = {
  personalization: false,
  advertising: false,
};
let memoryPrivacy: ShoppingPrivacy | null = null;
let accountPrivacy: AccountPrivacy | null = null;
let actor: string | null | undefined;
let privacyRequest = 0;
let flushing: Promise<void> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let memoryVisit: { id: string; at: number } | null = null;
let queue: (ShoppingEvent & { owner: string | null })[] = [];

export const shoppingIdentityReady = () => actor !== undefined;
export const signedInShopper = () => typeof actor === "string";

function browserShoppingPrivacy(): Pick<ShoppingPrivacy, "personalization" | "advertising"> {
  if (memoryPrivacy) return memoryPrivacy;
  try {
    const stored = JSON.parse(localStorage.getItem(PRIVACY) ?? "null");
    if (stored?.version === SHOPPING_POLICY_VERSION)
      return {
        personalization: stored.personalization === true,
        advertising: stored.advertising === true,
      };
  } catch {
    /* Blocked storage means essential-only. */
  }
  return essential;
}
export function shoppingPrivacy(): ShoppingPrivacy {
  const browser = browserShoppingPrivacy();
  const chosen = actor === null ? browser : accountPrivacy ?? essential;
  return {
    personalization: chosen.personalization,
    advertising:
      chosen.advertising &&
      browser.advertising &&
      !(typeof navigator !== "undefined" && (navigator as ShoppingNavigator).globalPrivacyControl),
    version: SHOPPING_POLICY_VERSION,
  };
}
export function hasShoppingPrivacyChoice() {
  if (actor) return accountPrivacy !== null;
  try {
    return Boolean(localStorage.getItem(PRIVACY));
  } catch {
    return true;
  }
}
function discardShoppingActivity() {
  clearHomepageActivity();
  queue = [];
  memoryVisit = null;
  if (timer) clearTimeout(timer);
  timer = undefined;
  try {
    localStorage.removeItem(EVENTS);
    localStorage.removeItem("pv_session_id");
    sessionStorage.removeItem("bb_visit");
    sessionStorage.removeItem(SESSION);
  } catch {
    /* No persistent history. */
  }
}
function applyAccountPrivacy(next: AccountPrivacy | null) {
  const previous = accountPrivacy;
  accountPrivacy = next;
  if (
    (previous?.personalization && !next?.personalization) ||
    (previous?.history_after && previous.history_after !== next?.history_after)
  )
    discardShoppingActivity();
  if (
    previous?.personalization !== next?.personalization ||
    previous?.advertising !== next?.advertising ||
    previous?.history_after !== next?.history_after
  ) {
    if (!next?.advertising)
      void import("./shopping-advertising-client").then((m) => m.revokeShoppingAdvertising());
    window.dispatchEvent(new Event("shopping-privacy-changed"));
  }
}
async function refreshAccountShoppingPrivacy() {
  const owner = actor;
  if (!owner) return;
  const revision = ++privacyRequest;
  try {
    const { privacy } = await shoppingFetch("privacy", undefined, {}, undefined, owner);
    if (actor === owner && revision === privacyRequest) applyAccountPrivacy(privacy ?? null);
  } catch {
    // Browsing remains public when account preferences cannot be confirmed.
    if (actor === owner && revision === privacyRequest) applyAccountPrivacy(null);
  }
}
export async function setShoppingPrivacy(value: Omit<ShoppingPrivacy, "version">) {
  const owner = actor;
  if (owner === undefined) throw Error("Please wait for your privacy choices to load.");
  if (owner) {
    ++privacyRequest;
    if (!value.personalization) applyAccountPrivacy(null);
  }
  await shoppingFetch("privacy", value, {}, undefined, owner);
  if (actor !== owner) return;
  // Ads still require this browser's choice. Account shopping consent does
  // not change the separate guest's stored personalization preference.
  memoryPrivacy = {
    ...value,
    personalization: owner ? browserShoppingPrivacy().personalization : value.personalization,
    version: SHOPPING_POLICY_VERSION,
  };
  try {
    localStorage.setItem(PRIVACY, JSON.stringify(memoryPrivacy));
  } catch {
    /* Session controls remain available even if persistence is blocked. */
  }
  if (!value.advertising)
    void import("./shopping-advertising-client").then((m) => m.revokeShoppingAdvertising());
  if (!value.personalization) discardShoppingActivity();
  if (owner) await refreshAccountShoppingPrivacy();
  window.dispatchEvent(new Event("shopping-privacy-changed"));
}
export async function clearWebShoppingHistory() {
  const owner = actor;
  if (owner === undefined) throw Error("Please wait for your account to load.");
  ++privacyRequest;
  discardShoppingActivity();
  await shoppingFetch("clear", {}, {}, undefined, owner);
  if (actor !== owner) return;
  if (owner) await refreshAccountShoppingPrivacy();
  else window.dispatchEvent(new Event("shopping-privacy-changed"));
}
export async function shoppingFetch(
  action: string,
  body?: unknown,
  params: Record<string, string> = {},
  signal?: AbortSignal,
  expectedOwner?: string | null,
) {
  const supabase = await loadSupabase();
  const { data } = await supabase.auth.getSession();
  if (
    expectedOwner !== undefined &&
    (actor !== expectedOwner || (data.session?.user.id ?? null) !== expectedOwner)
  )
    throw Error("Your account changed. Please retry.");
  const response = await fetch(
    `/api/shopping?action=${new URLSearchParams({ action, ...params }).toString().replace(/^action=/, "")}`,
    {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      cache: "no-store",
      signal,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  const result = await response.json();
  if (!response.ok)
    throw Error(result.error ?? "Shopping preferences are temporarily unavailable.");
  return result;
}
function visit() {
  try {
    const old = JSON.parse(sessionStorage.getItem(SESSION) ?? "null");
    const now = Date.now();
    const id = old && now - old.at < 30 * 60000 ? old.id : crypto.randomUUID();
    sessionStorage.setItem(SESSION, JSON.stringify({ id, at: now }));
    return id as string;
  } catch {
    const now = Date.now();
    if (!memoryVisit || now - memoryVisit.at >= 30 * 60000)
      memoryVisit = { id: crypto.randomUUID(), at: now };
    memoryVisit.at = now;
    return memoryVisit.id;
  }
}
export function shoppingTrack(
  kind: ShoppingEvent["kind"],
  listingId?: string,
  context: Record<string, unknown> = {},
  search?: Record<string, unknown>,
) {
  if (
    typeof window === "undefined" ||
    actor === undefined ||
    !(shoppingPrivacy().personalization || shoppingPrivacy().advertising) ||
    isInternalAnalyticsBrowser(window) ||
    isKnownAutomatedAgent(navigator.userAgent, navigator.webdriver === true)
  )
    return;
  const connection = (navigator as ShoppingNavigator).connection;
  const common = {
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    viewport: `${innerWidth}x${innerHeight}`,
    platform: navigator.platform,
    device: matchMedia("(pointer:coarse)").matches ? "touch" : "pointer",
    cores: Math.min(32, navigator.hardwareConcurrency || 0),
    connection: connection?.effectiveType,
    rtt: connection?.rtt,
    downlink: connection?.downlink,
    referrer: (() => {
      try {
        return new URL(document.referrer).hostname;
      } catch {
        return "";
      }
    })(),
    campaign: new URLSearchParams(location.search).get("utm_campaign") ?? "",
  };
  if (shoppingPrivacy().personalization && crypto.subtle)
    void crypto.subtle
      .digest(
        "SHA-256",
        new TextEncoder().encode(
          JSON.stringify([
            common.platform,
            common.language,
            common.timezone,
            common.cores,
            Math.round(innerWidth / 200),
          ]),
        ),
      )
      .then((bytes) => {
        const event = queue.find((e) => e.id === eventId);
        if (event)
          event.context = {
            ...event.context,
            fingerprint: [...new Uint8Array(bytes)]
              .map((v) => v.toString(16).padStart(2, "0"))
              .join(""),
          };
      })
      .catch(() => undefined);
  const eventId = crypto.randomUUID();
  queue.push({
    id: eventId,
    kind,
    at: new Date().toISOString(),
    session: visit(),
    ...(listingId ? { listingId } : {}),
    context: shoppingFields({ ...common, ...context }, true),
    search: shoppingFields(search) as ShoppingEvent["search"],
    owner: actor,
  });
  if (shoppingPrivacy().advertising)
    void import("./shopping-advertising-client").then((m) =>
      m.shoppingAdvertisingEvent(kind, eventId),
    );
  queue = queue.slice(-100);
  try {
    localStorage.setItem(EVENTS, JSON.stringify({ at: Date.now(), events: queue }));
  } catch {
    /* Delivery remains best effort. */
  }
  if (!timer)
    timer = setTimeout(() => {
      timer = undefined;
      void flushShopping();
    }, 2000);
}
export async function flushShopping() {
  if (flushing) return flushing;
  const personalization = shoppingPrivacy().personalization;
  const owner = actor;
  if (owner === undefined || !(personalization || shoppingPrivacy().advertising) || !queue.length)
    return;
  const batch = queue.filter((e) => e.owner === actor).slice(0, 50);
  if (!batch.length) return;
  flushing = (async () => {
    try {
      await shoppingFetch(
        "events",
        { personalization, events: batch.map(({ owner: _owner, ...event }) => event) },
        {},
        undefined,
        owner,
      );
      if (actor !== owner) return;
      const sent = new Set(batch.map((e) => e.id));
      queue = queue.filter((e) => !sent.has(e.id) && e.owner === actor);
      localStorage.setItem(EVENTS, JSON.stringify({ at: Date.now(), events: queue }));
    } catch {
      /* Retain ids for retry; server deduplicates. */
    } finally {
      flushing = undefined;
    }
  })();
  return flushing;
}
export function shoppingAnalytics(name: string, props: Record<string, unknown>) {
  const mapping: Record<string, ShoppingEvent["kind"]> = {
    listing_viewed: "view",
    watchlist_added: "save",
    watchlist_removed: "unsave",
    seller_contacted: "contact",
    business_action: "contact",
    buy_now_started: "cart",
  };
  if (
    name === "business_action" &&
    !["call", "text", "email", "message"].includes(String(props.method ?? props.action))
  )
    return;
  const kind = mapping[name];
  if (
    !kind ||
    typeof props.listing_id !== "string" ||
    props.ended === true ||
    props.is_internal === true
  )
    return;
  shoppingTrack(kind, props.listing_id, { method: props.method });
}
export function startShopping() {
  let active = true,
    unsubscribe = () => {};
  void loadSupabase().then(async (supabase) => {
    const { data } = await supabase.auth.getSession();
    if (!active) return;
    actor = data.session?.user.id ?? null;
    try {
      const saved = JSON.parse(localStorage.getItem(EVENTS) ?? "null");
      if (saved && Date.now() - saved.at < 2 * 3600000)
        queue = saved.events
          .filter((e: ShoppingEvent & { owner: string | null }) => e.owner === actor)
          .slice(-100);
    } catch {
      /* Corrupt/blocked optional storage. */
    }
    window.dispatchEvent(new Event("shopping-account-changed"));
    void refreshAccountShoppingPrivacy().then(flushShopping);
    const result = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null;
      if (next !== actor) {
        discardShoppingActivity();
        void import("./shopping-advertising-client").then((m) => m.revokeShoppingAdvertising());
        ++privacyRequest;
        accountPrivacy = null;
        actor = next;
        window.dispatchEvent(new Event("shopping-account-changed"));
        void refreshAccountShoppingPrivacy();
      }
    });
    unsubscribe = () => result.data.subscription.unsubscribe();
  }).catch(() => {
    if (!active || actor !== undefined) return;
    actor = null;
    window.dispatchEvent(new Event("shopping-account-changed"));
  });
  const visible = () => {
    if (document.visibilityState === "visible")
      void refreshAccountShoppingPrivacy().then(flushShopping);
  };
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("pageshow", visible);
  const interval = setInterval(() => void flushShopping(), 30000);
  return () => {
    active = false;
    unsubscribe();
    clearInterval(interval);
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("pageshow", visible);
  };
}
export function observeShoppingCard(
  element: HTMLElement,
  id: string,
  context: Record<string, unknown> = {},
) {
  if (!("IntersectionObserver" in window)) return () => {};
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let enoughVisible = false;
  let counted = false;
  const update = () => {
    if (counted || !enoughVisible || document.visibilityState !== "visible") {
      if (timeout !== undefined) clearTimeout(timeout);
      timeout = undefined;
      return;
    }
    if (timeout !== undefined) return;
    timeout = setTimeout(() => {
      timeout = undefined;
      if (!enoughVisible || document.visibilityState !== "visible") return;
      counted = true;
      shoppingTrack("impression", id, { ...context, visible: true });
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    }, 1000);
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        enoughVisible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        update();
      }
    },
    { threshold: 0.5 },
  );
  observer.observe(element);
  document.addEventListener("visibilitychange", update);
  return () => {
    if (timeout !== undefined) clearTimeout(timeout);
    observer.disconnect();
    document.removeEventListener("visibilitychange", update);
  };
}
export function trackActiveListing(id: string, onActiveTime?: (seconds: number) => void) {
  let seconds = 0,
    lastInteraction = Date.now();
  const interact = () => {
    lastInteraction = Date.now();
  };
  for (const name of ["pointerdown", "scroll", "keydown"])
    window.addEventListener(name, interact, { passive: true });
  const timer = setInterval(() => {
    if (document.visibilityState === "visible" && Date.now() - lastInteraction < 60000) {
      seconds += 15;
      onActiveTime?.(seconds);
    }
  }, 15000);
  return () => {
    clearInterval(timer);
    for (const name of ["pointerdown", "scroll", "keydown"])
      window.removeEventListener(name, interact);
    if (seconds) {
      shoppingTrack("active", id, { seconds: Math.min(seconds, 3600) });
    }
  };
}
