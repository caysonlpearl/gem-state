import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { alertListingId, listingAlertChange } from "./listing-alerts-contract";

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
