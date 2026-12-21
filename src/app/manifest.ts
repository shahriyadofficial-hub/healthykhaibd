/**
 * Dynamic Web App Manifest route (`/manifest.webmanifest`) for HealthyKhai PWA installation.
 * Configured for standalone Dhaka mobile usage with maskable icons and quick shortcuts.
 */
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HealthyKhai",
    short_name: "HealthyKhai",
    description:
      "Zero-commission healthy homemade meal marketplace and Ojon calorie companion for Dhaka.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FAF9F6",
    theme_color: "#FAF9F6",
    lang: "en-BD",
    categories: ["food", "health", "lifestyle"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Khawa",
        short_name: "Khawa",
        description: "Explore homemade healthy meals across Dhaka",
        url: "/",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Calorie",
        short_name: "Calorie",
        description: "Log Deshi meals and check daily macros",
        url: "/calories",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "My Ojon",
        short_name: "My Ojon",
        description: "Check your Ojon Profile, targets, and streaks",
        url: "/ojon",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
