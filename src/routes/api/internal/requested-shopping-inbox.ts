import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/internal/requested-shopping-inbox")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { processRequestedShoppingInbox } = await import("@/lib/shopping-worker.server");
        return Response.json(await processRequestedShoppingInbox(true));
      },
    },
  },
});
