import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
// Where /api/* goes. Set (or in dev, defaulting to the local API process): Next forwards /api/* there. Unset in a
// production build (Vercel): the API runs inside this app at src/app/api/[...route]/route.ts.
const apiOrigin = process.env.API_ORIGIN ?? (dev ? "http://localhost:3001" : undefined);
// A production build served over plain http on localhost (the e2e suite): leave out the https-only headers,
// which would upgrade localhost requests to https. Never set this for a deployed build.
const httpsOnly = !dev && process.env.LOCAL_HTTP_BUILD !== "1";

// Content Security Policy. Scripts and connections stay on our own origin; no framing, plugins or
// cross-origin form posts. 'unsafe-inline' for scripts is needed by Next's inline bootstrap without
// nonces (nonces would make every page dynamic and switch off prerendering). 'wasm-unsafe-eval' lets the page
// compile WebAssembly only (locked notes derive their key with Argon2id from hash-wasm); it does not allow eval()
// or new Function(). dev adds eval + websockets.
// TODO(1c): add the AI/STT provider and Vercel Blob origins to connect-src/img-src when they're wired up.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Open Food Facts serves product photos for packaged foods (CC BY-SA, credited where shown).
  "img-src 'self' data: blob: https://images.openfoodfacts.org",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(httpsOnly ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(httpsOnly ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  devIndicators: { position: "bottom-right" },
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker must never be served stale, or reminder fixes would take a day to arrive.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  // Same-origin API either way: the browser always talks to /api/*.
  async rewrites() {
    return apiOrigin ? [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }] : [];
  },
  // The API's packages are TypeScript source in the workspace.
  transpilePackages: ["@gawi/api", "@gawi/db", "@gawi/validation"],
};

export default nextConfig;
