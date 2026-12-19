import type { NextConfig } from "next";

// The app has no login. The scripts in package.json listen on this computer only (-H 127.0.0.1);
// this also refuses a website that points its own name at this computer to read the campaign.
// Not a proxy: that would keep only the first 10 MB of a map being saved.
export const LOCAL_HOST = "(localhost|127\\.0\\.0\\.1|\\[::1\\])(:\\d+)?";

const nextConfig: NextConfig = {
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/:path*", missing: [{ type: "header", key: "host", value: LOCAL_HOST }], destination: "/not-on-this-computer" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
