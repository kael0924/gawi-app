import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SPLASH_SCRIPT } from "@/components/brand/splash";
import { Providers } from "./providers";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Gawi", template: "%s · Gawi" },
  description: "Stay consistent with your health, money, tasks and writing.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* Runs before first paint so the post-sign-in splash covers the app from the first frame. */}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: fixed string from our own module, no user input */}
        <script dangerouslySetInnerHTML={{ __html: SPLASH_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
