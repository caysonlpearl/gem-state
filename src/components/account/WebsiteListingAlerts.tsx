import { useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getMyListingAlerts, writeMyListingAlert } from "../../lib/listing-alerts.functions";
import type { ListingAlert, ListingAlertChange } from "../../lib/listing-alerts-contract";
import { ListingAlertsView } from "./ListingAlertsView";

export function WebsiteListingAlerts({
  listingId,
  kind,
}: {
  listingId?: string;
  kind?: ListingAlert["kind"];
}) {
  const get = useServerFn(getMyListingAlerts);
  const write = useServerFn(writeMyListingAlert);
  const load = useCallback((id?: string) => get({ data: { listingId: id } }), [get]);
  const save = useCallback((data: ListingAlertChange) => write({ data }), [write]);
  return (
    <ListingAlertsView
      listingId={listingId}
      kind={kind}
      load={load}
      save={save}
      listingHref={(id) => `/listings/${encodeURIComponent(id)}`}
    />
  );
}
