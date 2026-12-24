/**
 * Outils des tests en ligne (projet Supabase de TEST, .env.test).
 * Chaque fichier crée ses propres comptes et voyages (« TEST-… ») et les
 * efface à la fin avec cleanup().
 */
import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { creerVoyage, supprimerVoyages, type VoyageTest } from "../../scripts/voyage-test";

const url = process.env.VITE_SUPABASE_URL!;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

/** Un visiteur du site : la clé publique, sans compte. */
export const anon = createClient(url, anonKey, opts);
/** Clé secrète : prépare et contrôle les données. */
export const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);

const users: string[] = [];
const trips: string[] = [];

/** Crée un compte, l'inscrit dans l'équipe (sauf rôle null) et le connecte. */
export async function signedIn(role: "owner" | "agent" | null): Promise<SupabaseClient> {
  const email = `test-${randomUUID()}@example.com`;
  const password = `Test-${randomUUID()}`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  users.push(data.user.id);
  if (role) {
    const { error: e } = await service
      .from("admins")
      .insert({ user_id: data.user.id, role, display_name: `Test ${role}` });
    if (e) throw e;
  }
  const client = createClient(url, anonKey, opts);
  const { error: e2 } = await client.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  return client;
}

/** Voyage publié « TEST-… », dans 10 jours. */
export async function createTrip(v: Partial<VoyageTest> = {}): Promise<string> {
  const id = await creerVoyage(service, {
    bus: `TEST-${randomUUID().slice(0, 8)}`,
    origin: "Ziguinchor",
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
