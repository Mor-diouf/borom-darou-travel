import "server-only";

import { headers } from "next/headers";

import { saltedHash } from "@/lib/security/hash";
import { serverEnv } from "@/lib/server/env";
import { adminClient } from "@/lib/server/supabase/admin";

/**
 * Limitation de débit (ARCHITECTURE §7.5) : compteurs en base
 * (private.rate_limits via rate_limit_hit), clés hachées avec RATE_LIMIT_SALT.
 * Aucune adresse IP ni aucun numéro en clair n'est stocké.
 */

export interface Limit {
  /** Préfixe lisible : « reserve:ip », « login:phone »… */
  bucket: string;
  /** Valeur à compter (IP, téléphone, réservation) : hachée avant stockage. */
  key: string;
  max: number;
  windowSeconds: number;
}

/** Adresse IP du visiteur (fournie par Vercel dans x-real-ip). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return (
    h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "adresse-inconnue"
  );
}

/**
 * Compte une tentative dans chaque limite et renvoie false dès qu'une limite
 * est dépassée. En cas de panne de la base, refuse (prudence) : l'action
 * aurait de toute façon échoué.
 */
export async function withinLimits(limits: Limit[]): Promise<boolean> {
  const sel = serverEnv().RATE_LIMIT_SALT;
  for (const l of limits) {
    const { data, error } = await adminClient().rpc("rate_limit_hit", {
      p_bucket: `${l.bucket}:${saltedHash(l.key, sel)}`,
      p_max: l.max,
      p_window_seconds: l.windowSeconds,
    });
    if (error || data !== true) return false;
  }
  return true;
}

export const TOO_MANY = "Trop de tentatives. Patientez quelques minutes puis réessayez.";

/** Limites de l'ARCHITECTURE §7.5. */
export const LIMITS = {
  reserveIp: (ip: string): Limit => ({ bucket: "reserve:ip", key: ip, max: 5, windowSeconds: 600 }),
  reservePhone: (phone: string): Limit => ({
    bucket: "reserve:phone",
    key: phone,
    max: 10,
    windowSeconds: 3600,
  }),
  loginIp: (ip: string): Limit => ({ bucket: "login:ip", key: ip, max: 10, windowSeconds: 900 }),
  /** Tentatives par numéro (réussies comprises) : bloque la recherche du code. */
  loginPhone: (phone: string): Limit => ({
    bucket: "login:phone",
    key: phone,
    max: 6,
    windowSeconds: 900,
  }),
  booking: (bookingId: string): Limit => ({
    bucket: "booking",
    key: bookingId,
    max: 20,
    windowSeconds: 600,
  }),
  forgotShort: (phone: string): Limit => ({
    bucket: "forgot:5min",
    key: phone,
    max: 1,
    windowSeconds: 300,
  }),
  forgotDay: (phone: string): Limit => ({
    bucket: "forgot:day",
    key: phone,
    max: 3,
    windowSeconds: 86_400,
  }),
  ratingIp: (ip: string): Limit => ({ bucket: "rating:ip", key: ip, max: 5, windowSeconds: 3600 }),
};
