import { createHash } from "node:crypto";

import { isAutoManagerCardPhoto } from "../../supabase/functions/_shared/dealer-card-source.ts";
import { createSupabaseAdminClient } from "@/integrations/supabase/client.server";
import { shortCache } from "./short-cache.server";

const maxCoverBytes = 128 * 1024;

export function readDealerCardPhoto(url: string) {
  if (!isAutoManagerCardPhoto(url)) return null;

  // The public listing resolver checks publication before calling this helper.
  return shortCache(`dealer-card-photo:${url}`, 5 * 60_000, async () => {
    const filename = `${createHash("sha256").update(url).digest("hex")}.jpg`;
    const bucket = createSupabaseAdminClient(AbortSignal.timeout(800)).storage.from(
      "dealer-card-covers",
    );
    const stored = await bucket.download(filename).catch(() => null);
    const cover = stored?.data ?? (await generateDealerCover(url));
    if (cover.size > maxCoverBytes) throw new Error("source-limit");
    const bytes = new Uint8Array(await cover.arrayBuffer());
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("upstream-response");
    return { bytes, contentType: "image/jpeg" };
  });
}

async function generateDealerCover(url: string) {
  const signal = AbortSignal.timeout(2_500);
  const client = createSupabaseAdminClient(signal);
  // Gateways may replace the apikey header for a legacy server-side key.
  const serviceKey =
    process.env["GEM_STATE_SUPABASE_SERVICE_ROLE_KEY"] || process.env["SUPABASE_SERVICE_ROLE_KEY"];
  const { data, error } = await client.functions.invoke<Blob>("dealer-card-cover", {
    body: { url },
    headers: serviceKey ? { "x-bluebird-service-key": serviceKey } : undefined,
    signal,
  });
  if (error || !(data instanceof Blob)) throw new Error("upstream-response");
  return data;
}
