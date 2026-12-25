import { useEffect } from "react";

import { DEFAULT_SETTINGS, fullBrand } from "@/lib/domain/public-types";

/** Titre de l'onglet : « Conditions de voyage · BROM DAROU TRAVEL ». */
export function usePageTitle(titre?: string) {
  useEffect(() => {
    document.title = titre
      ? `${titre} · ${DEFAULT_SETTINGS.brand_name}`
      : fullBrand(DEFAULT_SETTINGS);
  }, [titre]);
}
