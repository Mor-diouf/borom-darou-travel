import { useMemo, useSyncExternalStore } from "react";

/**
 * Petites données gardées sur l'appareil : jeton de « Mes billets », code pas
 * encore noté, dernières fiches lues (pour les revoir sans réseau).
 *
 * localStorage suffit sur le site comme dans l'application Android, qui le
 * conserve tant que l'utilisateur n'efface pas les données de l'application.
 */
export const KEYS = {
  session: "bdt.session",
  bookings: "bdt.billets",
  codes: "bdt.codes",
  /** Présent : ce téléphone est prévenu quand les billets sont prêts (hooks/usePush.ts). */
  push: "bdt.notifications",
} as const;

/** La même chose pour l'équipe. À part : « Mes billets » ne doit pas l'effacer. */
export const ADMIN_PUSH = "bdt.admin.notifications";

type Key = (typeof KEYS)[keyof typeof KEYS] | typeof ADMIN_PUSH;

const abonnes = new Set<() => void>();

function brut(key: Key): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // navigation privée stricte : on fait sans
  }
}

export function read<T>(key: Key): T | null {
  try {
    return JSON.parse(brut(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** Écrit une valeur, ou l'efface avec null. */
export function write(key: Key, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Stockage plein ou interdit : l'application marche quand même, sans mémoire.
  }
  abonnes.forEach((prevenir) => prevenir());
}

function abonner(prevenir: () => void) {
  abonnes.add(prevenir);
  window.addEventListener("storage", prevenir); // modifié dans un autre onglet
  return () => {
    abonnes.delete(prevenir);
    window.removeEventListener("storage", prevenir);
  };
}

/** Lit une valeur et suit ses changements. */
export function useStored<T>(key: Key): T | null {
  const texte = useSyncExternalStore(abonner, () => brut(key));
  return useMemo(() => (texte === null ? null : read<T>(key)), [key, texte]);
}
