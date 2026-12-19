import { isPartnerCardPhoto } from "./listing-card-image";
import { makePhotoThumbnail } from "./photo-thumbnail.server";
import { shortCache } from "./short-cache.server";

const SOURCE_BYTE_LIMIT = 8 * 1024 * 1024;
const CARD_BYTE_LIMIT = 180 * 1024;

export function partnerCardPhoto(source: string) {
  if (!isPartnerCardPhoto(source)) throw new Error("No card rendition for this source.");
  return shortCache(`partner-card-photo:${source}`, 10 * 60_000, async () => {
    const response = await fetch(source, {
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    const type = response.headers.get("content-type")?.split(";", 1)[0] ?? "";
    if (
      !response.ok ||
      !response.body ||
      !["image/jpeg", "image/png", "image/webp"].includes(type) ||
      Number(response.headers.get("content-length")) > SOURCE_BYTE_LIMIT
    ) {
      await response.body?.cancel();
      throw new Error("Partner photo is unavailable.");
    }

    const chunks: Uint8Array[] = [];
    const reader = response.body.getReader();
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > SOURCE_BYTE_LIMIT) {
          await reader.cancel();
          throw new Error("Partner photo exceeds the download budget.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const card = await makePhotoThumbnail(bytes, type, 18_000_000);
    if (card.bytes.byteLength > CARD_BYTE_LIMIT)
      throw new Error("Partner card exceeds its budget.");
    return { ...card, bytes: Uint8Array.from(card.bytes) };
  });
}
