import { defineConfig } from "nitro";

export default defineConfig({
  plugins: ["./src/lib/marketplace-message-email-cron.server.ts"],
});
