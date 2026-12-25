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
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
