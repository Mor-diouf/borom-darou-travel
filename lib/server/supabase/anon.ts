import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env/public";

/**
 * Client Supabase avec la clé PUBLIQUE, sans session : lectures publiques
 * (get_public_*), soumises aux mêmes droits que n'importe quel visiteur.
 */
let client: SupabaseClient | undefined;

export function anonClient(): SupabaseClient {
  if (client) return client;
  const env = publicEnv();
  client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
