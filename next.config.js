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
