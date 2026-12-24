import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { serverEnv } from "@/lib/server/env";

/**
 * Client Supabase avec la clé SECRÈTE (service_role). Serveur uniquement :
 * appelle les fonctions passager (passenger_*), la limitation de débit et
 * les notes. Ne jamais l'exposer au navigateur ni l'utiliser pour lire des
 * données au nom d'un administrateur connecté.
 */
let client: SupabaseClient | undefined;

export function adminClient(): SupabaseClient {
  if (client) return client;
  const env = serverEnv();
  client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
