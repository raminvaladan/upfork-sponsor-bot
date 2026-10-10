import type { NextConfig } from "next";

// In development the panel forwards /api to the Host, so the session cookie stays same-origin. In production Caddy
// routes /api to the Host before requests ever reach Next, and this rewrite is never used.
const apiUrl = process.env.SPONSORBOT_API_URL ?? "http://localhost:5470";
const dev = process.env.NODE_ENV !== "production";

// Everything the panel loads is its own: scripts, styles, fonts (bundled), and pictures from the API or from files
// picked on this device (blob:). Next's own inline scripts need 'unsafe-inline'; development's hot reload needs eval
// and a websocket. Nothing may frame the panel.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  // Pages named page.dev.tsx (the UI kit) exist only in development: the release doesn't build them.
  pageExtensions: dev ? ["dev.tsx", "tsx", "ts"] : ["tsx", "ts"],
  poweredByHeader: false,
  devIndicators: { position: "bottom-right" },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
