import "server-only";

import { connection } from "next/server";

/**
 * Heure du serveur au moment de la requête (millisecondes).
 * `connection()` marque le rendu comme dynamique : l'heure n'est jamais
 * figée dans un rendu mis en cache. Les comptes à rebours côté navigateur
 * corrigent ensuite l'écart avec l'horloge du téléphone.
 */
export async function serverNow(): Promise<number> {
  await connection();
  return Date.now();
}
