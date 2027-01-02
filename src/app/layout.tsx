import type { Metadata } from "next";
import { Jacquard_12, Pixelify_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { Sounds } from "@/ui/sound/Sounds";
import "./globals.css";
import "./ui.css";

/** The interface font (ART_DIRECTION.md §16); SIL Open Font License. */
const pixel = Pixelify_Sans({ subsets: ["latin"], variable: "--font-pixel", display: "swap" });
/** Pixel blackletter for book titles; SIL Open Font License. */
const blackletter = Jacquard_12({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-blackletter",
  display: "swap",
});

export const metadata: Metadata = {
  // Link previews need absolute image addresses. Vercel provides the site's own;
  // elsewhere set SITE_URL (docs/DEPLOYMENT.md).
  metadataBase: process.env.SITE_URL ? new URL(process.env.SITE_URL) : undefined,
  title: "CommitCity",
  description: "Your code. Your city.",
  openGraph: { siteName: "CommitCity", type: "website" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${pixel.variable} ${blackletter.variable}`}>
      <body>
        {children}
        <Sounds />
      </body>
    </html>
  );
}
