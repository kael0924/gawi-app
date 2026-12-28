import type { Metadata } from "next";
import { LandingPage } from "@/features/landing/landing-page";

// Signed-out visitors land here; proxy.ts sends signed-in users straight to /today.
export const metadata: Metadata = {
  title: { absolute: "Gawi: your whole day, one square at a time" },
  description:
    "Tasks, habits, food and money in one calm app, built for everyday life in the Philippines. Free while Gawi is new.",
  openGraph: {
    title: "Gawi: your whole day, one square at a time",
    description: "Tasks, habits, food and money in one calm app, built for everyday life in the Philippines.",
    type: "website",
  },
};

export default function Home() {
  return <LandingPage />;
}
