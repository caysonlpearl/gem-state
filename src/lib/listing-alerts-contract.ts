import { z } from "zod";
import type { RequestedAlertDelivery } from "./requested-alert-delivery.ts";

export const alertListingId = z
  .string()
  .min(1)
  .max(140)
  .regex(/^[a-z0-9][a-z0-9_-]*$/i);
export const listingAlertChange = z
  .object({
    listingId: alertListingId,
    kind: z.enum(["price", "reminder"]),
    targetCents: z.number().int().min(1).max(10_000_000_000).nullable(),
    remindAt: z.string().datetime({ offset: true }).nullable(),
    enabled: z.boolean(),
    email: z.boolean(),
    previous: z.string().uuid().nullable(),
    revision: z.string().uuid(),
  })
  .strict()
  .refine(
    (x) =>
      !x.enabled ||
      (x.kind === "price"
        ? x.targetCents !== null && x.remindAt === null
        : x.targetCents === null && x.remindAt !== null),
    "Enter a target price or reminder time.",
  );

export type ListingAlertChange = z.input<typeof listingAlertChange>;
export type ListingAlert = {
  listingId: string;
  title: string;
  kind: "price" | "reminder";
  targetCents: number | null;
  remindAt: string | null;
  enabled: boolean;
  email: boolean;
  revision: string;
  delivered: boolean;
};
export type ListingAlertScreen = {
  items: ListingAlert[];
  delivery?: RequestedAlertDelivery;
  listing: { id: string; title: string; priceCents: number } | null;
};
export type ListingAlertRead = { listingId?: string };
