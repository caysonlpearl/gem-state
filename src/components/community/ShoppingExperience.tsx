import { ShoppingAlertPreferenceView } from "./ShoppingAlertPreferenceView";
import type { MarketingPreferences } from "@/lib/shopping-marketing";
import { SignupShoppingChoices } from "./SignupShoppingChoices";
export { SignupShoppingChoices } from "./SignupShoppingChoices";
import { ShoppingPrivacyDialog } from "./ShoppingPrivacyDialog";
import { ShoppingListingRowView } from "./ShoppingListingRowView";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  hasShoppingPrivacyChoice,
  clearWebShoppingHistory,
  flushShopping,
  setShoppingPrivacy,
  shoppingFetch,
  shoppingIdentityReady,
  shoppingPrivacy,
  shoppingTrack,
  signedInShopper,
  startShopping,
} from "@/lib/shopping-client";
import { SHOPPING_POLICY_VERSION, type ShoppingCard } from "@/lib/shopping-contract";
import { ListingCard } from "@/components/classifieds/ListingCard";
import { ListingPreviewRail } from "@/components/classifieds/ListingPreviewRail";
import { MarketplaceListingSection } from "@/components/classifieds/MarketplaceListingSection";
import {
  contextualHomepageForYou,
  homepageDiscoveryVisit,
  mergeHomepagePicks,
  readHomepageActivity,
  rotateHomepageDiscovery,
} from "@/lib/homepage-for-you";
import { LISTING_PREVIEW_LIMIT } from "@/lib/listing-preview";
import { HOMEPAGE_ROW_SIZE } from "@/lib/homepage-initial-payload";
import { mobileSaleItem } from "@/lib/mobile-sale-feed";
import type { ListingCardSummary } from "@/lib/listing-card-summary";
import { afterLeadPaint } from "@/lib/lead-paint-ready";

type ShoppingStatus = {
  signedIn: boolean;
  account?: { terms_version?: string; shopping_alerts?: boolean | null } | null;
  privacy?: { personalization: boolean; advertising: boolean } | null;
  advertising?: { metaPixel?: string; googleTag?: string };
};

