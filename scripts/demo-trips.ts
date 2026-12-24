/**
 * Départs de DÉMONSTRATION pour essayer le portail public avant l'existence
 * de l'administration (Phase 5) :
 *
 *   npm run demo:creer      → crée 2 départs publiés « DÉMO-… » (aller et retour)
 *   npm run demo:supprimer  → supprime tous les départs « DÉMO-… » et leurs réservations
 *
 * Utilise .env.local (projet de développement). Refuse de tourner si l'URL
 * ne correspond pas à SUPABASE_TEST_PROJECT_REF de .env.test : jamais en production.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { createClient } from "@supabase/supabase-js";

const PREFIXE = "DÉMO-";

function lireEnv(fichier: string): Record<string, string | undefined> {
  if (!existsSync(fichier)) throw new Error(`Fichier ${fichier} introuvable.`);
  return parseEnv(readFileSync(fichier, "utf8")) as Record<string, string | undefined>;
}

const env = lireEnv(".env.local");
const refTest = existsSync(".env.test")
  ? lireEnv(".env.test").SUPABASE_TEST_PROJECT_REF
  : undefined;
const url = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co/.exec(url)?.[1];
if (!ref || !refTest || ref !== refTest) {
  throw new Error(
    "Arrêt par sécurité : le projet de .env.local doit être le projet de développement/test déclaré dans .env.test (SUPABASE_TEST_PROJECT_REF).",
  );
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY!, opts);

async function creer() {
  // Compte owner temporaire : admin_create_trip exige un administrateur connecté.
  const email = `demo-${randomUUID()}@example.com`;
  const password = `Demo-${randomUUID()}`;
  const { data: u, error: e1 } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (e1) throw e1;
  try {
    const { error: e2 } = await service
      .from("admins")
      .insert({ user_id: u.user.id, role: "owner", display_name: "Démonstration" });
    if (e2) throw e2;
    const owner = createClient(url, env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, opts);
    const { error: e3 } = await owner.auth.signInWithPassword({ email, password });
    if (e3) throw e3;

    const jour = 86_400_000;
    for (const [origin, dans, capacite] of [
      ["Ziguinchor", 7, 20],
      ["Dakar", 9, 12],
    ] as const) {
      const depart = new Date(Math.floor((Date.now() + dans * jour) / 3_600_000) * 3_600_000);
      depart.setUTCHours(origin === "Ziguinchor" ? 19 : 17, 30, 0, 0);
      const { data, error } = await owner.rpc("admin_create_trip", {
        p_payload: {
          bus_label: `${PREFIXE}${origin === "Ziguinchor" ? "Bus 1" : "Bus 2"}`,
          origin,
          departure_at: depart.toISOString(),
          capacity: capacite,
          is_published: true,
        },
      });
      if (error) throw new Error(`${error.message} ${error.details ?? ""}`);
      console.log(
        `✓ Départ créé : ${origin}, ${capacite} places → /voyages/${(data as { id: string }).id}`,
      );
    }
  } finally {
    await service.from("admins").delete().eq("user_id", u.user.id);
    await service.auth.admin.deleteUser(u.user.id);
  }
}

async function supprimer() {
  const { data: trips, error } = await service
    .from("trips")
    .select("id, bus_label")
    .like("bus_label", `${PREFIXE}%`);
  if (error) throw error;
  const ids = (trips ?? []).map((t) => t.id as string);
  if (!ids.length) return console.log("Aucun départ de démonstration.");

  const { data: ps } = await service.from("passengers").select("id, booking_id").in("trip_id", ids);
  const pids = (ps ?? []).map((p) => p.id as string);
  const bids = [...new Set((ps ?? []).map((p) => p.booking_id as string))];
  await service
    .from("trip_seats")
    .update({ passenger_id: null, assigned_at: null })
    .in("trip_id", ids);
  if (pids.length) {
    await service.from("payment_allocations").delete().in("passenger_id", pids);
    await service.from("refunds").delete().in("passenger_id", pids);
    await service.from("declaration_passengers").delete().in("passenger_id", pids);
    await service.from("passenger_moves").delete().in("passenger_id", pids);
  }
  if (bids.length) {
    await service.from("payments").delete().in("booking_id", bids);
    await service.from("payment_declarations").delete().in("booking_id", bids);
  }
  await service.from("notifications").delete().in("trip_id", ids);
  if (pids.length) await service.from("passengers").delete().in("id", pids);
  if (bids.length) {
    await service.from("notifications").delete().in("booking_id", bids);
    await service.from("bookings").delete().in("id", bids);
  }
  const { error: e } = await service.from("trips").delete().in("id", ids);
  if (e) throw e;
  console.log(`✓ ${ids.length} départ(s) de démonstration supprimé(s), avec leurs réservations.`);
}

const commande = process.argv[2];
if (commande === "creer") await creer();
else if (commande === "supprimer") await supprimer();
else console.log("Usage : npm run demo:creer | npm run demo:supprimer");
