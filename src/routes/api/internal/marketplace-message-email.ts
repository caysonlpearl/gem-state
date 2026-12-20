import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/internal/marketplace-message-email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const unauthorized = await authenticateCronRequest(request);
        if (unauthorized) return unauthorized;
        const { processMarketplaceMessageEmails } = await import(
          "@/lib/marketplace-message-email.server"
        );
        await processMarketplaceMessageEmails();
        return Response.json({ processed: true });
      },
    },
  },
});
