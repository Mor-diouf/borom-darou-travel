import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

import { publicEnvSchema, validerEnv } from "./src/lib/env-schema.ts";

/**
 * Fichiers de variables lus par Vite :
 *   .env.local       → projet Supabase de TEST (npm run dev, android:sync)
 *   .env.production  → projet de PRODUCTION, prioritaire pour « vite build »
 * Sur Vercel, les variables sont saisies dans le tableau de bord.
 */
export default defineConfig(({ mode, command }) => {
  // On s'arrête tout de suite si une variable manque, plutôt que de publier un site cassé.
  const r = validerEnv(publicEnvSchema, loadEnv(mode, import.meta.dirname, "VITE_"));
  if (!r.ok) {
    throw new Error(`Variables d'environnement à corriger :\n  • ${r.erreurs.join("\n  • ")}`);
  }
  if (command === "build") {
    const projet = new URL(r.env.VITE_SUPABASE_URL).hostname.split(".")[0];
    console.log(`Construction « ${mode} » avec le projet Supabase ${projet}`);
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { port: 3000 },
    preview: { port: 3000 },
    build: {
      // React + Supabase pèsent environ 165 Ko une fois compressés
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          // Les bibliothèques changent rarement : dans un fichier à part, le téléphone
          // les garde en cache et ne retélécharge que notre code après une mise à jour.
          codeSplitting: {
            groups: [
              {
                name: "bibliotheques",
                test: /node_modules[\\/](react|react-dom|scheduler|react-router|@supabase|@tanstack)[\\/]/,
              },
            ],
          },
        },
      },
    },
  };
});
