import { useQuery } from "@tanstack/react-query";

import { DEFAULT_SETTINGS, type PublicSettings } from "@/lib/domain/public-types";
import { env } from "@/lib/env";
import { rpc } from "@/lib/rpc";

/**
 * Réglages publics (marque, contacts, montants). Tant qu'ils ne sont pas
 * chargés, on renvoie les valeurs par défaut : l'en-tête s'affiche tout de suite.
 */
export function useSettings(): PublicSettings {
  const { data } = useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const recus = await rpc<Partial<PublicSettings> | null>("get_public_settings");
      return { ...DEFAULT_SETTINGS, ...recus };
    },
    staleTime: 5 * 60_000,
  });
  return data ?? DEFAULT_SETTINGS;
}

/** Photo du responsable (Supabase Storage), ou la photo par défaut. */
export function managerPhotoUrl(s: Pick<PublicSettings, "manager_photo_path">): string {
  if (!s.manager_photo_path) return "/brand/portrait-defaut.webp";
  const chemin = s.manager_photo_path.split("/").map(encodeURIComponent).join("/");
  return `${env.supabaseUrl}/storage/v1/object/public/public-assets/${chemin}`;
}
