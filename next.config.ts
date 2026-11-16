import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Older ZKTeco firmware calls /iclock/cdata.aspx etc.
  async rewrites() {
    return [{ source: "/iclock/:endpoint(cdata|getrequest|devicecmd|ping).aspx", destination: "/iclock/:endpoint" }];
  },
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
