import { CircleCheckBig } from "lucide-react";
import { Link, useSearchParams } from "react-router";

import { Empty, PageHead } from "@/components/admin/parts";
import { ValidateCard } from "@/components/admin/validate-card";
import { WaveAlertCard } from "@/components/admin/wave-alert";
import { SectionTitle } from "@/components/ui/card";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { Tabs } from "@/components/ui/tabs";
import { useLastBackup, useToValidate, useWaveAlerts } from "@/hooks/useAdmin";
import { useNow } from "@/hooks/useNow";
import { useSettings } from "@/hooks/useSettings";
import { needsBackup } from "@/lib/domain/backup";
import { formatMoneyShort } from "@/lib/domain/money";

/**
 * Première page de l'organisateur. En mode manuel : les paiements à vérifier. Quand
 * Wave confirme tout seul : seulement les cas particuliers, et qui n'a pas encore payé.
 */
export function AValider() {
  const now = useNow();
  const auto = useSettings().wave_auto;
  const alertes = useWaveAlerts().data ?? [];
  const [params, setParams] = useSearchParams();
  const onglet = params.get("onglet") === "expirees" ? "expired" : "pending";
  const attente = useToValidate("pending");
  const expirees = useToValidate("expired");
  const sauvegarde = useLastBackup().data;
  const query = onglet === "expired" ? expirees : attente;
  const total = attente.data?.reduce((n, b) => n + b.amount, 0) ?? 0;

  return (
    <>
      <PageHead title="À valider">
        {auto ? (
          <p className="text-muted-foreground">Wave confirme les paiements tout seul.</p>
        ) : (
          total > 0 && (
            <p className="text-muted-foreground">
              À vérifier dans votre compte :{" "}
              <strong className="whitespace-nowrap text-navy-900">{formatMoneyShort(total)}</strong>
            </p>
          )
        )}
      </PageHead>
      {alertes.length > 0 && (
        <section className="space-y-3">
          <SectionTitle>Paiements reçus, à régler ({alertes.length})</SectionTitle>
          <div className="grid gap-4 lg:grid-cols-2">
            {alertes.map((a) => (
              <WaveAlertCard key={a.id} alert={a} />
            ))}
          </div>
        </section>
      )}
      <Tabs
        label="Réservations"
        value={onglet}
        onChange={(v) =>
          setParams(v === "expired" ? { onglet: "expirees" } : {}, { replace: true })
        }
        options={[
          { value: "pending", label: `En attente (${attente.data?.length ?? "…"})` },
          { value: "expired", label: `Expirées (${expirees.data?.length ?? "…"})` },
        ]}
      />
      <Loaded query={query}>
        {(bookings) =>
          bookings.length === 0 ? (
            <Empty icon={<CircleCheckBig aria-hidden />}>
              <p className="font-semibold">
                {onglet === "expired"
                  ? "Aucune réservation expirée."
                  : auto
                    ? "Personne n'est en train de payer."
                    : "Tout est à jour."}
              </p>
              <p className="text-muted-foreground">
                {onglet === "pending"
                  ? "Les nouvelles réservations apparaissent ici toutes seules."
                  : "Une réservation expirée reste validable jusqu'au lendemain du départ."}
              </p>
            </Empty>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {bookings.map((b) => (
                <ValidateCard key={b.id} booking={b} now={now} />
              ))}
            </div>
          )
        }
      </Loaded>
      {sauvegarde !== undefined && needsBackup(sauvegarde, now) && (
        <Notice tone="info">
          Pensez à{" "}
          <Link to="/admin/reglages/sauvegarde" className="font-bold underline">
            télécharger une sauvegarde
          </Link>
          , une fois par semaine.
        </Notice>
      )}
    </>
  );
}
