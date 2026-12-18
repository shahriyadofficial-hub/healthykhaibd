/**
 * Next.js App Router configuration for HealthyKhai (by Ojon).
 * Enforces OWASP production HTTP security headers, strict Content-Security-Policy,
 * and scoped remote image optimization hosts per docs/06-SECURITY-ANTIFRAUD.md (§5.1)
 * and docs/03-TRD.md (§1, §5).
 */

import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/**
 * Tuned Content-Security-Policy for Dhaka 4G ISR performance + html-to-image PNG export:
 * - `'unsafe-inline'` in `script-src` allows Next.js App Router static/ISR inline hydration scripts
 *   without forcing dynamic nonce middleware on every request (preserving < 120ms ISR TTFB).
 * - `'unsafe-eval'` is omitted in production and allowed only in local `next dev` HMR.
 * - `data:` and `blob:` in `img-src`, `font-src`, and `connect-src` are required by `html-to-image`
 *   (9:16 Ojon Story Card SVG->Canvas PNG export) and client Canvas upload previews.
 */
const ContentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://us-assets.i.posthog.com https://connect.facebook.net`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co https://res.cloudinary.com https://www.facebook.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' data: blob: https://*.supabase.co https://us.i.posthog.com https://us-assets.i.posthog.com https://www.facebook.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "media-src 'self' blob: data:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: ContentSecurityPolicy },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    // Restrict Supabase Storage optimization strictly to public media objects;
    // private-uploads signed URLs must never pass through /_next/image.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
