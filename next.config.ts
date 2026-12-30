import type { NextConfig } from "next";
/** Sent with every page. Other sites may not frame the app, and it needs no camera, microphone or location. */
const SECURITY = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];
/** Art and sounds rarely change. A day in the browser saves asking for each of them on every visit. */
const ART = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];

const config: NextConfig = {
  // A static export has no server that could send headers.
  ...(process.env.SITES_EXPORT ? { output: "export" as const } : {
    headers: async () => [
      { source: "/:path*", headers: SECURITY },
      { source: "/:folder(game-art|game-icons|sfx|brand)/:path*", headers: ART },
    ],
  }),
  images: { unoptimized: true },
  poweredByHeader: false,
  // The dev badge sits on the phone dock and blocks the Profile tab. Errors still show in the overlay.
  devIndicators: false,
};
export default config;
