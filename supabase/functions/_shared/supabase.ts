/** Appels à la base avec la clé secrète, et réponses HTTP communes aux fonctions. */
import type { Fetch } from "./wave.ts";

/** Variables lues par les fonctions. Les trois premières sont fournies par Supabase. */
export interface Env {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SECRET_KEYS?: string;
  WAVE_API_KEY?: string;
  WAVE_WEBHOOK_SECRET?: string;
  /** Adresse du site, sans « / » à la fin : https://… */
  SITE_URL?: string;
  // WhatsApp automatique (facultatif)
  WA_TOKEN?: string;
  WA_PHONE_ID?: string;
  WA_VERSION?: string;
  WA_LANGUAGE?: string;
  WA_CODE_TEMPLATE?: string;
  WA_VALIDATION_TEMPLATE?: string;
}

/**
 * Clé secrète du projet. Les projets récents reçoivent SUPABASE_SECRET_KEYS (un
 * objet JSON) ; les plus anciens SUPABASE_SERVICE_ROLE_KEY, que Supabase retire
 * début 2027.
 */
export function cleSecrete(env: Env): string {
  const cles = JSON.parse(env.SUPABASE_SECRET_KEYS || "{}") as Record<string, string>;
  const cle = cles["default"] ?? env.SUPABASE_SERVICE_ROLE_KEY;
  if (!cle) throw new Error("Clé secrète Supabase absente.");
  return cle;
}

export async function requete<T>(env: Env, fetch: Fetch, chemin: string, corps?: unknown) {
  const cle = cleSecrete(env);
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${chemin}`, {
    method: corps === undefined ? "GET" : "POST",
    headers: {
      apikey: cle,
      // Seules les anciennes clés, qui sont des jetons JWT, vont aussi ici.
      ...(cle.startsWith("sb_") ? {} : { Authorization: `Bearer ${cle}` }),
      "Content-Type": "application/json",
    },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  const texte = await r.text();
  if (!r.ok) throw new Error(`Base ${chemin} : ${r.status} ${texte.slice(0, 500)}`);
  return (texte ? JSON.parse(texte) : null) as T;
}

/** Appelle une fonction SQL system_*. */
export const rpc = <T>(env: Env, fetch: Fetch, nom: string, params: Record<string, unknown>) =>
  requete<T>(env, fetch, `rpc/${nom}`, params);

/** Rôle du membre de l'équipe connecté sur le site, ou null. Vérifié auprès de Supabase. */
export async function roleEquipe(
  env: Env,
  fetch: Fetch,
  autorisation: string | null,
): Promise<"owner" | "agent" | null> {
  const compte = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: cleSecrete(env), Authorization: autorisation ?? "" },
  });
  if (!compte.ok) return null;
  const { id } = (await compte.json()) as { id: string };
  if (!UUID.test(id)) return null;
  const roles = await requete<{ role: "owner" | "agent" }[]>(
    env,
    fetch,
    `admins?select=role&user_id=eq.${id}&is_active=is.true`,
  );
  return roles[0]?.role ?? null;
}

/** Le site et l'application appellent ces fonctions depuis une autre adresse. */
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (corps: unknown, status = 200): Response =>
  new Response(JSON.stringify(corps), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
