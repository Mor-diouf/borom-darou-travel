/**
 * Départs de DÉMONSTRATION, pour essayer le site avant que l'administration
 * existe (phase 5) :
 *
 *   npm run demo:creer      → crée 2 départs publiés « DÉMO-… » (aller et retour)
 *   npm run demo:supprimer  → supprime les départs « DÉMO-… » et leurs réservations
 *
 * Utilise .env.test. Refuse de tourner si l'adresse ne correspond pas à
 * SUPABASE_TEST_PROJECT_REF : jamais en production.
 */
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { createClient } from "@supabase/supabase-js";

import { testEnvSchema, validerEnv } from "../src/lib/env-schema";
import { creerVoyage, supprimerVoyages } from "./voyage-test";

const PREFIXE = "DÉMO-";
const JOUR = 86_400_000;

if (!existsSync(".env.test")) throw new Error("Fichier .env.test introuvable.");
const r = validerEnv(testEnvSchema, parseEnv(readFileSync(".env.test", "utf8")));
if (!r.ok) throw new Error(`.env.test à corriger : ${r.erreurs.join(" ; ")}`);
if (r.env.VITE_SUPABASE_URL !== `https://${r.env.SUPABASE_TEST_PROJECT_REF}.supabase.co`) {
  throw new Error(
    "Arrêt par sécurité : l'adresse Supabase de .env.test n'est pas celle du projet de test.",
  );
}
const service = createClient(r.env.VITE_SUPABASE_URL, r.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** Dans `jours` jours, à cette heure de Dakar (= UTC). */
function depart(jours: number, heure: number, minute: number): Date {
  const d = new Date(Date.now() + jours * JOUR);
  d.setUTCHours(heure, minute, 0, 0);
  return d;
}

async function creer() {
  for (const v of [
    {
      bus: `${PREFIXE}Bus 1`,
      origin: "Ziguinchor",
      depart: depart(7, 19, 30),
      capacite: 20,
    } as const,
    { bus: `${PREFIXE}Bus 2`, origin: "Dakar", depart: depart(9, 17, 30), capacite: 12 } as const,
  ]) {
    const id = await creerVoyage(service, v);
    console.log(`✓ ${v.bus} depuis ${v.origin}, ${v.capacite} places → /voyages/${id}`);
  }
}

async function supprimer() {
  const { data, error } = await service.from("trips").select("id").like("bus_label", `${PREFIXE}%`);
  if (error) throw new Error(error.message);
  await supprimerVoyages(
    service,
    data.map((t) => t.id as string),
  );
  console.log(`✓ ${data.length} départ(s) de démonstration supprimé(s).`);
}

const commande = process.argv[2];
if (commande === "creer") await creer();
else if (commande === "supprimer") await supprimer();
else console.log("Usage : npm run demo:creer | npm run demo:supprimer");
