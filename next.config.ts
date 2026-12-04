import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Next.js dev badge (bottom-left "N") only shows in `next dev`; hide it.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
