"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Actualisation douce (ARCHITECTURE §11.3, repli sans temps réel) : relit la
 * page serveur toutes les `intervalMs`, en pause quand l'onglet est caché,
 * et immédiatement au retour sur l'onglet.
 */
export function useAutoRefresh(intervalMs: number, enabled = true) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    const relire = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const id = setInterval(relire, intervalMs);
    document.addEventListener("visibilitychange", relire);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", relire);
    };
  }, [router, intervalMs, enabled]);
}

export function AutoRefresh({ intervalMs = 30_000 }: { intervalMs?: number }) {
  useAutoRefresh(intervalMs);
  return null;
}
