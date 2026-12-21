import { isAutoManagerCardPhoto } from "./listing-card-image";
import { makePhotoThumbnail } from "./photo-thumbnail.server";
import { shortCache } from "./short-cache.server";

const maxSourceBytes = 512 * 1024;

export function readDealerCardPhoto(url: string) {
  if (!isAutoManagerCardPhoto(url)) return null;

  // Calls come from the public dealer listing resolver. Cache the resized
  // bytes by the source photo rather than caching publication decisions.
  return shortCache(`dealer-card-photo:${url}`, 5 * 60_000, async () => {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(1_500),
    }).catch(() => {
      throw new Error("upstream-request");
    });
    const length = Number(response.headers.get("content-length"));
    if (
      !response.ok ||
      !response.body ||
      response.headers.get("content-type")?.split(";")[0].trim() !== "image/jpeg" ||
      length > maxSourceBytes
    ) {
      await response.body?.cancel();
      throw new Error("upstream-response");
    }
    const bytes = new Uint8Array(maxSourceBytes);
    const reader = response.body.getReader();
    let offset = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (offset + chunk.value.byteLength > maxSourceBytes) throw new Error("source-limit");
        bytes.set(chunk.value, offset);
        offset += chunk.value.byteLength;
      }
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      throw error;
    } finally {
      reader.releaseLock();
    }
    if (offset < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8)
      throw new Error("Dealer cover is not a JPEG.");
    return makePhotoThumbnail(bytes.subarray(0, offset), "image/jpeg", 2_000_000, 480).catch(() => {
      throw new Error("resize");
    });
  });
}
