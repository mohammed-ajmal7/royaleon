import type { NextConfig } from "next";
const config: NextConfig = {
  ...(process.env.SITES_EXPORT ? { output: "export" as const } : {}),
  images: { unoptimized: true },
  poweredByHeader: false,
  // The dev badge sits on the phone dock and blocks the Profile tab. Errors still show in the overlay.
  devIndicators: false,
};
export default config;
