import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Lets phones and other computers on the local Wi-Fi use the dev server
  // (e.g. http://192.168.18.148:3000). Without this, Next.js 16 blocks the page
  // scripts for any host but localhost, so buttons like "Login" do nothing.
  // Development only; it has no effect on the live site.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  experimental: {
    serverActions: {
      // Photo uploads go through Server Actions. Photos are shrunk in the
      // browser first (src/lib/shrink-image.ts); this is headroom, kept under
      // Vercel's 4.5MB request limit.
      bodySizeLimit: "4mb",
    },
  },
  async headers() {
    return [
      {
        // Browsers must always fetch the latest service worker.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "xwrrhhnrsrcxdvjpwsoq.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;