export function ShoppingExperience() {
  const [privacyPrompt, setPrivacyPrompt] = useState<"initial" | "settings" | null>(null),
    [privacy, setPrivacy] = useState(shoppingPrivacy),
    [status, setStatus] = useState<ShoppingStatus | null>(null),
    [accepted, setAccepted] = useState(false),
    [alerts, setAlerts] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const statusRequest = useRef(0);
  const refresh = () => {
    const revision = ++statusRequest.current;
    void shoppingFetch("status")
      .then(async (result) => {
        if (revision !== statusRequest.current) return;
        if (result.signedIn && result.account?.terms_version !== SHOPPING_POLICY_VERSION) {
          try {
            const pending = JSON.parse(sessionStorage.getItem("bb.shopping.signup") ?? "null");
            if (pending && Date.now() - pending.at < 3600000) {
              await shoppingFetch("consent", {
                acceptTerms: true,
                shoppingAlerts: pending.shoppingAlerts === true,
              });
              sessionStorage.removeItem("bb.shopping.signup");
              result = await shoppingFetch("status");
            }
          } catch {
            /* The explicit account choices remain available. */
          }
        }
        if (revision !== statusRequest.current) return;
        if (shoppingIdentityReady()) {
          const hasChoice = result.signedIn ? Boolean(result.privacy) : hasShoppingPrivacyChoice();
          setPrivacyPrompt((current) => (current === "settings" ? current : hasChoice ? null : "initial"));
          setPrivacy(shoppingPrivacy());
        }
        void import("@/lib/shopping-advertising-client").then((m) => {
          if (revision !== statusRequest.current) return;
          if (
            shoppingPrivacy().advertising &&
            result.privacy?.advertising &&
            (result.advertising?.metaPixel || result.advertising?.googleTag)
          )
            m.configureShoppingAdvertising(result.advertising);
          else m.revokeShoppingAdvertising();
        });
        setStatus(result);
      })
      .catch(() => {
        if (revision !== statusRequest.current) return;
        setStatus(null);
        if (shoppingIdentityReady() && !signedInShopper() && !hasShoppingPrivacyChoice())
          setPrivacyPrompt((current) => current ?? "initial");
      });
  };
  useEffect(() => {
    const stop = startShopping();
    setPrivacy(shoppingPrivacy());
    refresh();
    const open = () => {
      setPrivacy(shoppingPrivacy());
      setPrivacyPrompt("settings");
    };
    window.addEventListener("shopping-privacy-open", open);
    window.addEventListener("shopping-account-changed", refresh);
    window.addEventListener("shopping-privacy-changed", refresh);
    return () => {
      ++statusRequest.current;
      stop();
      window.removeEventListener("shopping-privacy-open", open);
      window.removeEventListener("shopping-account-changed", refresh);
      window.removeEventListener("shopping-privacy-changed", refresh);
    };
  }, []);
  const needsTerms =
    !/^\/(terms|privacy)/.test(typeof location === "undefined" ? "" : location.pathname) &&
    status?.signedIn &&
    status.account?.terms_version !== SHOPPING_POLICY_VERSION;
  const save = async () => {
    if (!accepted) return;
    setBusy(true);
    setError("");
    try {
      await shoppingFetch("consent", { acceptTerms: true, shoppingAlerts: alerts });
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {privacyPrompt && !needsTerms && (
        <ShoppingPrivacyDialog
          initialChoices={privacy}
          initialPrompt={privacyPrompt === "initial"}
          onSave={async (choices) => {
            await setShoppingPrivacy(choices);
            setPrivacy(shoppingPrivacy());
            setPrivacyPrompt(null);
          }}
          onClearHistory={clearWebShoppingHistory}
        />
      )}
      {needsTerms && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Complete your account"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <section className="w-full max-w-md rounded-2xl bg-background p-6">
            <h2 className="mb-4 text-lg font-semibold">Complete your account</h2>
            <SignupShoppingChoices
              accepted={accepted}
              alerts={alerts}
              onAccepted={setAccepted}
              onAlerts={setAlerts}
            />
            {error && (
              <p role="alert" className="mt-3 text-sm">
                {error}
              </p>
            )}
            <button
              disabled={!accepted || busy}
              type="button"
              onClick={() => void save()}
              className="mt-5 rounded-full bg-primary px-5 py-2 text-primary-foreground disabled:opacity-50"
            >
              Continue
            </button>
          </section>
        </div>
      )}
    </>
  );
}
export function ShoppingAlertPreference() {
  const [emailPreferences, setEmailPreferences] = useState<MarketingPreferences>({});
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    void shoppingFetch("status")
      .then((r) => {
        setEnabled(r.account?.shopping_alerts === true);
        setEmailPreferences(r.account?.marketing_preferences ?? {});
        setReady(r.signedIn);
      })
      .catch(() => undefined);
  }, []);
  if (!ready) return null;
  return (
    <ShoppingAlertPreferenceView
      enabled={enabled}
      error={error}
      busy={busy}
      emailPreferences={emailPreferences}
      onEmailPreferences={async (next) => {
        if (busy) return;
        setBusy(true);
        try {
          await shoppingFetch("email-preferences", { preferences: next });
          setEmailPreferences(next);
          setError("");
        } catch {
          setError("Your email preferences could not be saved. Please retry.");
        } finally {
          setBusy(false);
        }
      }}
      onChange={async (next) => {
        if (busy) return;
        setBusy(true);
        try {
          await shoppingFetch("consent", { shoppingAlerts: next });
          setEnabled(next);
          setError("");
        } catch {
          setError("Your preference could not be saved. Please retry.");
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
function useShoppingRecommendations(scope?: "home", ready = true) {
  const [enabled, setEnabled] = useState(false),
    [revision, setRevision] = useState(0);
  const cache = useQueryClient();
  useEffect(() => {
    const update = () => {
      setEnabled(shoppingPrivacy().personalization);
      cache.removeQueries({ queryKey: ["personalized-shopping"] });
      setRevision((r) => r + 1);
    };
    update();
    window.addEventListener("shopping-privacy-changed", update);
    window.addEventListener("shopping-account-changed", update);
    return () => {
      window.removeEventListener("shopping-privacy-changed", update);
      window.removeEventListener("shopping-account-changed", update);
    };
  }, [cache]);
  const result = useQuery({
    queryKey: ["personalized-shopping", scope, enabled, revision],
    queryFn: async ({ signal }) => {
      if (scope === "home") await flushShopping();
      signal.throwIfAborted();
      return shoppingFetch("recommendations", undefined, scope ? { scope } : {}, signal);
    },
    enabled: enabled && ready,
    staleTime: scope === "home" ? 0 : 60000,
    retry: false,
  });
  useEffect(() => {
    if (!enabled || !ready) return;
    const refreshVisible = () => {
      if (document.visibilityState === "visible")
        void cache.invalidateQueries({ queryKey: ["personalized-shopping", scope] });
    };
    window.addEventListener("pageshow", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.removeEventListener("pageshow", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [cache, enabled, ready, scope]);
  return { enabled, result };
}

export function HomepageForYouRow({
  fallback,
  candidates,
  context,
}: {
  fallback: readonly ListingCardSummary[];
  candidates: readonly ListingCardSummary[];
  context: Parameters<typeof contextualHomepageForYou>[2];
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [leadReady, setLeadReady] = useState(false);
  const { enabled, result } = useShoppingRecommendations("home", leadReady);
  const [activity, setActivity] = useState<ReturnType<typeof readHomepageActivity>>();
  const [visit, setVisit] = useState(0);
  useEffect(
    () =>
      afterLeadPaint(
        rail.current?.querySelector<HTMLImageElement>('img[fetchpriority="high"]') ?? null,
        () => setLeadReady(true),
      ),
    [],
  );
  useEffect(() => {
    if (!leadReady) return;
    setVisit(homepageDiscoveryVisit());
    const update = () => setActivity(readHomepageActivity());
    update();
    window.addEventListener("shopping-privacy-changed", update);
    window.addEventListener("shopping-account-changed", update);
    window.addEventListener("pageshow", update);
    return () => {
      window.removeEventListener("shopping-privacy-changed", update);
      window.removeEventListener("shopping-account-changed", update);
      window.removeEventListener("pageshow", update);
    };
  }, [leadReady]);
  const ranked: (ListingCardSummary & {
    shoppingFeatures?: Record<string, number | string>;
    recommendationReason?: string;
  })[] =
    enabled && Array.isArray(result.data?.recommended)
      ? result.data.recommended.filter(mobileSaleItem)
      : [];
  const rankedById = new Map(ranked.map((card) => [card.id, card]));
  const hasRecentInterest = Boolean(activity?.search || activity?.views.length);
  const sharedFeed = signedInShopper() && ranked.length > 0;
  const items = sharedFeed ? mergeHomepagePicks(ranked, fallback) : contextualHomepageForYou(
    mergeHomepagePicks(
      hasRecentInterest ? ranked : rotateHomepageDiscovery(ranked, visit, 9),
      rotateHomepageDiscovery(fallback, visit),
    ),
    [...ranked, ...candidates],
    context,
    activity,
  );
  const label =
    result.data?.personalized === true || (!signedInShopper() && hasRecentInterest)
      ? "For You"
      : "Local Picks";
  if (!items.length) return null;
  return (
    <MarketplaceListingSection eyebrow="" title={label} className="mt-6 sm:mt-10" action={null}>
      <div ref={rail}>
        <ListingPreviewRail
          label={label}
          items={items.slice(0, HOMEPAGE_ROW_SIZE)}
          className="mt-3 sm:mt-5"
          onCardClick={(card, position) => {
            if (rankedById.has(card.id))
              shoppingTrack("recommendation_click", card.id, {
                placement: "recommended",
                position,
                model: result.data.model,
              });
          }}
          renderCard={(listing, position) => {
            const recommendation = rankedById.get(listing.id);
            return (
              <>
                <ListingCard
                  listing={listing}
                  priority={position === 0 && listing.id === fallback[0]?.id}
                  shoppingContext={
                    recommendation
                      ? {
                          ...recommendation.shoppingFeatures,
                          placement: "recommended",
                          position,
                          model: result.data.model,
                          source: "recommendation",
                        }
                      : undefined
                  }
                />
                {recommendation?.recommendationReason && (
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {recommendation.recommendationReason}
                  </p>
                )}
              </>
            );
          }}
        />
      </div>
    </MarketplaceListingSection>
  );
}

export function PersonalizedShopping() {
  const { enabled, result } = useShoppingRecommendations();
  if (!enabled || !result.data) return null;
  const groups: [string, ShoppingCard[]][] = [
    ["Recently viewed", result.data.recent],
    ["Continue shopping", result.data.continuing],
    ["Recommended for you", result.data.recommended],
  ];
  return (
    <div className="mt-6 space-y-6 sm:mt-8 sm:space-y-8">
      {groups.map(([title, items]) =>
        Array.isArray(items) ? (
          <ShoppingListingRowView
            key={title}
            title={title}
            items={items}
            onCardClick={(card, index) =>
              shoppingTrack("recommendation_click", card.id, {
                placement: title,
                position: index,
                model: result.data.model,
              })
            }
            renderCard={(card, index) => (
              <ListingCard
                density="mobile-compact"
                listing={card as unknown as ListingCardSummary}
                shoppingContext={{
                  placement: title,
                  position: index,
                  model: result.data.model,
                  source: "recommendation",
                  ...((card.shoppingFeatures as Record<string, number | string>) ?? {}),
                }}
              />
            )}
          />
        ) : null,
      )}
    </div>
  );
}

export function VisualSimilarShopping({ listingId }: { listingId: string }) {
  const query = useQuery({
    queryKey: ["visual-similar-shopping", listingId],
    queryFn: () => shoppingFetch("similar", undefined, { listing: listingId }),
    staleTime: 300000,
    retry: false,
  });
  if (!query.data?.cards?.length) return null;
  return (
    <ShoppingListingRowView
      className="mt-8"
      title="More like this"
      limit={LISTING_PREVIEW_LIMIT}
      items={query.data.cards as ShoppingCard[]}
      renderCard={(card, index) => (
        <ListingCard
          listing={card as unknown as ListingCardSummary}
          deferPhoto
          shoppingContext={{
            placement: "visual_similar",
            source: "siglip2",
            model: query.data.model,
            position: index,
          }}
        />
      )}
    />
  );
}
