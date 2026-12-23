import { z } from "zod";

const minute = z.number().int().min(0).max(1439).nullable();
export const requestedAlertDeliveryChange = z
  .object({
    phone: z.boolean(),
    email: z.boolean(),
    frequency: z.enum(["as_requested", "daily"]),
    timeZone: z
      .string()
      .min(1)
      .max(80)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat("en-US", { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, "Choose a valid time zone."),
    quietStart: minute,
    quietEnd: minute,
    revision: z.string().uuid().nullable(),
  })
  .strict()
  .refine(
    ({ quietStart, quietEnd }) =>
      (quietStart === null && quietEnd === null) ||
      (quietStart !== null && quietEnd !== null && quietStart !== quietEnd),
    "Choose different quiet hours start and end times.",
  );
export type RequestedAlertDelivery = z.infer<typeof requestedAlertDeliveryChange>;

export const standardRequestedAlertDelivery: RequestedAlertDelivery = {
  phone: true,
  email: true,
  frequency: "as_requested",
  timeZone: "America/Boise",
  quietStart: null,
  quietEnd: null,
  revision: null,
};

export function nextRequestedDelivery(
  preferences: RequestedAlertDelivery,
  channel: "phone" | "email",
  createdAt: number,
  now: number,
  isSavedSearch: boolean,
) {
  if (!preferences[channel]) return null;
  const daily = isSavedSearch && preferences.frequency === "daily";
  if (!daily && preferences.quietStart === null) return now;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: preferences.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const local = (at: number) => {
    const parts = Object.fromEntries(
      formatter.formatToParts(at).map(({ type, value }) => [type, Number(value)]),
    );
    return {
      day: Date.UTC(parts.year, parts.month - 1, parts.day),
      minute: parts.hour * 60 + parts.minute,
    };
  };

  const dailyHour = 9 * 60;
  const created = local(createdAt);
  const firstDay = created.day + (created.minute >= dailyHour ? 86_400_000 : 0);
  const { quietStart, quietEnd } = preferences;
  const allowed = (time: ReturnType<typeof local>) => {
    if (daily && (time.day < firstDay || (time.day === firstDay && time.minute < dailyHour)))
      return false;
    if (quietStart === null || quietEnd === null) return true;
    return quietStart < quietEnd
      ? time.minute < quietStart || time.minute >= quietEnd
      : time.minute >= quietEnd && time.minute < quietStart;
  };
  if (allowed(local(now))) return now;

  // Walk actual clock minutes so a quiet-hours boundary during a DST gap is
  // skipped and a repeated hour is interpreted in the shopper's time zone.
  const start = Math.floor(now / 60_000) * 60_000 + 60_000;
  for (let offset = 0; offset < 60 * 50; offset++) {
    const at = start + offset * 60_000;
    if (allowed(local(at))) return at;
  }
  return now + 86_400_000;
}
