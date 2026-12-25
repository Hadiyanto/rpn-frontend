const withPWA = require("@ducanh2912/next-pwa").default({
  dest: "public/js",
  scope: "/",
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  reloadOnOnline: true,
  swcMinify: true,
  disable: process.env.NODE_ENV === "development",
  // Directory with index.js (push + notificationclick handlers). The old value "sw-push.js" was not
  // a directory, so next-pwa silently built no custom worker and pushes had no handler.
  customWorkerSrc: "worker",
  workboxOptions: {
    disableDevLogs: true,
  },
});

const nextConfig = {
  // Self-contained server in .next/standalone for the Docker image (VPS); Vercel ignores it.
  output: "standalone",
  async rewrites() {
    return [
      {
        source: "/:file(sw\\.js|workbox-.*|swe-worker-.*|worker-.*)",
        destination: "/js/:file",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // No other site may show the admin pages in a frame (clickjacking).
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Other sites only see our domain, never /status/<token>.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
      {
        source: "/js/sw.js",
        headers: [
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
};

module.exports = withPWA(nextConfig);
