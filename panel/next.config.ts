import type { NextConfig } from "next";

// In development the panel forwards /api to the Host, so the session cookie stays same-origin. In production Caddy
// routes /api to the Host before requests ever reach Next, and this rewrite is never used.
const apiUrl = process.env.SPONSORBOT_API_URL ?? "http://localhost:5470";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  devIndicators: { position: "bottom-right" },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
