import type { Metadata, Viewport } from "next";
import { DM_Mono, DM_Sans } from "next/font/google";
import Background from "@/components/Background";
import "./globals.css";

// Self-hosted by next/font (downloaded at build time, no CDN request from the browser).
const sans = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans", display: "swap" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "ErosSmite Signals",
  description: "Private swing and scalping signal dashboard for gold (XAUUSD).",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0A0D16",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // suppressHydrationWarning: browser extensions (Grammarly, dark-mode, password managers ...) add attributes
    // to <html>/<body> before React loads. This only ignores attribute differences on these two elements.
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body suppressHydrationWarning>
        <Background />
        {children}
      </body>
    </html>
  );
}
