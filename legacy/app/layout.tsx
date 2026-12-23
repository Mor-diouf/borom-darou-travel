import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BROM DAROU TRAVEL / UASZ",
  description: "Caravanes étudiantes • Horaires, tarifs, réservations et billets",
  openGraph: {title:"BROM DAROU TRAVEL / UASZ",description:"Réservez votre place entre Ziguinchor et Dakar",images:["https://borom-darou-travel-uasz.gleamingbloom8.chatgpt.site/brand.svg"]},
  icons: {
    icon: "/brand.svg",
    shortcut: "/brand.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="antialiased">{children}</body>
    </html>
  );
}
