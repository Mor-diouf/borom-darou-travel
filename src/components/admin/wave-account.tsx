import { useMutation } from "@tanstack/react-query";

import { ActionError, Checks, StatePill } from "@/components/admin/parts";
import { Button, ButtonAnchor } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { useAdminAction } from "@/hooks/useAdmin";
import { wavePaymentUrl } from "@/lib/domain/amounts";
import { adminRpc, waveRpc } from "@/lib/rpc";

/** Réponse de « tester » (supabase/functions/_shared/checkout.ts). */
interface Essai {
  cle: "ok" | "refusee" | "absente";
  webhook: boolean;
  site: boolean;
}

/** Réglages : relier le compte Wave Business, ou revenir à la validation manuelle. */
export function WaveAccount({ auto, link }: { auto: boolean; link: string | null }) {
  const changer = useAdminAction(
    (wave_auto: boolean) => adminRpc("admin_update_settings", { p_payload: { wave_auto } }),
    { message: "Mode de paiement enregistré" },
  );
  const tester = useMutation({
    mutationFn: async () => {
      const r = await waveRpc<Essai>("tester");
      // Tout est prêt : le paiement automatique est activé dans la foulée.
      if (!auto && r.cle === "ok" && r.webhook && r.site) await changer.mutateAsync(true);
      return r;
    },
  });
  const r = tester.data;
  const points = r && [
    {
      ok: r.cle === "ok",
      name: "Clé du compte Wave",
      detail: r.cle === "refusee" ? "refusée par Wave" : "absente",
    },
    { ok: r.webhook, name: "Messages de Wave (webhook)", detail: "secret absent" },
    { ok: r.site, name: "Adresse du site", detail: "absente ou sans https://" },
  ];
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionTitle>Compte Wave</SectionTitle>
        <StatePill on={auto}>
          {auto ? "Relié : paiement automatique" : "Validation manuelle"}
        </StatePill>
      </div>
      <p className="leading-snug text-muted-foreground">
        {auto
          ? "Wave confirme chaque paiement : les billets partent tout seuls. Seuls les cas particuliers apparaissent dans « À valider »."
          : "Les étudiants paient avec votre lien Wave, au montant exact, et vous vérifiez chaque paiement. Une fois votre compte Wave Business relié, les billets partiront tout seuls."}
      </p>
      {!auto &&
        (link ? (
          <ButtonAnchor variant="outline" size="sm" href={wavePaymentUrl(link, 100)}>
            Essayer mon lien avec 100 F
          </ButtonAnchor>
        ) : (
          <Notice tone="warning">
            Ajoutez votre lien Wave ci-dessous : sans lui, aucune caravane ne peut être publiée.
          </Notice>
        ))}
      {points && <Checks items={points} />}
      {points?.some((p) => !p.ok) && (
        <Notice tone="warning">
          La marche à suivre est décrite pas à pas dans le guide docs/WAVE.md du projet.
        </Notice>
      )}
      <ActionError error={tester.error ?? changer.error} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          variant={auto ? "outline" : "wave"}
          disabled={tester.isPending}
          onClick={() => tester.mutate()}
        >
          {tester.isPending
            ? "Vérification…"
            : auto
              ? "Tester la connexion"
              : "Relier mon compte Wave"}
        </Button>
        {auto && (
          <Button
            variant="ghost"
            disabled={changer.isPending}
            onClick={() => changer.mutate(false)}
          >
            Revenir à la validation manuelle
          </Button>
        )}
      </div>
    </Card>
  );
}
