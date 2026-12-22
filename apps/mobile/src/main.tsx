import { ComparisonProvider } from "../../../src/components/marketplace/Comparison";
import { peekNativeAuthDestination } from "./auth-destination";
import { readPublicHome, startPublicHome, type StartupHome } from "./home-startup";
import { HomeRefresh } from "./HomeRefresh";
import { finishLaunchScreen } from "./launch-screen";
import { RouteMotion, commitNativeView } from "./RouteMotion";
import {
  clearNativeScreenResources,
  prepareLeadPhoto,
  readNativeBrowse,
  readNativeDetail,
} from "./screen-resources";
import { listingIdFromParam } from "../../../src/lib/listing-url";
import { completeNativeAuthNavigation } from "./auth-destination";
import { NativeNotificationsProvider } from "./Notifications";
import type { HeaderAccountIdentity } from "../../../src/components/layout/HeaderAccountMenuView";
import { trackNativeNavigation, backWithinApp } from "./native-navigation";
import { dismissNativeOverlay } from "./native-back";
import { LocationRequestProvider } from "../../../src/components/classifieds/LocationRequest";
import { requestNearbyLocation } from "./location";
import { NativeBrowse } from "./Browse";
import { SavedSearchActions } from "./SavedSearchActions";
import { NativeSaveSearchDialog, type SaveSearchRequest } from "./SavedSearches";
import { browseApiQuery, browseFromSearchArea, browseLocation } from "./browse-state";
import { SearchAreaProvider, useSearchArea } from "./SearchArea";
import { Toaster } from "../../../src/components/ui/sonner";
import { toast } from "sonner";
import { completeAccountSignOut } from "../../../src/lib/account-session";
import { installIdentifier } from "./identity";
import { NativeAccount } from "./Account";
import { NativeMessages } from "./Messages";
import { clearConversationAttachmentMemory } from "./conversation-attachments";
/* eslint-disable react-refresh/only-export-components -- application entrypoint mounts its local screens. */
import { useEffect, useState, useRef, lazy, Suspense, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import type { MobileAdConsent } from "../../../src/lib/mobile-advertising";
import type { Session } from "@supabase/supabase-js";
import { Capacitor } from "@capacitor/core";
import { App as NativeApp } from "@capacitor/app";
import { PushNotifications } from "@capacitor/push-notifications";
import { Share } from "@capacitor/share";
import { UserCircle, ArrowLeft } from "@phosphor-icons/react";
import type { MobileListing, MobileBrowse } from "../../../src/lib/mobile-contract";
import {
  api,
  apiOrigin,
  auth,
  initialize,
  finishLogin,
  mobileLinkTarget,
  type Bootstrap,
  ApiError,
} from "./client";
import { sendMessageOnce, clearMessageRetries } from "./message-retries";
import { ListingGallery } from "../../../src/components/classifieds/ListingGallery";
import { listingPresentation } from "./listing-presentation";
import { parseLocationSearch } from "../../../src/lib/location-search";
import { ListingSourceCredits } from "./ListingSourceCredits";
import { HomeDiscovery } from "./HomeDiscovery";
import type { MobileHome } from "../../../src/lib/mobile-contract";
import { NativeHeader } from "./Header";
import { NativeNavigation } from "./Navigation";
import { SavedCardsProvider } from "./SavedCards";
import { Post } from "./Post";
import { NativeManageListing } from "./ManageListing";
import { NativeAuth } from "./Auth";
import { type MobileTabLinkProps } from "../../../src/components/layout/MobileTabBarView";
import { useListingActivity, setShoppingForeground } from "./shopping-activity";
import { ListingTile, ShoppingRows, PrivacyChoices } from "./ShopperExperience";
import {
  setShopperIdentity,
  applyShopperStatus,
  shopperStatus,
  trackShopping,
  flushShopping,
  resetShoppingSession,
  type ShopperStatus,
} from "./shopping";
import {
  configureAdvertising,
  disableAdvertising,
  setAdvertising,
  trackAdvertising,
} from "./advertising";
import "./style.css";

const NativeStorefront = lazy(() =>
  import("./Storefronts").then((m) => ({ default: m.NativeStorefront })),
);
let preparedListingDetail: typeof import("./ListingDetail").NativeListingDetail | undefined;
let listingModule: Promise<void> | undefined;
let listingModuleFailed = false;
function prepareListingModule() {
  return (listingModule ??= import("./ListingDetail")
    .then((module) => {
      preparedListingDetail = module.NativeListingDetail;
    })
    .catch((error) => {
      listingModuleFailed = true;
      throw error;
    }));
}
function NativeListingDetail(
  props: Parameters<typeof import("./ListingDetail").NativeListingDetail>[0],
) {
  if (listingModuleFailed)
    return (
      <div role="alert" className="error">
        This listing could not open.
        <button onClick={() => location.reload()}>Reopen Bluebird</button>
      </div>
    );
  if (!preparedListingDetail) throw prepareListingModule();
  const Component = preparedListingDetail;
  return <Component {...props} />;
}
const currentPath = () => location.hash.slice(1).split("?")[0] || "/";
function go(path: string) {
  window.dispatchEvent(new CustomEvent("bluebird-navigate", { detail: path }));
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Please try again.";
const money = (c: MobileListing) =>
  c.priceLabel ??
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: c.currency || "USD",
    maximumFractionDigits: c.priceCents % 100 === 0 ? 0 : 2,
  }).format(c.priceCents / 100);

