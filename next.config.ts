import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Uploads go through server actions: profile photos up to 5 MB, documents up to 10 MB (People › Documents).
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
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
