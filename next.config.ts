import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  cacheComponents: true,
  partialPrefetching: true,
  // Link preview images draw the city on the server from these files.
  outputFileTracingIncludes: {
    "/**/opengraph-image": [
      "./public/generated/assets/**/*",
      "./assets/ui/panel-wood.png",
      "./src/app/_og/*.ttf",
    ],
  },
};

export default nextConfig;
