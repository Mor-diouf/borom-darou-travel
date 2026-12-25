import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";

import { currentPush, pushSupport, subscribePush, unsubscribePush } from "@/lib/push";
import { adminRpc, passengerRpc } from "@/lib/rpc";
import { ADMIN_PUSH, KEYS, read, useStored, write } from "@/lib/storage";

/** Qui est prévenu sur cet appareil : l'étudiant (KEYS.push) ou l'équipe (ADMIN_PUSH). */
type Cle = typeof KEYS.push | typeof ADMIN_PUSH;

function enregistrer(cle: Cle, p_device_token: string): Promise<unknown> {
  const appareil = { p_device_token, p_platform: "web" };
  return cle === ADMIN_PUSH
    ? adminRpc("admin_register_device", appareil)
    : passengerRpc("passenger_register_device", {
        p_session: read<string>(KEYS.session),
        ...appareil,
      });
}

/** « Me prévenir sur cet appareil » : état, et activation. */
export function usePush(cle: Cle) {
  const jeton = useStored<string>(cle);
  const activer = useMutation({
    mutationFn: async () => {
      const nouveau = await subscribePush();
      await enregistrer(cle, nouveau);
      write(cle, nouveau);
      return nouveau;
    },
  });
  // Relu à chaque affichage : la réponse à la question du navigateur le change.
  return { support: pushSupport(), jeton, activer };
}

/**
 * Appareil déjà inscrit : l'inscription est vérifiée à l'ouverture, et refaite pour
 * une nouvelle réservation ou une autre personne (`pour`).
 */
export function useRenewPush(cle: Cle, pour: string): void {
  useEffect(() => {
    if (!pour || !read(cle)) return;
    currentPush()
      .then(async (jeton) => {
        if (jeton) await enregistrer(cle, jeton);
        // Arrêté entre-temps : ne rien réécrire.
        if (read(cle)) write(cle, jeton);
      })
      .catch(() => undefined); // réseau coupé : ce sera fait à la prochaine visite
  }, [cle, pour]);
}

/** L'équipe n'est plus prévenue sur cet appareil. */
export async function stopAdminPush(): Promise<void> {
  const p_device_token = read<string>(ADMIN_PUSH);
  if (!p_device_token) return;
  write(ADMIN_PUSH, null);
  if (!read(KEYS.push)) await unsubscribePush().catch(() => undefined);
  await adminRpc("admin_unregister_device", { p_device_token }).catch(() => undefined);
}
