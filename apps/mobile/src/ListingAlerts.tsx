import { useCallback } from "react";
import { ListingAlertsView } from "../../../src/components/account/ListingAlertsView";
import type {
  ListingAlert,
  ListingAlertChange,
  ListingAlertScreen,
} from "../../../src/lib/listing-alerts-contract";
import { api } from "./client";
import { installIdentifier } from "./identity";

export function NativeListingAlerts({
  ownerId,
  listingId,
  kind,
}: {
  ownerId: string;
  listingId?: string;
  kind?: ListingAlert["kind"];
}) {
  const load = useCallback(
    (id?: string) =>
      api<ListingAlertScreen>(
        id ? `account/listing-alerts?listing=${encodeURIComponent(id)}` : "account/listing-alerts",
        "GET",
        undefined,
        undefined,
        { userId: ownerId, installId: installIdentifier() },
      ),
    [ownerId],
  );
  const save = useCallback(
    (data: ListingAlertChange) =>
      api("account/listing-alerts", "PUT", data, undefined, {
        userId: ownerId,
        installId: installIdentifier(),
      }),
    [ownerId],
  );
  return (
    <ListingAlertsView
      listingId={listingId}
      kind={kind}
      load={load}
      save={save}
      listingHref={(id) => `#/listings/${encodeURIComponent(id)}`}
    />
  );
}
