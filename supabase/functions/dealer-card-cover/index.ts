import { timingSafeEqual } from "node:crypto";
import jpeg from "npm:jpeg-js@0.4.4";
import { isAutoManagerCardPhoto } from "../_shared/dealer-card-source.ts";

const encoder = new TextEncoder();
const credentials = [
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  Deno.env.get("BLUEBIRD_DEALER_COVER_LEGACY_KEY"),
  ...Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}")),
]
  .filter((key): key is string => typeof key === "string" && key.length > 0)
  .map((key) => encoder.encode(key));
const maxSourceBytes = 512 * 1024;
const coverWidth = 420;

async function loadJpeg(url: string) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(2_500) });
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > maxSourceBytes ||
    !["image/jpeg", "application/octet-stream"].includes(
      response.headers.get("content-type")?.split(";")[0].trim() ?? "",
    )
  ) {
    await response.body?.cancel();
    throw new Error("Source unavailable.");
  }
  const bytes = new Uint8Array(maxSourceBytes);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > maxSourceBytes) throw new Error("Photo too large.");
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  return jpeg.decode(bytes.subarray(0, offset), {
    useTArray: true,
    maxResolutionInMP: 2,
    maxMemoryUsageInMB: 24,
    tolerantDecoding: false,
  });
}

Deno.serve(async (request) => {
  const key = encoder.encode(
    request.headers.get("x-bluebird-service-key") ?? request.headers.get("apikey") ?? "",
  );
  if (
    !credentials.some(
      (credential) => credential.length === key.length && timingSafeEqual(credential, key),
    )
  )
    return new Response(null, { status: 401 });
  if (request.method !== "POST") return new Response(null, { status: 405 });
  if (Number(request.headers.get("content-length")) > 1_024)
    return new Response(null, { status: 413 });
  const input: unknown = await request.json().catch(() => null);
  const url = (input as { url?: unknown } | null)?.url;
  if (typeof url !== "string" || url.length > 240 || !isAutoManagerCardPhoto(url))
    return new Response(null, { status: 400 });

  try {
    const image = await loadJpeg(url);
    const width = Math.min(coverWidth, image.width);
    const height = Math.max(1, Math.round((image.height * width) / image.width));
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      const top = Math.floor((y * image.height) / height);
      const bottom = Math.min(
        image.height,
        Math.max(top + 1, Math.floor(((y + 1) * image.height) / height)),
      );
      for (let x = 0; x < width; x++) {
        const left = Math.floor((x * image.width) / width);
        const right = Math.min(
          image.width,
          Math.max(left + 1, Math.floor(((x + 1) * image.width) / width)),
        );
        const target = (y * width + x) * 4;
        let red = 0;
        let green = 0;
        let blue = 0;
        for (let sourceY = top; sourceY < bottom; sourceY++) {
          for (let sourceX = left; sourceX < right; sourceX++) {
            const source = (sourceY * image.width + sourceX) * 4;
            red += image.data[source];
            green += image.data[source + 1];
            blue += image.data[source + 2];
          }
        }
        const count = (right - left) * (bottom - top);
        pixels[target] = Math.round(red / count);
        pixels[target + 1] = Math.round(green / count);
        pixels[target + 2] = Math.round(blue / count);
        pixels[target + 3] = 255;
      }
    }
    const cover = Uint8Array.from(jpeg.encode({ width, height, data: pixels }, 70).data);
    if (!cover.byteLength || cover.byteLength > 128 * 1024)
      return new Response(null, { status: 502 });
    return new Response(cover.buffer, {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
});
