import { createFileRoute } from "@tanstack/react-router";

import { AccountCenter } from "@/components/account/AccountCenter";
import { ACCOUNT_SECTIONS, type AccountSection } from "@/components/account/account-sections";

// Save listings, contact sellers and arrange pickup from one account center.

export const Route = createFileRoute("/_authenticated/account")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    section?: AccountSection;
    conversation?: string | undefined;
    checkout?: "success" | "cancelled" | undefined;
    purchase?: string | undefined;
    alertListing?: string;
    alertKind?: "price" | "reminder";
  } => {
    const rawSection = typeof search["section"] === "string" ? search["section"] : "overview";
    const section = (ACCOUNT_SECTIONS as readonly string[]).includes(rawSection)
      ? (rawSection as AccountSection)
      : "overview";
    const rawConversation =
      typeof search["conversation"] === "string" ? search["conversation"] : undefined;
    const conversation = rawConversation ? rawConversation.slice(0, 80) : undefined;
    const rawCheckout = typeof search["checkout"] === "string" ? search["checkout"] : undefined;
    const checkout =
      rawCheckout === "success" || rawCheckout === "cancelled" ? rawCheckout : undefined;
    const rawPurchase = typeof search["purchase"] === "string" ? search["purchase"] : undefined;
    const purchase = rawPurchase ? rawPurchase.slice(0, 80) : undefined;
    return {
      section,
      alertListing:
        typeof search.alertListing === "string" && /^[a-z0-9_-]{1,140}$/i.test(search.alertListing)
          ? search.alertListing
          : undefined,
      alertKind:
        search.alertKind === "price" || search.alertKind === "reminder"
          ? search.alertKind
          : undefined,
      ...(conversation === undefined ? {} : { conversation }),
      ...(checkout === undefined ? {} : { checkout }),
      ...(purchase === undefined ? {} : { purchase }),
    };
  },
  head: () => ({
    meta: [
      { title: "Account center · Bluebird Marketplace" },
      {
        name: "description",
        content: "Manage your Bluebird profile, saved listings, messages, and seller tools.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  const search = Route.useSearch();
  return (
    <AccountCenter
      section={search.section ?? "overview"}
      conversationId={search.conversation}
      checkout={search.checkout}
      purchaseId={search.purchase}
      alertListing={search.alertListing}
      alertKind={search.alertKind}
    />
  );
}
