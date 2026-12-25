import { TriangleAlert } from "lucide-react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import { useAdminAction } from "@/hooks/useAdmin";
import type { WaveAlert } from "@/lib/domain/admin-types";
import { waveProblem } from "@/lib/domain/admin-view";
import { formatPhone } from "@/lib/domain/identity";
import { formatMoneyShort } from "@/lib/domain/money";
import { formatShortDateTime } from "@/lib/domain/time";
import { adminRpc } from "@/lib/rpc";

import { ActionError, CallButtons } from "./parts";

/** Argent reçu par Wave sans billet émis : l'organisateur place l'étudiant ou rembourse. */
export function WaveAlertCard({ alert: a }: { alert: WaveAlert }) {
  const regler = useAdminAction(() => adminRpc("admin_handle_wave_payment", { p_id: a.id }), {
    message: "Paiement classé",
  });
  return (
    <article className="flex flex-col gap-4 rounded-[20px] border-l-[6px] border-orange-450 bg-white p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 leading-snug">
          <h3 className="text-lg font-extrabold wrap-anywhere">{a.booker_name}</h3>
          <p className="text-sm text-muted-foreground">
            {a.bus_label} · {formatShortDateTime(a.departure_at)}
            <br />
            {formatPhone(a.booker_phone)}
          </p>
        </div>
        <p className="text-xl font-extrabold whitespace-nowrap">{formatMoneyShort(a.amount)}</p>
      </div>
      <p className="flex gap-2 leading-snug">
        <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-orange-700" />
        <span>
          {waveProblem(a.problem)}
          <span className="mt-1 block text-sm text-muted-foreground">
            Payé le {formatShortDateTime(a.paid_at)}
            {a.transaction_id && ` · transaction ${a.transaction_id}`}
          </span>
        </span>
      </p>
      <CallButtons
        phone={a.booker_phone}
        message={`Bonjour ${a.booker_name}, nous avons bien reçu votre paiement de ${formatMoneyShort(a.amount)} pour ${a.bus_label}. `}
      />
      <ActionError error={regler.error} />
      <div className="mt-auto grid gap-2 sm:grid-cols-2">
        <Link
          to={`/admin/voyages/${a.trip_id}?passager=${a.passenger_id}`}
          className="flex min-h-12 items-center justify-center rounded-xl border-2 border-navy-900/15 font-bold"
        >
          Voir la fiche
        </Link>
        <Button variant="navy" disabled={regler.isPending} onClick={() => regler.mutate()}>
          C&apos;est réglé
        </Button>
      </div>
    </article>
  );
}
