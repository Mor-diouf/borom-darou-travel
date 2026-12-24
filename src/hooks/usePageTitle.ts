import { useEffect } from "react";

const SITE = "BOROM DAROU TRAVEL";

/** Titre de l'onglet : « Conditions de voyage · BOROM DAROU TRAVEL ». */
export function usePageTitle(titre?: string) {
  useEffect(() => {
    document.title = titre ? `${titre} · ${SITE}` : `${SITE} · UASZ — Caravanes étudiantes`;
  }, [titre]);
}
