// SPDX-License-Identifier: AGPL-3.0-only
import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { EARLY_APPEARANCE_SCRIPT } from "@/lib/appearance";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "OpenFy — Music belongs to everyone", template: "%s · OpenFy" },
  description: "OpenFy is a free, open-source, self-hostable music streaming platform.",
  applicationName: "OpenFy",
  icons: { icon: "/icon.svg", apple: "/apple-icon.png" },
};

export const viewport: Viewport = { themeColor: "#09090D", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Applies the saved theme, accent and interface size before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_APPEARANCE_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
