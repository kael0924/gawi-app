import type { MetadataRoute } from "next";

/** Makes Gawi installable (and, on iPhone, able to receive reminders once added to the Home Screen). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Gawi",
    short_name: "Gawi",
    description: "Habits, money, tasks and notes in one place.",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    id: "/today",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
      // Chrome only opens a home-screen shortcut as a full-screen app when 192 and 512 PNGs exist.
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
