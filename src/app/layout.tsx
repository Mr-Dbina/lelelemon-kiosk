import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lelelemon",
  description: "Lelelemon kiosk and admin",
  applicationName: "Lelelemon",
  // Lemon mascot from Lelelemon-Inventory-System; under public/ so the service worker precaches it.
  icons: {
    icon: { url: "/icons/favicon.png", type: "image/png", sizes: "192x192" },
    apple: "/icons/apple-touch-icon.png",
  },
};

// Literal --brand; viewport meta cannot read CSS variables.
export const viewport: Viewport = { themeColor: "#fedf05" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Must block first paint to avoid a theme flash. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme.js" />
      </head>
      <body className="bg-page text-text">{children}</body>
    </html>
  );
}
