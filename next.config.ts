import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components and Partial Prefetching are left off on purpose:
  // chats, leads and tickets change all the time. A page that reads them must
  // also export `dynamic = "force-dynamic"`, or Next.js may build it only once.
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"] },
    },
  },
};

export default nextConfig;
