import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

// Le nom affiché viendra des réglages (public_settings.brand_name) en Phase 4.
export const metadata: Metadata = {
  title: {
    default: "BOROM DAROU TRAVEL · UASZ — Caravanes étudiantes",
    template: "%s · BOROM DAROU TRAVEL",
  },
  description:
    "Réservez votre place dans les caravanes étudiantes entre l'UASZ (Ziguinchor) et Dakar.",
};

export const viewport: Viewport = {
  themeColor: "#062859",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={inter.variable}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
