/* eslint-disable @typescript-eslint/no-explicit-any -- outbox tables predate generated types */
import { sendTemplateEmail } from "./email-templates/send-email";
import { runRequestBackground } from "./request-background.server";

const OUTBOX = "marketplace_message_email_outbox";
const BATCH_SIZE = 3;
const BATCH_BUDGET_MS = 25_000;
type Delivery = { message_id: string; attempts: number; lease_token: string };
const deadline = () => AbortSignal.timeout(5_000);

async function database() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
}

async function deliver(db: any, id: string) {
  const { data: message, error: messageError } = await db
    .from("conversation_messages")
    .select("id,conversation_id,sender_id,body,managed_seller_id,source_inquiry_id")
    .eq("id", id)
    .abortSignal(deadline())
    .retry(false)
    .maybeSingle();
  if (messageError) throw new Error("Message record unavailable.");
  if (!message || message.source_inquiry_id) return "skipped";

  const [thread, block] = await Promise.all([
    db
      .from("conversations")
      .select("buyer_id,seller_id,dealer_context_title,asks(products(name))")
      .eq("id", message.conversation_id)
      .abortSignal(deadline())
      .retry(false)
      .maybeSingle(),
    db
      .from("conversation_participants")
      .select("user_id")
      .eq("conversation_id", message.conversation_id)
      .not("blocked_at", "is", null)
      .limit(1)
      .abortSignal(deadline())
      .retry(false),
  ]);
  if (thread.error || block.error) throw new Error("Conversation permissions unavailable.");
  const conversation = thread.data;
  if (!conversation || block.data?.length) return "skipped";
  const recipientId =
    message.sender_id === conversation.buyer_id
      ? conversation.seller_id
      : message.sender_id === conversation.seller_id || message.managed_seller_id
        ? conversation.buyer_id
        : null;
  if (!recipientId || recipientId === message.sender_id) return "skipped";

  const [recipient, preference] = await Promise.all([
    db.auth.admin.getUserById(recipientId),
    db
      .from("account_notification_preferences")
      .select("message_alerts")
      .eq("user_id", recipientId)
      .abortSignal(deadline())
      .retry(false)
      .maybeSingle(),
  ]);
  if (recipient.error || preference.error) throw new Error("Notification eligibility unavailable.");
  const user = recipient.data?.user;
  if (
    !user?.email_confirmed_at ||
    !user.email ||
    user.email.endsWith(".invalid") ||
    user.app_metadata?.managed_import === true ||
    preference.data?.message_alerts === false
  )
    return "skipped";

  const result = await sendTemplateEmail("marketplace-message", user.email, {
    templateData: {
      itemName:
        conversation.dealer_context_title ??
        conversation.asks?.products?.name ??
        "Marketplace listing",
      message: message.body,
      conversationPath: `/account?section=messages&conversation=${message.conversation_id}`,
    },
    idempotencyKey: `conversation-message-${id}`,
  });
  return result.sent ? "sent" : "skipped";
}

export async function processMarketplaceMessageEmails(db?: any, id?: string) {
  const client = db ?? (await database());
  if (!id) {
    const expired = await client
      .from(OUTBOX)
      .update({ status: "failed", lease_token: null })
      .eq("status", "queued")
      .lte("next_attempt_at", new Date().toISOString())
      .or(`attempts.gte.5,created_at.lt.${new Date(Date.now() - 8 * 3600_000).toISOString()}`)
      .abortSignal(deadline())
      .retry(false);
    if (expired.error) throw new Error("Expired marketplace email status could not be saved.");
  }

  const stopAt = Date.now() + BATCH_BUDGET_MS;
  const batchSize = id ? 1 : BATCH_SIZE;
  for (let batch = 0; batch < 4 && Date.now() < stopAt; batch++) {
    const { data, error } = await client
      .rpc("claim_marketplace_message_email", { p_message: id ?? null, p_limit: batchSize })
      .abortSignal(deadline())
      .retry(false);
    if (error || !Array.isArray(data)) throw new Error("Marketplace email queue unavailable.");
    await Promise.all(
      (data as Delivery[]).map(async (job) => {
        let status: "sent" | "skipped" | "queued" | "failed";
        try {
          status = await deliver(client, job.message_id);
        } catch {
          status = job.attempts >= 5 ? "failed" : "queued";
          if (status === "failed") console.error("Marketplace message email attempts exhausted.");
        }
        const saved = await client
          .from(OUTBOX)
          .update({
            status,
            lease_token: null,
            next_attempt_at: new Date(Date.now() + 60_000 * 2 ** job.attempts).toISOString(),
          })
          .eq("message_id", job.message_id)
          .eq("lease_token", job.lease_token)
          .abortSignal(deadline())
          .retry(false);
        if (saved.error) throw new Error("Marketplace email status could not be saved.");
      }),
    );
    if (id || data.length < batchSize) return;
  }
}

/** Promptly process the committed message. The atomic outbox covers interrupted requests. */
export async function emailMarketplaceMessage(
  conversationId: string,
  senderId: string,
  messageId?: string,
) {
  await runRequestBackground(async () => {
    try {
      const db = await database();
      let id = messageId;
      if (!id) {
        const { data, error } = await db
          .from("conversation_messages")
          .select("id")
          .eq("conversation_id", conversationId)
          .eq("sender_id", senderId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(1)
          .abortSignal(deadline())
          .retry(false)
          .maybeSingle();
        if (error) throw new Error("Message ID unavailable.");
        id = data?.id;
      }
      if (id) await processMarketplaceMessageEmails(db, id);
    } catch {
      console.warn("Marketplace message email deferred to the saved queue.");
    }
  });
}
