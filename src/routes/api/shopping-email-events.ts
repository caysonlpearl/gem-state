import { createFileRoute } from "@tanstack/react-router";
import { shoppingDb } from "@/lib/shopping.server";
async function handle(request: Request) {
  const { serverEnv } = await import("@/lib/runtime-env.server");
  const secret = serverEnv("RESEND_SHOPPING_WEBHOOK_SECRET");
  if (!secret) return new Response("Unavailable", { status: 503 });
  if (Number(request.headers.get("content-length") ?? 0) > 64000)
    return new Response("Too large", { status: 413 });
  const raw = await request.text();
  if (raw.length > 64000) return new Response("Too large", { status: 413 });
  const id = request.headers.get("svix-id") ?? "",
    time = request.headers.get("svix-timestamp") ?? "",
    signatures = request.headers.get("svix-signature") ?? "";
  if (!id || !/^\d+$/.test(time) || Math.abs(Date.now() / 1000 - Number(time)) > 300)
    return new Response("Unauthorized", { status: 401 });
  const { createHmac, timingSafeEqual } = await import("node:crypto");
  const expected = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64"))
    .update(`${id}.${time}.${raw}`)
    .digest();
  const valid = signatures.split(" ").some((value) => {
    const [version, signature] = value.split(",");
    if (version !== "v1" || !signature) return false;
    const provided = Buffer.from(signature, "base64");
    return provided.length === expected.length && timingSafeEqual(expected, provided);
  });
  if (!valid) return new Response("Unauthorized", { status: 401 });
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const allowed = [
    "email.sent",
    "email.delivered",
    "email.delivery_delayed",
    "email.bounced",
    "email.complained",
    "email.failed",
    "email.suppressed",
  ];
  if (!allowed.includes(event?.type) || typeof event.data?.email_id !== "string")
    return Response.json({ ok: true });
  const db = await shoppingDb();
  const tags = event.data.tags;
  const taggedId = Array.isArray(tags)
    ? tags.find((t: { name?: string } | null) => t?.name === "bluebird_shopping_id")?.value
    : tags?.bluebird_shopping_id;
  const receipt = await db.rpc("record_shopping_email_feedback", {
    _receipt_id: id,
    _kind: event.type,
    _provider_id: event.data.email_id,
    _tagged_delivery:
      typeof taggedId === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(taggedId)
        ? taggedId
        : null,
  });
  if (receipt.error) return new Response("Retry", { status: 503 });
  return Response.json({ ok: true });
}
export const Route = createFileRoute("/api/shopping-email-events")({
  server: { handlers: { POST: ({ request }) => handle(request) } },
});
