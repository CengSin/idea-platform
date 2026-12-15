import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/owner/studio": ["./public/art/*.webp"],
    "/api/cron/sync": ["./public/art/*.webp"],
  },
  devIndicators: false,
  allowedDevOrigins: ["*.trycloudflare.com", "*.z-agent.ccwu.cc", "idea.z-agent.ccwu.cc"],
  serverExternalPackages: ["@libsql/client"],
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
