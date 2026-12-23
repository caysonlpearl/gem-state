import type { RequestedAlertDelivery } from "../../lib/requested-alert-delivery";
import { useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getMyListingAlerts,
  saveMyRequestedAlertDelivery,
  writeMyListingAlert,
} from "../../lib/listing-alerts.functions";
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
  const writeDelivery = useServerFn(saveMyRequestedAlertDelivery);
  const saveDelivery = useCallback(
    (data: RequestedAlertDelivery) => writeDelivery({ data }),
    [writeDelivery],
  );
  const load = useCallback((id?: string) => get({ data: { listingId: id } }), [get]);
  const save = useCallback((data: ListingAlertChange) => write({ data }), [write]);
  return (
    <ListingAlertsView
      listingId={listingId}
      kind={kind}
      load={load}
      save={save}
      saveDelivery={saveDelivery}
      listingHref={(id) => `/listings/${encodeURIComponent(id)}`}
    />
  );
}
