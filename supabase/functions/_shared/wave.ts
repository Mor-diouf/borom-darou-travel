/**
 * Échanges avec Wave (https://docs.wave.com/checkout et /webhook). Aucune
 * bibliothèque : ce fichier marche dans les Edge Functions (Deno) comme dans les
 * tests (Node, tests/sql/wave.test.ts).
 */

/** Remplaçable dans les tests. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Une page de paiement, telle que Wave la décrit. */
export interface WaveSession {
  id: string;
  /** Texte : « 17000 » (le franc CFA n'a pas de décimales). */
  amount: string;
  currency: string;
  /** Notre identifiant (wave_payments.id), renvoyé tel quel. */
  client_reference: string | null;
  checkout_status: "open" | "complete" | "expired";
  payment_status: "processing" | "cancelled" | "succeeded";
  transaction_id: string | null;
  wave_launch_url: string;
  when_expires: string;
  when_completed: string | null;
}

const API = "https://api.wave.com/v1/checkout/sessions";

async function appeler<T>(
  cle: string,
  fetch: Fetch,
  chemin: string,
  methode: "GET" | "POST" = "GET",
  corps?: unknown,
): Promise<T> {
  const r = await fetch(API + chemin, {
    method: methode,
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: corps === undefined ? undefined : JSON.stringify(corps),
    signal: AbortSignal.timeout(10_000),
  });
  const texte = await r.text();
  // Le détail part dans les journaux de Supabase, jamais vers l'étudiant.
  if (!r.ok) throw new Error(`Wave ${methode} ${chemin} : ${r.status} ${texte.slice(0, 500)}`);
  return (texte ? JSON.parse(texte) : null) as T;
}

/** Ouvre une page de paiement au montant exact. Elle est valable 30 minutes. */
export function createSession(
  cle: string,
  fetch: Fetch,
  o: { amount: number; reference: string; successUrl: string; errorUrl: string },
): Promise<WaveSession> {
  return appeler(cle, fetch, "", "POST", {
    amount: String(o.amount),
    currency: "XOF",
    client_reference: o.reference,
    success_url: o.successUrl,
    error_url: o.errorUrl,
  });
}

export const getSession = (cle: string, fetch: Fetch, id: string): Promise<WaveSession> =>
  appeler(cle, fetch, `/${encodeURIComponent(id)}`);

/** Ferme une page devenue inutile, pour qu'on ne puisse plus y payer. */
export const expireSession = (cle: string, fetch: Fetch, id: string): Promise<unknown> =>
  appeler(cle, fetch, `/${encodeURIComponent(id)}/expire`, "POST");

/** Une recherche sans résultat suffit à savoir si la clé est acceptée. */
export const checkKey = (cle: string, fetch: Fetch): Promise<unknown> =>
  appeler(cle, fetch, "/search?client_reference=essai-de-connexion");

/** Montant payé, en francs CFA ; null si la page n'est pas payée. */
export function paidAmount(s: WaveSession): number | null {
  const montant = Number(s.amount);
  return s.payment_status === "succeeded" && s.currency === "XOF" && Number.isInteger(montant)
    ? montant
    : null;
}

// ---------------------------------------------------------------------------
// Signature des messages de Wave (webhook)
// ---------------------------------------------------------------------------

/** Un message plus ancien est refusé : il pourrait avoir été copié puis renvoyé. */
const TOLERANCE_S = 5 * 60;

/** Comparaison dont la durée ne dépend pas du contenu. */
function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let ecart = 0;
  for (let i = 0; i < a.length; i++) ecart |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return ecart === 0;
}

/**
 * En-tête « Wave-Signature: t=1667920421,v1=53c9… » (parfois plusieurs v1) :
 * v1 = HMAC-SHA256 de l'heure suivie du corps BRUT du message, avec le secret
 * du webhook. Seul Wave, qui connaît ce secret, peut produire la bonne valeur.
 */
export async function verifySignature(
  secret: string,
  entete: string | null,
  corps: string,
  maintenant: Date,
): Promise<boolean> {
  const morceaux = (entete ?? "").split(",").map((m) => m.trim());
  const heure = morceaux.find((m) => m.startsWith("t="))?.slice(2) ?? "";
  if (!/^\d+$/.test(heure)) return false;
  if (Math.abs(maintenant.getTime() / 1000 - Number(heure)) > TOLERANCE_S) return false;

  const octets = new TextEncoder();
  const cle = await crypto.subtle.importKey(
    "raw",
    octets.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cle, octets.encode(heure + corps));
  const attendue = Array.from(new Uint8Array(signature), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  return morceaux.some((m) => m.startsWith("v1=") && egal(m.slice(3), attendue));
}
