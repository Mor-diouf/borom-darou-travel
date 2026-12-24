import { CircleCheckBig } from "lucide-react";
import { useSearchParams } from "react-router";

import { Empty, Loaded, PageHead } from "@/components/admin/parts";
import { ValidateCard } from "@/components/admin/validate-card";
import { Tabs } from "@/components/ui/tabs";
import { useToValidate } from "@/hooks/useAdmin";
import { useNow } from "@/hooks/useNow";
import { formatMoneyShort } from "@/lib/domain/money";

/** Première page de l'organisateur : les paiements à vérifier. */
export function AValider() {
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const onglet = params.get("onglet") === "expirees" ? "expired" : "pending";
  const attente = useToValidate("pending");
  const expirees = useToValidate("expired");
  const query = onglet === "expired" ? expirees : attente;
  const total = attente.data?.reduce((n, b) => n + b.amount, 0) ?? 0;

  return (
    <>
      <PageHead title="À valider">
        {total > 0 && (
          <p className="text-muted-foreground">
            À vérifier dans votre compte :{" "}
            <strong className="whitespace-nowrap text-navy-900">{formatMoneyShort(total)}</strong>
          </p>
        )}
      </PageHead>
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
                {onglet === "pending" ? "Tout est à jour." : "Aucune réservation expirée."}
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
    </>
  );
}
