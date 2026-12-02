import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ErosSmite Signals",
  description: "Private swing and scalping signal dashboard for gold (XAUUSD).",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0a0c0f",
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
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
