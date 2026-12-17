import { mobileOriginAllowed, type MobileError } from "./mobile-contract.ts";

export class MobileApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export async function mobileJson(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    throw new MobileApiError(415, "json_required", "Send a JSON request.");
  const reader = request.body?.getReader();
  if (!reader) throw new MobileApiError(400, "invalid_body", "A request body is required.");
  let bytes = 0,
    text = "";
  const decoder = new TextDecoder();
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 65536) {
        await reader.cancel();
        throw new MobileApiError(413, "body_too_large", "This request is too large.");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw Error();
    return value;
  } catch (error) {
    if (error instanceof MobileApiError) throw error;
    throw new MobileApiError(400, "invalid_body", "This request could not be read.");
  } finally {
    reader.releaseLock();
  }
}
// The separately hosted Bluebird Native editor reads the public guest catalog.
// Lovable gives its development server a temporary suffix on the same project hostname.
const bluebirdNativePreviewOrigin =
  /^https:\/\/(?:1af983a9-b177-43fb-8cdf-fa102da43772(?:-devserver-[a-z0-9]+)?\.lovableproject\.com|id-preview--1af983a9-b177-43fb-8cdf-fa102da43772\.lovable\.app)$/;
const previewGuestPath =
  /^(?:bootstrap|home|search|similar|listings\/[a-z0-9][a-z0-9._:-]{0,199}\/detail)$/i;

function mobileApiPath(request: Request) {
  return new URL(request.url).pathname.replace(/^\/api\/mobile\/v1\/?/, "").replace(/\/$/, "");
}

function previewGuestRead(request: Request, origin: string | null, path: string) {
  if (!origin || !bluebirdNativePreviewOrigin.test(origin) || !previewGuestPath.test(path))
    return false;
  if (
    ["Authorization", "Cookie", "X-Bluebird-Install"].some((header) => request.headers.has(header))
  )
    return false;
  return (
    request.method === "GET" ||
    (request.method === "OPTIONS" &&
      request.headers.get("Access-Control-Request-Method") === "GET" &&
      !request.headers.get("Access-Control-Request-Headers"))
  );
}

export function createMobileHandler(
  dispatch: (request: Request, path: string) => Promise<unknown>,
  development = false,
) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get("origin"),
      requestId = crypto.randomUUID();
    const path = mobileApiPath(request);
    const preview = previewGuestRead(request, origin, path);
    const headers = new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Request-Id": requestId,
      Vary: "Origin",
      "X-Bluebird-API-Version": "1",
      "X-Bluebird-API-Release": "2026-11-14-favorite-authority",
      "Access-Control-Expose-Headers":
        "X-Request-Id, X-Bluebird-API-Version, X-Bluebird-API-Release",
    });
    if (!preview && !mobileOriginAllowed(origin, development))
      return Response.json(
        { error: { code: "origin_denied", message: "This origin is not supported." }, requestId },
        { status: 403, headers },
      );
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    headers.set(
      "Access-Control-Allow-Methods",
      preview ? "GET, OPTIONS" : "GET, POST, PUT, DELETE, OPTIONS",
    );
    if (preview)
      headers.set("Vary", "Origin, Access-Control-Request-Method, Access-Control-Request-Headers");
    else
      headers.set(
        "Access-Control-Allow-Headers",
        "Authorization, Content-Type, Idempotency-Key, X-Bluebird-Install",
      );
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    try {
      if (preview && path === "similar") {
        const guestHeaders = new Headers(request.headers);
        guestHeaders.set("X-Bluebird-Install", crypto.randomUUID());
        request = new Request(request, { headers: guestHeaders });
      }
      const data = await dispatch(request, path);
      return Response.json({ data, requestId }, { headers });
    } catch (error) {
      const known = error instanceof MobileApiError;
      const invalid = error instanceof Error && error.name === "ZodError";
      const status = known ? error.status : invalid ? 400 : 503;
      if (!known)
        console.error(
          "mobile_api_failed",
          requestId,
          error instanceof Error ? error.name : "unknown",
          development && error instanceof Error
            ? error.stack?.split("\n").slice(1, 5).join("\n")
            : "",
        );
      const body: MobileError = {
        error: {
          code: known ? error.code : invalid ? "invalid_request" : "temporarily_unavailable",
          message: known
            ? error.message
            : invalid
              ? "Check the information you entered."
              : "Bluebird is temporarily unavailable. Please try again.",
        },
        requestId,
      };
      return Response.json(body, { status, headers });
    }
  };
}
