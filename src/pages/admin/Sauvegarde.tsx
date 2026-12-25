import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";

import { ActionError, PageHead } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { toast } from "@/components/ui/toast";
import { useAdmin, useLastBackup } from "@/hooks/useAdmin";
import { useNow } from "@/hooks/useNow";
import { saveFile } from "@/lib/browser";
import { backupName, needsBackup } from "@/lib/domain/backup";
import { formatShortDateTime } from "@/lib/domain/time";
import { isNative } from "@/lib/native";
import { adminRpc } from "@/lib/rpc";

/** Réglages : télécharger toutes les données du site (responsable seulement). */
export function Sauvegarde() {
  const { isOwner } = useAdmin();
  const now = useNow();
  const derniere = useLastBackup();
  const queryClient = useQueryClient();
  const telecharger = useMutation({
    mutationFn: async () => {
      const donnees = await adminRpc<{ at: string }>("admin_backup");
      saveFile(
        new File([JSON.stringify(donnees)], backupName(donnees.at), { type: "application/json" }),
      );
    },
    onSuccess: () => {
      toast("Sauvegarde téléchargée");
      void queryClient.invalidateQueries({ queryKey: ["admin", "sauvegarde"] });
    },
  });
  if (!isOwner) return <Notice tone="info">La sauvegarde est réservée au responsable.</Notice>;
  return (
    <>
      <PageHead title="Sauvegarde" />
      <Card className="space-y-4">
        <SectionTitle>Garder une copie de vos données</SectionTitle>
        <p className="leading-snug text-muted-foreground">
          Un seul fichier contient les voyages, les réservations, les passagers, les tarifs et les
          réglages. Il permet de tout remettre après une fausse manœuvre. Faites-en un chaque
          semaine, et la veille de chaque départ.
        </p>
        <Loaded query={derniere}>
          {(date) => (
            <Notice tone={needsBackup(date, now) ? "warning" : "success"}>
              {date
                ? `Dernière sauvegarde : ${formatShortDateTime(date)}.`
                : "Aucune sauvegarde pour l'instant."}
            </Notice>
          )}
        </Loaded>
        <ActionError error={telecharger.error} />
        {isNative ? (
          <Notice tone="info">
            Pour enregistrer le fichier, ouvrez le site dans Chrome, sur ce téléphone ou sur un
            ordinateur.
          </Notice>
        ) : (
          <Button block disabled={telecharger.isPending} onClick={() => telecharger.mutate()}>
            <Download aria-hidden />
            {telecharger.isPending ? "Préparation…" : "Télécharger une sauvegarde"}
          </Button>
        )}
      </Card>
      <Notice tone="warning" title="Ce fichier est confidentiel">
        Il contient les noms et les numéros des étudiants. Ne l&apos;envoyez à personne : gardez-le
        sur votre ordinateur, une clé USB ou votre espace en ligne personnel.
      </Notice>
    </>
  );
}
