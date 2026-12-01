import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Profile photos are up to 5 MB (People › Personal), sent through a server action.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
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
