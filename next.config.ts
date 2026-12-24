import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "") ?? "";
const supabaseHost = supabase ? new URL(supabase).host : "";

/**
 * En-têtes de sécurité (ARCHITECTURE §7.5). CSP sans nonce : les pages
 * gardent leur coquille statique (Cache Components). Les images externes en
 * https sont admises pour l'image « Avantages » choisie par le responsable.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' https:",
  "font-src 'self'",
  `connect-src 'self'${supabaseHost ? ` https://${supabaseHost} wss://${supabaseHost}` : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // Caméra refusée partout ; la page de contrôle des billets l'autorisera (Phase 6).
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

/** Anciens liens du site (« /reservation?v=… », « ?tab=… ») vers les nouvelles pages. */
const ONGLETS: Record<string, string> = {
  conditions: "/informations/conditions",
  notes: "/informations/notes",
  mine: "/mes-billets",
  guide: "/guide",
  demo: "/entrainement",
};

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // Racine du projet : ignore un package-lock.json égaré dans un dossier parent.
    root: fileURLToPath(new URL(".", import.meta.url)),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // Photo du responsable (Supabase Storage, bucket public « public-assets »).
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
      : [],
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  async redirects() {
    return [
      {
        source: "/reservation",
        has: [{ type: "query", key: "v", value: "(?<v>[A-Za-z0-9_-]{1,100})" }],
        destination: "/reserver/:v",
        permanent: true,
      },
      ...Object.entries(ONGLETS).flatMap(([tab, destination]) =>
        ["/reservation", "/"].map((source) => ({
          source,
          has: [{ type: "query" as const, key: "tab", value: tab }],
          destination,
          permanent: true,
        })),
      ),
      { source: "/reservation", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