function Application() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null),
    [session, setSession] = useState<Session | null>(null);
  const [path, setPath] = useState(currentPath),
    [error, setError] = useState("");
  const [routeHash, setRouteHash] = useState(() => location.hash);
  const [opening, setOpening] = useState(false);
  const viewer = useRef({ owner: session?.user.id, details: false, search: false });
  viewer.current = {
    owner: session?.user.id,
    details: bootstrap?.features.listingDetails === true,
    search: bootstrap?.features.fullSearch === true,
  };
  const routeRequest = useRef<{
    controller?: AbortController;
    sequence: number;
    index: number;
    pending?: boolean;
  }>({
    sequence: 0,
    index: history.state?.bluebirdNavigationIndex ?? 0,
  });
  const [account, setAccount] = useState<{
      account: HeaderAccountIdentity & { userId: string };
      consent: { terms_version: string | null; shopping_alerts: boolean };
      pushAvailable?: boolean;
    } | null>(null),
    [revision, setRevision] = useState(0),
    [recovery, setRecovery] = useState(false);
  const [alerts, setAlerts] = useState(false),
    [terms, setTerms] = useState(false),
    [busy, setBusy] = useState(false);
  const [advertising, setAdvertisingChoice] = useState(false);
  const [shopping, setShopping] = useState<ShopperStatus | null>(null),
    [privacyOpen, setPrivacyOpen] = useState(false);
  const learning =
    shopping?.personalization === true &&
    shopping.trackingAvailable === true &&
    (!session || (!!bootstrap && account?.consent.terms_version === bootstrap.policyVersion));
  const [searchRequest, setSearchRequest] = useState<
    (SaveSearchRequest & { owner: string; originHash: string }) | null
  >(null);
  const [pushToken, setPushToken] = useState<string | null>(null);
  const [pendingPushTap, setPendingPushTap] = useState<string | null>(null);
  const pushAvailable =
    Boolean(bootstrap?.features.push) ||
    Boolean(session && account?.account.userId === session.user.id && account.pushAvailable);
  const capturePushActions =
    Capacitor.isNativePlatform() &&
    (Capacitor.getPlatform() === "android" || (pushAvailable && Boolean(session?.user.id)));
  const signOutInFlight = useRef(false);
  const startupHome = useRef<StartupHome | null>(null);
  const [searchSuggestions, setSearchSuggestions] = useState<MobileListing[]>([]);
  useEffect(() => {
    const stopNavigation = trackNativeNavigation();
    if (
      currentPath() === "/" &&
      !location.search.includes("code=") &&
      !location.hash.includes("code=")
    )
      startupHome.current = startPublicHome();
    let alive = true,
      stop = () => {};
    initialize()
      .then(async (b) => {
        if (!alive) return;
        const advertisingReady = configureAdvertising(b.features.advertising);
        b.features.advertising = advertisingReady;
        await disableAdvertising();
        const { data } = await auth.auth.getSession();
        if (!alive) return;
        setShopperIdentity(data.session?.user.id ?? null);
        // Publish setup and the restored session together so the homepage does
        // not mount once as a guest and immediately reload as the member.
        setSession(data.session);
        setBootstrap(b);
        let priorUserId = data.session?.user.id;
        const listener = auth.auth.onAuthStateChange((event, next) => {
          if (!alive) return;
          if (next?.user.id !== priorUserId) {
            routeRequest.current.sequence++;
            routeRequest.current.controller?.abort();
            routeRequest.current.pending = false;
            clearNativeScreenResources();
            setOpening(false);
            setPath(currentPath());
            setRouteHash(location.hash);
            startupHome.current?.cancel();
            setSearchRequest(null);
            clearMessageRetries();
            clearConversationAttachmentMemory();
            setAccount(null);
            setTerms(false);
            setAlerts(false);
            void disableAdvertising();
            setShopperIdentity(next?.user.id ?? null);
            setShopping(null);
            setPrivacyOpen(false);
          }
          priorUserId = next?.user.id;
          setSession(next);
          if (event === "PASSWORD_RECOVERY") setRecovery(true);
        });
        stop = () => listener.data.subscription.unsubscribe();
        if (location.search.includes("code=") || location.hash.includes("code=")) {
          const finished = await finishLogin(location.href);
          if (alive && finished) completeNativeAuthNavigation();
        }
      })
      .catch((e) => {
        startupHome.current?.cancel();
        if (alive) setError(message(e));
      });
    let committing = false;
    const navigate = async (target: string, changeURL: boolean) => {
      const destination = target.replace(/^#/, "") || "/";
      if (!destination.startsWith("/") || destination.startsWith("//")) return;
      const targetPath = destination.split("?")[0];
      const request = routeRequest.current;
      request.controller?.abort();
      const sequence = ++request.sequence;
      if (
        changeURL &&
        ("#" + destination === location.hash || (destination === "/" && !location.hash))
      ) {
        if (targetPath === "/") window.dispatchEvent(new Event("bluebird-home"));
        request.pending = false;
        setOpening(false);
        return;
      }
      const controller = new AbortController();
      request.controller = controller;
      request.pending = true;
      const owner = viewer.current.owner;
      setOpening(true);
      try {
        if (targetPath.startsWith("/listings/") && viewer.current.details) {
          const [data] = await Promise.all([
            readNativeDetail(listingIdFromParam(targetPath.slice(10)), owner, controller.signal),
            prepareListingModule(),
          ]);
          await prepareLeadPhoto(data, controller.signal);
        } else if (targetPath === "/search" && viewer.current.search) {
          const parsed = browseLocation("#" + destination);
          if (parsed.eligible)
            await readNativeBrowse(String(browseApiQuery(parsed.params)), owner, controller.signal);
        }
      } catch {
        // The resource retains a short-lived error for the destination's real
        // Retry control. Keep the previous screen visible until this handoff.
      }
      if (!alive || controller.signal.aborted || sequence !== request.sequence) return;
      request.pending = false;
      const index = history.state?.bluebirdNavigationIndex ?? 0;
      const back = (!changeURL && index < request.index) || targetPath === "/";
      request.index = index;
      commitNativeView(() => {
        if (sequence !== request.sequence) return;
        flushSync(() => {
          if (changeURL) {
            if (targetPath === "/") window.dispatchEvent(new Event("bluebird-home"));
            const oldURL = location.href;
            history.pushState(
              { ...history.state, bluebirdNavigationIndex: index + 1 },
              "",
              "#" + destination,
            );
            request.index = index + 1;
            committing = true;
            try {
              window.dispatchEvent(
                new HashChangeEvent("hashchange", { oldURL, newURL: location.href }),
              );
            } finally {
              committing = false;
            }
          }
          setPath(targetPath);
          setRouteHash("#" + destination);
          setError("");
          setOpening(false);
        });
        window.scrollTo(0, 0);
      }, back);
    };
    const hash = () => {
      if (committing) return;
      if (currentPath() !== "/") startupHome.current?.cancel();
      void navigate(location.hash, false);
    };
    const intent = (event: Event) => {
      void navigate((event as CustomEvent<string>).detail, true);
    };
    const link = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>('a[href^="#/"]')
          : null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      event.preventDefault();
      go(anchor.getAttribute("href")!.slice(1));
    };
    window.addEventListener("hashchange", hash);
    window.addEventListener("bluebird-navigate", intent);
    document.addEventListener("click", link);
    return () => {
      alive = false;
      startupHome.current?.cancel();
      stop();
      stopNavigation();
      routeRequest.current.sequence++;
      routeRequest.current.controller?.abort();
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("bluebird-navigate", intent);
      document.removeEventListener("click", link);
    };
  }, []);
  useEffect(() => {
    if (!bootstrap) return;
    setShopperIdentity(session?.user.id ?? null);
    let alive = true;
    shopperStatus()
      .then((status) => {
        if (alive) {
          applyShopperStatus(status);
          setShopping(status);
        }
      })
      .catch(() => {
        if (alive) {
          applyShopperStatus(null);
          setShopping(null);
        }
      });
    return () => {
      alive = false;
    };
  }, [session?.user.id, bootstrap, revision]);
  useEffect(() => {
    if (!session?.user.id || !bootstrap) return;
    let alive = true;
    const path = Capacitor.isNativePlatform()
      ? `account?platform=${Capacitor.getPlatform()}`
      : "account";
    api<{
      account: HeaderAccountIdentity & { userId: string };
      consent: { terms_version: string | null; shopping_alerts: boolean };
      pushAvailable?: boolean;
    }>(path, "GET", undefined, undefined, {
      userId: session.user.id,
      installId: installIdentifier(),
    })
      .then((a) => {
        if (alive) {
          setAccount(a);
          setAlerts(
            a.consent.terms_version === bootstrap.policyVersion &&
              a.consent.shopping_alerts === true,
          );
        }
      })
      .catch((e) => {
        if (alive) setError(message(e));
      });
    return () => {
      alive = false;
    };
  }, [session?.user.id, bootstrap, revision]);
  useEffect(() => {
    if (!bootstrap || !Capacitor.isNativePlatform()) return;
    let alive = true;
    let lastActive = Date.now();
    const handlers = [
      NativeApp.addListener("appUrlOpen", async ({ url }) => {
        try {
          const target = mobileLinkTarget(url);
          if (target === "/auth/callback") {
            if (await finishLogin(url)) completeNativeAuthNavigation();
          } else if (target) go(target);
        } catch (e) {
          if (alive) setError(message(e));
        }
      }),
      NativeApp.addListener("backButton", () => {
        if (dismissNativeOverlay()) return;
        if (routeRequest.current.pending) {
          routeRequest.current.sequence++;
          routeRequest.current.controller?.abort();
          routeRequest.current.pending = false;
          setOpening(false);
          return;
        }
        if (currentPath() !== "/" && backWithinApp()) return;
        else if (currentPath() !== "/") go("/");
        else void NativeApp.exitApp();
      }),
      NativeApp.addListener("appStateChange", ({ isActive }) => {
        setShoppingForeground(isActive);
        if (isActive) {
          if (Date.now() - lastActive > 30 * 60000) resetShoppingSession();
          void auth.auth.startAutoRefresh();
          setRevision((v) => v + 1);
        } else {
          lastActive = Date.now();
          void flushShopping();
          auth.auth.stopAutoRefresh();
        }
      }),
    ];
    void NativeApp.getState()
      .then((state) => setShoppingForeground(state.isActive))
      .catch(() => undefined);
    void NativeApp.getLaunchUrl()
      .then(async (result) => {
        if (!result || !alive) return;
        const target = mobileLinkTarget(result.url);
        if (target === "/auth/callback") {
          if (await finishLogin(result.url)) completeNativeAuthNavigation();
        } else if (target) go(target);
      })
      .catch((e) => setError(message(e)));
    return () => {
      alive = false;
      for (const p of handlers) void p.then((h) => h.remove());
    };
  }, [bootstrap]);
  useEffect(() => {
    if (!bootstrap || !capturePushActions) return;
    // Android can restore a tap before an account is available. Public listings
    // can open immediately, and private routes retain their normal sign-in gate.
    const listener = PushNotifications.addListener("pushNotificationActionPerformed", (event) => {
      const target = mobileLinkTarget(String(event.notification.data?.url ?? ""));
      if (!target) return;
      go(target);
      const eventId = event.notification.data?.eventId;
      if (typeof eventId === "string") setPendingPushTap(eventId);
    });
    return () => void listener.then((handle) => handle.remove()).catch(() => undefined);
  }, [bootstrap, capturePushActions]);
  useEffect(() => {
    if (!session?.user.id || !pendingPushTap) return;
    const owner = { userId: session.user.id, installId: installIdentifier() };
    setPendingPushTap(null);
    void api("devices/tap", "POST", { eventId: pendingPushTap }, undefined, owner).catch(
      () => undefined,
    );
  }, [session?.user.id, pendingPushTap]);
  useEffect(() => {
    if (!pushAvailable || !Capacitor.isNativePlatform() || !session?.user.id) return;
    if (Capacitor.getPlatform() === "android")
      void PushNotifications.createChannel({
        id: "bluebird_updates",
        name: "Bluebird updates",
        description: "Messages and permitted shopping alerts",
        importance: 4,
        visibility: 0,
      }).catch(() => undefined);
    const platform = Capacitor.getPlatform() as "ios" | "android";
    const owner = { userId: session.user.id, installId: installIdentifier() };
    const registrations = [
      PushNotifications.addListener("pushNotificationReceived", () => setRevision((v) => v + 1)),
      PushNotifications.addListener("registration", (token) => {
        setPushToken(token.value);
        void api("devices", "PUT", { token: token.value, platform }, undefined, owner).catch((e) =>
          setError(message(e)),
        );
      }),
      PushNotifications.addListener("registrationError", () =>
        setError("Phone notifications could not be connected. You can still use Bluebird."),
      ),
    ];
    void PushNotifications.checkPermissions()
      .then((p) => {
        if (p.receive === "granted") return PushNotifications.register();
      })
      .catch(() => undefined);
    return () => {
      for (const p of registrations) void p.then((h) => h.remove());
    };
  }, [session?.user.id, pushAvailable]);
  useEffect(() => {
    if (!session?.user.id || !bootstrap?.features.advertising || !Capacitor.isNativePlatform())
      return;
    let alive = true;
    api<MobileAdConsent | null>(`advertising?platform=${Capacitor.getPlatform()}`)
      .then(async (c) => {
        if (!alive || !c) return;
        setAdvertisingChoice(c.advertising);
        await setAdvertising(c.advertising, false);
      })
      .catch(() => disableAdvertising());
    return () => {
      alive = false;
      void disableAdvertising();
    };
  }, [session?.user.id, bootstrap?.features.advertising, revision]);
  const signOut = async (scope: "local" | "global" = "local") => {
    if (signOutInFlight.current) return;
    signOutInFlight.current = true;
    const ownerId = session?.user.id;
    const actor = { userId: ownerId ?? null, installId: installIdentifier() };
    setBusy(true);
    setError("");
    try {
      await disableAdvertising();
      applyShopperStatus(null);
      setShopping(null);
      setAdvertisingChoice(false);
      if (pushToken) {
        await api("devices", "DELETE", { token: pushToken }, undefined, actor);
        await PushNotifications.unregister();
        setPushToken(null);
      }
      await completeAccountSignOut({
        auth: auth.auth,
        expectedOwnerId: ownerId,
        scope,
        revokeAll: () =>
          api("devices/all", "DELETE", undefined, undefined, actor).then(() => undefined),
      });
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith("bb-draft-")) sessionStorage.removeItem(key);
      setAccount(null);
      go("/");
    } catch (e) {
      setError(message(e));
    } finally {
      signOutInFlight.current = false;
      setBusy(false);
    }
  };
  const saveConsent = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!bootstrap) return;
    setBusy(true);
    setError("");
    try {
      await api("consent", "PUT", {
        acceptTerms: true,
        shoppingAlerts: alerts,
        version: bootstrap.policyVersion,
      });
      setTerms(false);
      setRevision((v) => v + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (session?.user.id && path === "/auth" && !recovery) completeNativeAuthNavigation();
  }, [session?.user.id, path, recovery]);
  const needsTerms =
    session && account && bootstrap && account.consent.terms_version !== bootstrap.policyVersion;
  useEffect(() => {
    if (
      error ||
      (bootstrap &&
        (needsTerms ||
          (path.startsWith("/listings/") && !bootstrap.features.listingDetails) ||
          (path !== "/" && !path.startsWith("/listings/") && path !== "/search")))
    )
      void finishLaunchScreen();
  }, [error, bootstrap, needsTerms, path]);
  return (
    <SavedCardsProvider
      userId={session?.user.id ?? null}
      revision={revision}
      accountSaved={bootstrap?.features.accountSaved === true}
      onError={setError}
    >
      <SavedSearchActions
        owner={session?.user.id}
        ready={bootstrap?.features.durableSavedSearches === true}
      >
        <ComparisonProvider
          owner={session?.user.id ?? null}
          listingHref={(item) => `#/listings/${item.id}`}
        >
          <LocationRequestProvider request={requestNearbyLocation}>
            <NativeNotificationsProvider
              key={session?.user.id ?? "guest"}
              owner={session?.user.id}
              ready={bootstrap?.features.notificationCenter === true && !needsTerms}
              revision={revision}
            >
              <Toaster
                mobileOffset={{
                  bottom: "calc(var(--bluebird-native-navigation-height, 68px) + 16px)",
                }}
              />
              <NativeSaveSearchDialog
                request={searchRequest?.owner === session?.user.id ? searchRequest : null}
                onClose={() => setSearchRequest(null)}
                onSaved={(id) => {
                  setRevision((v) => v + 1);
                  if (
                    searchRequest?.originHash === location.hash &&
                    browseLocation(location.hash).path === "/search"
                  ) {
                    const params = browseLocation(location.hash).params;
                    params.set("savedSearchId", id);
                    history.replaceState(history.state, "", "#/search?" + params);
                    window.dispatchEvent(new HashChangeEvent("hashchange"));
                  }
                }}
              />
              <PrivacyChoices
                open={privacyOpen}
                onClose={() => setPrivacyOpen(false)}
                status={shopping}
                onStatus={(status) => {
                  clearNativeScreenResources();
                  applyShopperStatus(status);
                  setShopping(status);
                  setRevision((v) => v + 1);
                }}
                userId={session?.user.id ?? null}
              />
              <div id="native-page-surface">
                <NativeHeader
                  path={path}
                  onNavigate={go}
                  suggestions={searchSuggestions}
                  owner={session?.user.id ?? null}
                  personalization={learning}
                />
                <RouteMotion path={path} />
                <div className="native-route-viewport">
                  <main id="main-content" tabIndex={-1} className="mobile-content scroll-mt-20">
                    {bootstrap && !needsTerms && (
                      <div hidden={path !== "/"}>
                        <Feed
                          key={session?.user.id ?? "guest"}
                          bootstrap={bootstrap}
                          revision={revision}
                          active={path === "/"}
                          learning={learning}
                          startupHome={startupHome.current}
                          onPublicHome={setSearchSuggestions}
                          onPersonalize={() => setPrivacyOpen(true)}
                        />
                      </div>
                    )}
                    {bootstrap && !needsTerms && (
                      <NativeBrowse
                        key={session?.user.id ?? "guest"}
                        active={path === "/search"}
                        hash={routeHash}
                        owner={session?.user.id}
                        bootstrap={bootstrap}
                        learning={learning}
                        revision={revision}
                        onNavigate={go}
                        onSave={(search, id) => {
                          if (!session) {
                            toast.error("Sign in to save this search.");
                            go("/account");
                            return;
                          }
                          if (!bootstrap.features.durableSavedSearches) {
                            toast.error(
                              "Saved-search changes are temporarily unavailable. Please try again later.",
                            );
                            return;
                          }
                          setSearchRequest({
                            search,
                            id,
                            owner: session.user.id,
                            originHash: location.hash,
                          });
                        }}
                      />
                    )}
                    {error && (
                      <div className="error" role="alert">
                        {error}
                        {!bootstrap && (
                          <button onClick={() => location.reload()}>Retry connection</button>
                        )}
                      </div>
                    )}
                    {!bootstrap ? (
                      <p role="status">Connecting to Bluebird…</p>
                    ) : needsTerms ? (
                      <form onSubmit={saveConsent} className="stack">
                        <h1>Welcome to Bluebird</h1>
                        <p>
                          Review the current terms and choose whether to receive personalized
                          shopping alerts.
                        </p>
                        <label className="check">
                          <input
                            required
                            type="checkbox"
                            checked={terms}
                            onChange={(e) => setTerms(e.target.checked)}
                          />
                          I agree to the{" "}
                          <a href={`${apiOrigin}/terms`} target="_blank" rel="noreferrer">
                            Terms of Service
                          </a>
                          .
                        </label>
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={alerts}
                            onChange={(e) => setAlerts(e.target.checked)}
                          />
                          Send me personalized shopping emails and notifications about listings,
                          recommendations, price drops, and offers.
                        </label>
                        <button className="primary" disabled={!terms || busy}>
                          Continue
                        </button>
                        <button type="button" onClick={() => void signOut()}>
                          Sign out
                        </button>
                      </form>
                    ) : recovery && session ? (
                      <NativeAuth
                        policyVersion={bootstrap.policyVersion}
                        destination={path}
                        recovery
                        onRecovered={() => setRecovery(false)}
                      />
                    ) : !session &&
                      ["/saved", "/post", "/messages", "/account", "/auth"].some((p) =>
                        path.startsWith(p),
                      ) ? (
                      <NativeAuth
                        key={path === "/auth" ? location.hash : path}
                        policyVersion={bootstrap.policyVersion}
                        destination={path === "/auth" ? peekNativeAuthDestination() : path}
                        initialMode={
                          path === "/auth" &&
                          new URLSearchParams(location.hash.split("?")[1]).get("mode") === "signup"
                            ? "signup"
                            : path === "/auth" &&
                                new URLSearchParams(location.hash.split("?")[1]).get("mode") ===
                                  "forgot"
                              ? "forgot"
                              : "signin"
                        }
                      />
                    ) : /^\/(sellers|dealers)\//.test(path) ? (
                      <Suspense
                        fallback={
                          <p role="status" className="p-5">
                            Loading storefront…
                          </p>
                        }
                      >
                        <NativeStorefront
                          key={`${session?.user.id ?? "guest"}:${path}`}
                          kind={path.startsWith("/sellers/") ? "sellers" : "dealers"}
                          slug={path.split("/")[2]}
                          owner={session?.user.id}
                          ready={bootstrap.features.storefronts === true}
                          dealerMessagesReady={bootstrap.features.durableDealerMessages === true}
                          learning={learning}
                          revision={revision}
                        />
                      </Suspense>
                    ) : path === "/" || path === "/search" ? null : path.startsWith(
                        "/listings/",
                      ) ? (
                      bootstrap.features.listingDetails ? (
                        <Suspense
                          fallback={
                            <p role="status" className="p-5 text-sm text-muted-foreground">
                              Loading listing…
                            </p>
                          }
                        >
                          <NativeListingDetail
                            key={`${session?.user.id ?? "guest"}:${path}`}
                            id={path.slice(10)}
                            owner={session?.user.id}
                            learning={learning}
                            revision={revision}
                            applicationsReady={bootstrap.features.durableApplications === true}
                            listingAlertsReady={bootstrap.features.listingAlerts === true}
                          />
                        </Suspense>
                      ) : (
                        <Listing
                          key={`${session?.user.id ?? "guest"}:${path}`}
                          id={path.slice(10)}
                          session={session}
                          learning={learning}
                          revision={revision}
                          onError={setError}
                        />
                      )
                    ) : /^\/post\/(edit|duplicate)\/[0-9a-f-]{36}$/i.test(path) ? (
                      <NativeManageListing
                        key={`${session!.user.id}:${path}`}
                        ownerId={session!.user.id}
                        listingId={path.split("/")[3]}
                        mode={path.split("/")[2] as "edit" | "duplicate"}
                        bootstrap={bootstrap}
                        onNavigate={go}
                        onChanged={() => setRevision((v) => v + 1)}
                      />
                    ) : path === "/post" || path === "/post/profile" ? (
                      <Post
                        key={`${session!.user.id}:${path}`}
                        ownerId={session!.user.id}
                        initialSetup={path === "/post/profile"}
                        bootstrap={bootstrap}
                        onSubmitted={() => setRevision((value) => value + 1)}
                      />
                    ) : path.startsWith("/messages") ? (
                      <NativeMessages
                        key={session!.user.id}
                        ownerId={session!.user.id}
                        id={path.split("/")[2]}
                        revision={revision}
                        attachmentsEnabled={bootstrap.features.conversationAttachments === true}
                        onOpen={(id) => go(`/messages/${id}`)}
                        onBrowse={() => go("/search")}
                      />
                    ) : path.startsWith("/account") ||
                      (path === "/saved" && bootstrap.features.accountSaved === true) ? (
                      <NativeAccount
                        controlsReady={bootstrap.features.accountControls === true}
                        storefrontsReady={bootstrap.features.storefronts === true}
                        listingAlertsReady={bootstrap.features.listingAlerts === true}
                        overviewReady={bootstrap.features.accountOverview === true}
                        savedReady={bootstrap.features.accountSaved === true}
                        reviewsReady={bootstrap.features.accountReviews === true}
                        listingsReady={bootstrap.features.accountListings === true}
                        managementReady={bootstrap.features.listingManagement === true}
                        key={session!.user.id}
                        ownerId={session!.user.id}
                        section={
                          ["/saved", "/account/saved"].includes(path) &&
                          bootstrap.features.accountSaved === true
                            ? "saved"
                            : path === "/account/listings"
                              ? "listings"
                              : path === "/account/reviews"
                                ? "reviews"
                                : path === "/account/settings"
                                  ? "settings"
                                  : path === "/account/notifications"
                                    ? "notifications"
                                    : path === "/account/searches"
                                      ? "searches"
                                      : ["/account", "/account/overview"].includes(path) &&
                                          bootstrap.features.accountOverview === true
                                        ? "overview"
                                        : "profile"
                        }
                        policyVersion={bootstrap.policyVersion}
                        onNavigate={go}
                        onSignOut={signOut}
                        onChanged={() => setRevision((value) => value + 1)}
                        signOutBusy={busy}
                        permissions={
                          <>
                            {" "}
                            {Capacitor.isNativePlatform() && pushAvailable && (
                              <button
                                onClick={async () => {
                                  try {
                                    const p = await PushNotifications.requestPermissions();
                                    if (p.receive === "granted") await PushNotifications.register();
                                    else
                                      setError(
                                        "Notifications are off. You can enable them in your phone settings.",
                                      );
                                  } catch (e) {
                                    setError(message(e));
                                  }
                                }}
                              >
                                Enable phone notifications
                              </button>
                            )}
                            {Capacitor.isNativePlatform() && bootstrap.features.advertising && (
                              <label className="mt-4 flex items-start gap-3 text-[12px]">
                                <input
                                  type="checkbox"
                                  checked={advertising}
                                  onChange={async (e) => {
                                    const next = e.target.checked;
                                    try {
                                      const choice = await setAdvertising(next, true);
                                      setAdvertisingChoice(
                                        choice.advertising &&
                                          (choice.platform === "android" ||
                                            choice.att === "authorized"),
                                      );
                                    } catch (error) {
                                      setAdvertisingChoice(false);
                                      setError(message(error));
                                    }
                                  }}
                                />
                                Allow advertising measurement across apps and websites
                              </label>
                            )}
                            <a href={`${apiOrigin}/terms`} target="_blank" rel="noreferrer">
                              Terms of Service
                            </a>
                            <a href="mailto:bluebirdmarketplaceid@gmail.com">Contact Bluebird</a>
                            <a
                              className="ml-4 text-[12px] text-primary underline"
                              href={`${apiOrigin}/privacy`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Privacy policy
                            </a>
                          </>
                        }
                      />
                    ) : path === "/saved" ? (
                      <Feed saved bootstrap={bootstrap} revision={revision} learning={learning} />
                    ) : (
                      <Feed bootstrap={bootstrap} revision={revision} learning={learning} />
                    )}
                  </main>
                </div>
              </div>
              {opening && (
                <div role="status" className="native-route-progress">
                  <span className="sr-only">Opening page…</span>
                </div>
              )}
              <NativeNavigation
                path={path}
                signedIn={Boolean(session)}
                owner={session?.user.id}
                account={account?.account.userId === session?.user.id ? account?.account : null}
                onSignOut={() => signOut()}
                signOutBusy={busy}
                onNavigate={go}
                onPrivacy={() => setPrivacyOpen(true)}
                renderLink={NativeTabLink}
              />
            </NativeNotificationsProvider>
          </LocationRequestProvider>
        </ComparisonProvider>
      </SavedSearchActions>
    </SavedCardsProvider>
  );
}
function NativeTabLink({ to, section, children, className }: MobileTabLinkProps) {
  const { area } = useSearchArea();
  const destination =
    to === "/browse"
      ? browseFromSearchArea(area)
      : to === "/create-listing"
        ? "/post"
        : section === "saved"
          ? "/saved"
          : section === "messages"
            ? "/messages"
            : to;
  return (
    <a
      href={`#${destination}`}
      className={className}
      onClick={(event) => {
        event.preventDefault();
        if (to === "/browse") {
          // Retapping Search preserves the shopper's current filters and sort.
          if (browseLocation(location.hash).path !== "/search") go(destination);
          document.getElementById("native-header-search")?.focus();
        } else go(destination);
      }}
    >
      {children}
    </a>
  );
}
function Feed({
  bootstrap,
  saved = false,
  revision,
  active = true,
  learning = false,
  searchMode = false,
  startupHome,
  onPublicHome,
  onPersonalize,
}: {
  bootstrap: Bootstrap;
  saved?: boolean;
  revision: number;
  active?: boolean;
  searchMode?: boolean;
  learning?: boolean;
  startupHome?: StartupHome | null;
  onPublicHome?: (cards: MobileListing[]) => void;
  onPersonalize?: () => void;
}) {
  const { area } = useSearchArea();
  const scroll = useRef(0);
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => window.scrollTo(0, scroll.current));
    const remember = () => {
      if (["/", "/search"].includes(currentPath())) scroll.current = window.scrollY;
    };
    window.addEventListener("scroll", remember, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", remember);
    };
  }, [active]);
  const [incomplete, setIncomplete] = useState(false),
    [selection, setSelection] = useState(false);
  const [category, setCategory] = useState(""),
    [group, setGroup] = useState(""),
    [sort, setSort] = useState("newest"),
    [page, setPage] = useState(1),
    [items, setItems] = useState<MobileListing[]>([]),
    [next, setNext] = useState<number | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [search, setSearch] = useState("");
  const [home, setHome] = useState<MobileHome | null>(null);
  const [refreshSequence, setRefreshSequence] = useState(0);
  const [discovery, setDiscovery] = useState(!searchMode);
  useEffect(() => {
    if (active && !saved && !loading) void finishLaunchScreen(!error);
  }, [active, saved, loading, error]);
  useEffect(() => {
    if (searchMode) setDiscovery(false);
  }, [searchMode]);
  const appliedLocation = "Idaho";
  useEffect(() => {
    const reset = () => {
      scroll.current = 0;
      if (currentPath() === "/")
        window.scrollTo({
          top: 0,
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        });
      setDiscovery(true);
      setSearch("");
      setCategory("");
      setGroup("");
      setSort("newest");
      setPage(1);
    };
    const search = (event: Event) => {
      const filters = (event as CustomEvent<{ category?: string; group?: string; sort?: string }>)
        .detail;
      setDiscovery(false);
      setSearch("");
      setCategory(filters.category ?? "");
      setGroup(filters.group ?? "");
      setSort(filters.sort ?? "newest");
      setPage(1);
    };
    window.addEventListener("bluebird-home", reset);
    return () => {
      window.removeEventListener("bluebird-home", reset);
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    if (saved || !discovery || page !== 1) setHome(null);
    const read = async () => {
      if (!saved && discovery && page === 1) {
        try {
          const result = await (startupHome?.take(controller.signal) ??
            readPublicHome(controller.signal));
          if (controller.signal.aborted) return;
          setHome(result);
          onPublicHome?.([...result.motors, ...result.recent]);
          setItems([]);
          setNext(null);
          setIncomplete(false);
          setSelection(false);
          return;
        } catch (error) {
          if (controller.signal.aborted) throw error;
        }
      }
      const filters = parseLocationSearch(appliedLocation);
      const params = new URLSearchParams({
        q: search,
        sort,
        page: String(page),
        ...(category ? { category } : {}),
        ...(group ? { group } : {}),
        ...filters,
      });
      const result = await api<MobileBrowse>(
        saved ? "saved" : `listings?${params}`,
        "GET",
        undefined,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setIncomplete(result.incomplete === true);
      setSelection(result.selection === true);
      setItems((previous) =>
        page === 1 || saved
          ? result.items
          : [...new Map([...previous, ...result.items].map((c) => [c.id, c])).values()],
      );
      setNext(result.nextPage ?? null);
    };
    void read()
      .catch((error) => {
        if (!controller.signal.aborted) setError(message(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [
    active,
    saved,
    search,
    category,
    group,
    sort,
    page,
    revision,
    discovery,
    appliedLocation,
    startupHome,
    onPublicHome,
  ]);
  return (
    <section aria-label={saved ? "Saved listings" : "Marketplace homepage"} className="mobile-home">
      {!saved && active && discovery && home && !loading && (
        <HomeRefresh
          onData={(next) => {
            setHome(next);
            onPublicHome?.([...next.motors, ...next.recent]);
            setRefreshSequence((value) => value + 1);
            setItems([]);
            setNext(null);
            setIncomplete(false);
            setSelection(false);
            setError("");
          }}
        />
      )}
      {saved ? (
        <h1 className="mt-6">Saved for later</h1>
      ) : (
        <h1 className="sr-only">Browse local listings</h1>
      )}
      {!saved && !discovery && (
        <label className="mt-5 block text-xs text-muted-foreground">
          Sort listings
          <select
            aria-label="Sort listings"
            className="filter-input mt-1"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(1);
            }}
          >
            <option value="newest">Newest</option>
            <option value="price_low">Price: low first</option>
            <option value="price_high">Price: high first</option>
            <option value="mileage_low">Lowest mileage</option>
          </select>
        </label>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
          <button onClick={() => setPage(1)}>Retry</button>
        </p>
      )}
      {incomplete && (
        <p className="muted" role="status">
          {selection
            ? "Showing a selection of listings. Search to explore more."
            : "Some sources are temporarily unavailable. Showing available cached listings."}
        </p>
      )}
      {!saved && !search && !category && sort === "newest" && (
        <ShoppingRows
          learning={learning}
          fallbackCards={home ? [...home.recent, ...home.motors] : items}
          revision={revision + refreshSequence}
          active={active}
          onPersonalize={onPersonalize}
          onOpen={(id) => go(`/listings/${id}`)}
        />
      )}
      {home && discovery && !saved ? (
        <HomeDiscovery
          home={home}
          refreshSequence={refreshSequence}
          learning={learning && active}
          onOpen={(id) => go(`/listings/${id}`)}
          onBrowse={(scope) => go(browseFromSearchArea(area, scope))}
        />
      ) : (
        <div className="listing-grid">
          {items.map((card, position) => (
            <ListingTile
              key={card.id}
              card={card}
              position={position}
              placement={saved ? "saved" : "browse"}
              density={saved ? "standard" : "compact"}
              learning={learning && active}
              onOpen={(id) => go(`/listings/${id}`)}
            />
          ))}
        </div>
      )}

      {!home && <ListingSourceCredits cards={items} showVehicleCredit={saved} />}
      {loading && !home ? (
        <p role="status">Loading listings…</p>
      ) : !items.length && !home && !error ? (
        <p>
          {saved
            ? "Save a listing to find it here."
            : "No listings match this search. Try another category or search."}
        </p>
      ) : (
        next && <button onClick={() => setPage(next)}>Load more</button>
      )}
    </section>
  );
}

function Listing({
  id,
  session,
  learning,
  revision,
  onError,
}: {
  id: string;
  learning: boolean;
  revision: number;
  session: Session | null;
  onError: (s: string) => void;
}) {
  const [card, setCard] = useState<MobileListing | null>(null),
    [error, setError] = useState(""),
    [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setCard(null);
    setError("");
    api<MobileListing>(`listings/${encodeURIComponent(id)}`, "GET", undefined, controller.signal)
      .then((card) => {
        setCard(card);
        void trackAdvertising("listing_viewed", card.categorySlug);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(message(e));
      });
    return () => controller.abort();
  }, [id]);
  useEffect(() => {
    if (!session?.user.id || !card?.canSave) return;
    let alive = true;
    api<{ saved: boolean }>(`saved-state?listingId=${encodeURIComponent(id)}`)
      .then((state) => {
        if (alive) setSaved(state.saved);
      })
      .catch((e) => {
        if (alive) onError(message(e));
      });
    return () => {
      alive = false;
    };
  }, [session?.user.id, card?.id, card?.canSave, id, onError]);
  useListingActivity(card?.id, learning);
  const act = async (work: () => Promise<unknown>) => {
    if (!session) {
      go("/account");
      return;
    }
    setBusy(true);
    try {
      await work();
    } catch (e) {
      onError(message(e));
    } finally {
      setBusy(false);
    }
  };
  if (error) return <p role="alert">{error}</p>;
  if (!card) return <p role="status">Loading listing…</p>;
  return (
    <article className="stack">
      <ListingGallery
        listing={{
          ...listingPresentation(card),
          images: card.images?.length
            ? card.images
            : card.imageUrl
              ? [{ url: card.imageUrl, alt: card.title }]
              : [],
        }}
        onPhoto={(photo) => trackShopping("photo", id, { photo })}
      />

      <div className="listing-price">{money(card)}</div>
      <h1>{card.title}</h1>
      {card.available === false && (
        <p role="status">This listing has ended. It is no longer available.</p>
      )}
      <p>
        {card.city}, {card.state}
      </p>
      <div className="actions">
        {card.canSave && (
          <button
            disabled={busy}
            onClick={() =>
              act(async () => {
                await api("saved", "POST", { listingId: id, saved: !saved });
                setSaved(!saved);
                window.dispatchEvent(new Event("bluebird-saved-changed"));
                trackShopping(saved ? "unsave" : "save", id);
                if (!saved) void trackAdvertising("listing_saved", card.categorySlug);
              })
            }
          >
            {saved ? "Remove from saved" : "Save listing"}
          </button>
        )}
        <button
          onClick={() =>
            Share.share({ title: card.title, url: `${apiOrigin}/listings/${id}` }).catch((e) =>
              onError(message(e)),
            )
          }
        >
          Share
        </button>
      </div>
      <p className="description">{card.description}</p>
      {card.source && <p className="muted">Source: {card.source}</p>}
      {card.seller && (
        <section className="stack">
          <h2>{card.seller.displayName}</h2>
          {card.seller.contactPhone && (
            <a
              onClick={() => trackShopping("contact_open", id, { method: "phone" })}
              href={`tel:${card.seller.contactPhone.replace(/[^+0-9]/g, "")}`}
            >
              Call seller
            </a>
          )}
          {card.seller.contactEmail && (
            <a
              onClick={() => trackShopping("contact_open", id, { method: "email" })}
              href={`mailto:${card.seller.contactEmail}`}
            >
              Email seller
            </a>
          )}
        </section>
      )}
      {card.canMessage && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              const result = await sendMessageOnce<{ conversationId: string }>(
                session!.user.id,
                "conversations",
                {
                  listingId: id,
                  body,
                },
              );
              trackShopping("contact", id, { method: "message" });
              void trackAdvertising("seller_contacted", card.categorySlug);
              go(`/messages/${result.conversationId}`);
            });
          }}
        >
          <label>
            Message the seller
            <textarea
              required
              maxLength={4000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Is this still available?"
            />
          </label>
          <button className="primary" disabled={busy}>
            {session ? "Send message" : "Sign in to message"}
          </button>
        </form>
      )}
      <button
        className="text-button"
        onClick={() => {
          const reason = prompt("Why are you reporting this listing?");
          if (reason) void act(() => api("reports", "POST", { listingId: id, reason }));
        }}
      >
        Report listing
      </button>
      <ShoppingRows
        similarId={id}
        learning={learning}
        revision={revision}
        onOpen={(next) => go(`/listings/${next}`)}
      />
    </article>
  );
}
// Presentation only: native safe-area/keyboard behavior differs between platforms.
document.documentElement.dataset.nativePlatform = Capacitor.getPlatform();
createRoot(document.getElementById("root")!).render(
  <SearchAreaProvider>
    <Application />
  </SearchAreaProvider>,
);
