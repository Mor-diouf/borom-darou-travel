import { useMutation } from "@tanstack/react-query";

import { ActionError, Checks, PageHead, StatePill } from "@/components/admin/parts";
import { IphoneSteps } from "@/components/info/iphone-steps";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { toast } from "@/components/ui/toast";
import { useAdmin, useAdminAction, useAdminSettings } from "@/hooks/useAdmin";
import { stopAdminPush, usePush } from "@/hooks/usePush";
import { adminRpc, notificationsRpc } from "@/lib/rpc";
import { ADMIN_PUSH } from "@/lib/storage";

/** Réglages : notifications de cet appareil (toute l'équipe), et WhatsApp (responsable). */
export function Notifications() {
  const { isOwner } = useAdmin();
  const reglages = useAdminSettings();
  return (
    <>
      <PageHead title="Notifications" />
      <CetAppareil />
      {isOwner && (
        <Loaded query={reglages}>{(r) => <WhatsApp actif={r.whatsapp_enabled} />}</Loaded>
      )}
    </>
  );
}

function CetAppareil() {
  const { support, jeton, activer } = usePush(ADMIN_PUSH);
  const actif = support === "ok" && jeton !== null;
  const essayer = useMutation({
    mutationFn: async () => {
      // Première fois : l'appareil est inscrit, puis l'essai part tout de suite.
      const appareil = jeton ?? (await activer.mutateAsync());
      await notificationsRpc("essai", { appareil });
    },
    onSuccess: () => toast("Notification d'essai envoyée"),
  });
  const arreter = useMutation({
    mutationFn: stopAdminPush,
    onSuccess: () => toast("Notifications arrêtées sur cet appareil"),
  });
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionTitle>Sur cet appareil</SectionTitle>
        <StatePill on={actif}>{actif ? "Activées" : "Désactivées"}</StatePill>
      </div>
      <p className="leading-snug text-muted-foreground">
        Une notification à chaque nouvelle réservation, même si le site est fermé ou si vous êtes
        déconnecté. À activer sur chaque téléphone ou ordinateur de l&apos;équipe.
      </p>
      {support === "iphone" && (
        <Notice tone="info" title="D'abord, sur votre iPhone">
          <IphoneSteps>
            Ouvrez le site depuis cette icône, connectez-vous, puis revenez sur cette page.
          </IphoneSteps>
        </Notice>
      )}
      {support === "refusee" && (
        <Notice tone="warning" title="Les notifications sont bloquées">
          Dans votre navigateur, ouvrez les réglages de ce site (à gauche de l&apos;adresse),
          autorisez les notifications, puis rechargez la page.
        </Notice>
      )}
      {support === "non" && (
        <Notice tone="warning">
          Ce navigateur ne reçoit pas de notifications. Ouvrez le site avec Chrome.
        </Notice>
      )}
      <ActionError error={essayer.error} />
      {support === "ok" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            variant={actif ? "outline" : "primary"}
            disabled={essayer.isPending}
            onClick={() => essayer.mutate()}
          >
            {essayer.isPending
              ? "Un instant…"
              : actif
                ? "Envoyer un essai"
                : "Activer sur cet appareil"}
          </Button>
          {actif && (
            <Button variant="ghost" disabled={arreter.isPending} onClick={() => arreter.mutate()}>
              Arrêter sur cet appareil
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

/** Réponse de « whatsapp » (supabase/functions/_shared/notifications.ts). */
interface EssaiWhatsApp {
  secrets: boolean;
  accepte: boolean;
}

function WhatsApp({ actif }: { actif: boolean }) {
  const changer = useAdminAction(
    (whatsapp_enabled: boolean) =>
      adminRpc("admin_update_settings", { p_payload: { whatsapp_enabled } }),
    { message: "Envoi par WhatsApp enregistré" },
  );
  const verifier = useMutation({
    mutationFn: async () => {
      const r = await notificationsRpc<EssaiWhatsApp>("whatsapp");
      if (!actif && r.accepte) await changer.mutateAsync(true);
      return r;
    },
  });
  const r = verifier.data;
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionTitle>Messages WhatsApp</SectionTitle>
        <StatePill on={actif}>{actif ? "Activés" : "Facultatif"}</StatePill>
      </div>
      <p className="leading-snug text-muted-foreground">
        Chaque étudiant reçoit son code et la validation de ses billets par WhatsApp. Celui qui a
        perdu son code en demande un nouveau tout seul. Il faut un compte WhatsApp Business chez
        Meta, qui facture chaque message.
      </p>
      {r && (
        <Checks
          items={[
            { ok: r.secrets, name: "Clés WhatsApp", detail: "absentes" },
            { ok: r.accepte, name: "Compte et numéro", detail: "refusés par Meta" },
          ]}
        />
      )}
      {r && !r.accepte && (
        <Notice tone="warning">
          La marche à suivre est décrite pas à pas dans le guide docs/NOTIFICATIONS.md du projet.
        </Notice>
      )}
      <ActionError error={verifier.error ?? changer.error} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="outline" disabled={verifier.isPending} onClick={() => verifier.mutate()}>
          {verifier.isPending ? "Vérification…" : actif ? "Vérifier" : "Activer WhatsApp"}
        </Button>
        {actif && (
          <Button
            variant="ghost"
            disabled={changer.isPending}
            onClick={() => changer.mutate(false)}
          >
            Ne plus envoyer par WhatsApp
          </Button>
        )}
      </div>
    </Card>
  );
}
