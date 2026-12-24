import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";

import { publicEnv } from "@/lib/env/public";
import {
  DEFAULT_SETTINGS,
  type PublicSettings,
  type PublicTrip,
  type PublicTripDetail,
} from "@/lib/domain/public-types";
import { anonClient } from "@/lib/server/supabase/anon";

/**
 * Lectures publiques. Aucune ne renvoie de nom ni de téléphone de passager.
 *  - Réglages et notes : mis en cache quelques minutes (étiquettes
 *    « public-settings » et « ratings », invalidées par l'administration).
 *  - Voyages : toujours lus à la demande (places libres en direct).
 */

export const SETTINGS_TAG = "public-settings";
export const RATINGS_TAG = "ratings";

export async function getPublicSettings(): Promise<PublicSettings> {
  "use cache";
  cacheLife("minutes");
  cacheTag(SETTINGS_TAG);
  const { data, error } = await anonClient().rpc("get_public_settings");
  if (error) throw new Error(`Lecture des réglages impossible : ${error.message}`);
  return { ...DEFAULT_SETTINGS, ...((data ?? {}) as Partial<PublicSettings>) };
}

export async function getRatingStats(): Promise<{ count: number; average: number }> {
  "use cache";
  cacheLife("minutes");
  cacheTag(RATINGS_TAG);
  const { data, error } = await anonClient().rpc("get_public_rating_stats");
  if (error) throw new Error(`Lecture des notes impossible : ${error.message}`);
  const r = (data ?? {}) as { count?: number; average?: number | string };
  return { count: Number(r.count ?? 0), average: Number(r.average ?? 0) };
}

/** Voyages ouverts à la réservation, lus à chaque requête. */
export async function getOpenTrips(): Promise<PublicTrip[]> {
  await connection();
  const { data, error } = await anonClient().rpc("get_public_trips");
  if (error) throw new Error(`Lecture des voyages impossible : ${error.message}`);
  return (data ?? []) as PublicTrip[];
}

/** Un voyage (uuid ou ancien identifiant), null s'il n'existe pas ou n'est pas publié. */
export async function getTrip(ref: string): Promise<PublicTripDetail | null> {
  await connection();
  if (!ref || ref.length > 100) return null;
  const { data, error } = await anonClient().rpc("get_public_trip", { p_trip_ref: ref });
  if (error) throw new Error(`Lecture du voyage impossible : ${error.message}`);
  return (data ?? null) as PublicTripDetail | null;
}

/** Adresse publique de la photo du responsable (Storage), ou la photo par défaut. */
export function managerPhotoUrl(s: Pick<PublicSettings, "manager_photo_path">): string {
  if (!s.manager_photo_path) return "/brand/portrait-defaut.webp";
  const chemin = s.manager_photo_path.split("/").map(encodeURIComponent).join("/");
  return `${publicEnv().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/public-assets/${chemin}`;
}
