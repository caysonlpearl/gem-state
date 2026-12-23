import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { alertListingId, listingAlertChange } from "./listing-alerts-contract";
import { requestedAlertDeliveryChange } from "./requested-alert-delivery";

export const getMyListingAlerts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ listingId: alertListingId.optional() }))
  .handler(async ({ context, data }) => {
    const { readListingAlerts } = await import("./listing-alerts.server");
    const { shoppingDb } = await import("./shopping.server");
    return readListingAlerts(await shoppingDb(), context.userId, data.listingId);
  });

export const writeMyListingAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(listingAlertChange)
  .handler(async ({ context, data }) => {
    const { changeListingAlert } = await import("./listing-alerts.server");
    const { shoppingDb } = await import("./shopping.server");
    return changeListingAlert(await shoppingDb(), context.userId, data);
  });

export const saveMyRequestedAlertDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(requestedAlertDeliveryChange)
  .handler(async ({ context, data }) => {
    const { saveRequestedAlertDelivery } = await import("./requested-alert-delivery.server");
    const { shoppingDb } = await import("./shopping.server");
    return saveRequestedAlertDelivery(await shoppingDb(), context.userId, data);
  });
