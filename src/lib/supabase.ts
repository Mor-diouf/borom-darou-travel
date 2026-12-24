import { createClient } from "@supabase/supabase-js";

import { env } from "./env";

/**
 * Client Supabase unique du site et de l'application.
 * Il n'utilise que la clé publique : tous les contrôles sont faits en base,
 * dans les fonctions SQL. On l'appelle presque toujours à travers rpc().
 */
export const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey);
