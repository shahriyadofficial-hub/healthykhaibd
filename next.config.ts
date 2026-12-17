// Next.js App Router configuration for HealthyKhai (by Ojon).
// Implements performance & image delivery constraints from docs/03-TRD.md (§1, §5).

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    // Allow Supabase Storage and Cloudinary media hosts once provisioned.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
};

export default nextConfig;
