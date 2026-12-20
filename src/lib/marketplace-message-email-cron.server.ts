import { definePlugin } from "nitro";
import { registerRuntimeBindings } from "./runtime-env.server";

export default definePlugin((app) => {
  app.hooks.hook("cloudflare:scheduled", async ({ controller, env }) => {
    if (controller.cron !== "*/2 * * * *") return;
    registerRuntimeBindings(env);
    try {
      const { processMarketplaceMessageEmails } = await import("./marketplace-message-email.server");
      await processMarketplaceMessageEmails();
    } catch {
      console.warn("Marketplace message email queue deferred.");
    }
  });
});
