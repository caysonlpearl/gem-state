/* eslint-disable @typescript-eslint/no-explicit-any -- private migration-backed table */
import { accountDeletionPending } from "./account-deletion-access.server.ts";
import {
  requestedAlertDeliveryChange,
  standardRequestedAlertDelivery,
  type RequestedAlertDelivery,
} from "./requested-alert-delivery.ts";

export async function readRequestedAlertDelivery(
  db: any,
  userId: string,
): Promise<RequestedAlertDelivery> {
  const { data, error } = await db
    .from("requested_alert_delivery_preferences")
    .select("phone,email,frequency,time_zone,quiet_start,quiet_end,revision")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw Error("Alert delivery settings are temporarily unavailable.");
  if (!data) return standardRequestedAlertDelivery;
  return {
    phone: data.phone,
    email: data.email,
    frequency: data.frequency,
    timeZone: data.time_zone,
    quietStart: data.quiet_start,
    quietEnd: data.quiet_end,
    revision: data.revision,
  };
}

export async function saveRequestedAlertDelivery(db: any, userId: string, input: unknown) {
  const settings = requestedAlertDeliveryChange.parse(input);
  if (await accountDeletionPending(db, userId)) throw Error("This account is unavailable.");
  const row = {
    phone: settings.phone,
    email: settings.email,
    frequency: settings.frequency,
    time_zone: settings.timeZone,
    quiet_start: settings.quietStart,
    quiet_end: settings.quietEnd,
    revision: crypto.randomUUID(),
  };
  const table = db.from("requested_alert_delivery_preferences");
  const result = await (
    settings.revision
      ? table.update(row).eq("user_id", userId).eq("revision", settings.revision)
      : table.insert({ ...row, user_id: userId })
  )
    .select("revision")
    .maybeSingle();
  if (result.error || !result.data)
    throw Error("Alert delivery settings changed. Refresh My Alerts and try again.");
  return { ...settings, revision: row.revision };
}
