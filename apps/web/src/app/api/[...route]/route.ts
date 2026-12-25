// The Hono API served by this app on Vercel (one project, one origin). Locally, and in the e2e builds,
// API_ORIGIN is set and next.config rewrites /api/* to the separate API process instead, so this never runs.
import { handleApiRequest } from "@gawi/api/vercel";

// Hand the API a plain Request, not Next's NextRequest subclass: Better Auth copies and clones the request,
// which fails on the subclass ("Cannot read private member #state").
function handle(request: Request) {
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  return handleApiRequest(
    new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: hasBody ? request.body : undefined,
      // Required by Node's fetch when the body is a stream.
      duplex: hasBody ? "half" : undefined,
      signal: request.signal,
    } as RequestInit),
  );
}

export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;
