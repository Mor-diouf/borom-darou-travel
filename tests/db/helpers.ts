/**
 * Outils des tests en ligne (projet Supabase de TEST, .env.test).
 * Chaque fichier crée ses propres comptes et voyages (« TEST-… ») et les
 * efface à la fin avec cleanup().
 */
import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  compteTemporaire,
  creerVoyage,
  supprimerVoyages,
  type VoyageTest,
} from "../../scripts/voyage-test";

const url = process.env.VITE_SUPABASE_URL!;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

/** Un visiteur du site : la clé publique, sans compte. */
export const anon = createClient(url, anonKey, opts);
/** Clé secrète : prépare et contrôle les données. */
export const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);

const users: string[] = [];
const trips: string[] = [];

/** Compte de l'équipe (ou sans rôle : null), connecté. */
export async function signedIn(role: "owner" | "agent" | null): Promise<SupabaseClient> {
  const { id, client } = await compteTemporaire(service, role);
  users.push(id);
  return client;
}

/** Un seul responsable par fichier de test : il crée tous les voyages. */
let responsable: Promise<SupabaseClient> | undefined;

/** Voyage publié « TEST-… », dans 10 jours. */
export async function createTrip(v: Partial<VoyageTest> = {}): Promise<string> {
  responsable ??= signedIn("owner");
  const id = await creerVoyage(await responsable, {
    bus: `TEST-${randomUUID().slice(0, 8)}`,
    universite: "ziguinchor",
    sens: "from_campus",
    depart: new Date(Date.now() + 10 * 86_400_000),
    capacite: 10,
    ...v,
  });
  trips.push(id);
  return id;
}

/** Efface tout ce que ce fichier de test a créé. */
export async function cleanup(): Promise<void> {
  await supprimerVoyages(service, trips.splice(0));
  for (const id of users.splice(0)) await service.auth.admin.deleteUser(id);
}
