import { Ellipsis, Hourglass, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { useAdminAction, useAdminTrips } from "@/hooks/useAdmin";
import { useSettings } from "@/hooks/useSettings";
import type { ToValidate } from "@/lib/domain/admin-view";
import { timeLeft } from "@/lib/domain/deadlines";
import { formatPhone } from "@/lib/domain/identity";
import { formatMoneyShort } from "@/lib/domain/money";
import { DIRECTION_LABELS } from "@/lib/domain/public-types";
import { formatShortDateTime, HOUR_MS } from "@/lib/domain/time";
import { adminRpc } from "@/lib/rpc";
import { cn } from "@/lib/utils";

import { AmountReceived } from "./amount-received";
import { ReasonForm, TransferForm } from "./forms";
import { ActionError, CallButtons } from "./parts";

type Vue = "menu" | "partie" | "transferer" | "refuser";
const TITRES: Record<Vue, string> = {
  menu: "Que faire ?",
  partie: "Valider une partie",
  transferer: "Changer de bus",
  refuser: "Refuser la réservation",
};

/** Une réservation à valider : ce qu'il faut chercher dans Wave, et un bouton. */
export function ValidateCard({ booking, now }: { booking: ToValidate; now: Date }) {
  const auto = useSettings().wave_auto;
  const [vue, setVue] = useState<Vue | null>(null);
  const [choix, setChoix] = useState<string[]>([]);
  const p = booking.passengers[0]!;
  // Le choix de l'étudiant, qu'il peut encore changer, tant qu'on n'a rien corrigé ici.
  const [recu, setRecu] = useState<boolean | null>(null);
  const acompte = recu ?? p.pay_deposit;
  const n = booking.passengers.length;
  const reste = timeLeft(booking.until, now);
  const presse = booking.until.getTime() - now.getTime() < HOUR_MS;

  // Expirée : la place a été libérée. Reste-t-il de quoi la reprendre ?
  const libres = useAdminTrips().data?.find((t) => t.id === p.trip_id)?.free_seats;
  const plein = !reste && libres !== undefined && libres < n;

  const valider = useAdminAction(
    (ids: string[] | null) =>
      adminRpc<{ validated: number; already: boolean }>("admin_validate", {
        p_booking_id: booking.id,
        p_passenger_ids: ids,
        p_deposit: acompte,
      }),
    {
      message: (r) =>
        r.already
          ? "Cette réservation était déjà validée"
          : `${booking.booker_name} : ${r.validated > 1 ? `${r.validated} billets envoyés` : "billet envoyé"}`,
      onDone: () => setVue(null),
    },
  );
  const message = `Bonjour ${booking.booker_name}, au sujet de votre réservation ${p.bus_label} du ${formatShortDateTime(p.departure_at)} : `;

  return (
    <article className="flex flex-col gap-4 rounded-[20px] bg-white p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg leading-snug font-extrabold wrap-anywhere">
            {booking.booker_name}
          </h2>
          <p className="text-sm leading-snug text-muted-foreground">
            {p.bus_label} · {p.university} · {DIRECTION_LABELS[p.direction]}
            <br />
            {formatShortDateTime(p.departure_at)}
          </p>
        </div>
        <span
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-bold whitespace-nowrap",
            presse ? "bg-error-soft text-error" : "bg-warning-soft text-warning",
          )}
        >
          <Hourglass aria-hidden className="size-4" /> {reste ?? "Expirée"}
        </span>
      </div>

      <dl className="grid grid-cols-[1fr_auto] gap-3 rounded-xl bg-sky-50 p-3.5">
        <div>
          <dt className="text-sm text-muted-foreground">
            À recevoir{p.pay_deposit && p.deposit < p.price && " (acompte)"}
          </dt>
          <dd className="text-xl font-extrabold whitespace-nowrap">
            {formatMoneyShort(booking.amount)}
          </dd>
        </div>
        <div className="text-right">
          <dt className="text-sm text-muted-foreground">Payé depuis</dt>
          <dd className="font-bold whitespace-nowrap tabular-nums">{formatPhone(booking.payer)}</dd>
        </div>
        {p.payment_reference && (
          <div className="col-span-2 border-t border-[#d8e5f1] pt-2 text-sm wrap-anywhere">
            Référence : <strong>{p.payment_reference}</strong>
          </div>
        )}
      </dl>
      {p.reference_reused && (
        <p className="flex gap-2 text-sm font-semibold text-warning">
          <TriangleAlert aria-hidden className="size-5 shrink-0" />
          Cette référence figure déjà sur une autre réservation.
        </p>
      )}

      <ul className="space-y-1 text-[15px] leading-snug">
        {booking.passengers.map((x) => (
          <li key={x.id} className="flex justify-between gap-3">
            <span className="min-w-0 font-semibold wrap-anywhere">{x.full_name}</span>
            <span className="text-right text-muted-foreground">{x.stop}</span>
          </li>
        ))}
      </ul>
      {!reste && libres !== undefined && (
        <p className={cn("text-sm font-semibold", plein ? "text-destructive" : "text-success")}>
          {plein
            ? "Plus assez de places dans ce bus : changez de bus, puis validez."
            : `${libres} ${libres > 1 ? "places libres" : "place libre"} dans ce bus.`}
        </p>
      )}

      <ActionError error={vue ? null : valider.error} />
      {!plein && (
        <AmountReceived passengers={booking.passengers} value={acompte} onChange={setRecu} />
      )}
      <div className="mt-auto flex gap-2">
        {plein ? (
          <Button className="min-w-0 flex-1" onClick={() => setVue("transferer")}>
            Changer de bus
          </Button>
        ) : (
          // Paiement automatique : valider à la main reste possible (argent reçu autrement),
          // mais ce n'est plus l'action attendue.
          <Button
            variant={auto ? "outline" : "primary"}
            className="min-w-0 flex-1"
            disabled={valider.isPending}
            onClick={() => valider.mutate(null)}
          >
            {valider.isPending ? "Validation…" : auto ? "Valider à la main" : "Valider"}
          </Button>
        )}
        <Button
          variant="outline"
          aria-label={`Autres actions pour ${booking.booker_name}`}
          className="px-3.5"
          onClick={() => setVue("menu")}
        >
          <Ellipsis aria-hidden />
        </Button>
      </div>

      <Sheet open={vue !== null} onClose={() => setVue(null)} title={TITRES[vue ?? "menu"]}>
        {vue === "menu" && (
          <div className="space-y-2">
            <CallButtons phone={p.booker_phone} message={message} />
            {n > 1 && (
              <Button variant="outline" block onClick={() => setVue("partie")}>
                Valider une partie
              </Button>
            )}
            <Button variant="outline" block onClick={() => setVue("transferer")}>
              Changer de bus
            </Button>
            <Link
              to={`/admin/voyages/${p.trip_id}?passager=${p.id}`}
              className="flex min-h-12 items-center justify-center rounded-xl border-2 border-navy-900/15 font-bold"
            >
              Voir la fiche
            </Link>
            <Button
              variant="ghost"
              block
              className="text-destructive"
              onClick={() => setVue("refuser")}
            >
              Refuser
            </Button>
          </div>
        )}
        {vue === "partie" && (
          <div className="space-y-4">
            <AmountReceived passengers={booking.passengers} value={acompte} onChange={setRecu} />
            {booking.passengers.map((x) => (
              <Checkbox
                key={x.id}
                checked={choix.includes(x.id)}
                onChange={(e) =>
                  setChoix(e.target.checked ? [...choix, x.id] : choix.filter((i) => i !== x.id))
                }
              >
                <strong>{x.full_name}</strong> · {formatMoneyShort(acompte ? x.deposit : x.price)}
              </Checkbox>
            ))}
            <ActionError error={valider.error} />
            <Button
              block
              disabled={choix.length === 0 || valider.isPending}
              onClick={() => valider.mutate(choix)}
            >
              Valider la sélection ({choix.length})
            </Button>
          </div>
        )}
        {vue === "transferer" && (
          <TransferForm
            passengers={booking.passengers.filter((x) => x.trip_id === p.trip_id)}
            onDone={() => setVue(null)}
          />
        )}
        {vue === "refuser" && (
          <ReasonForm
            label={n > 1 ? `Refuser et libérer ${n} places` : "Refuser et libérer la place"}
            action={(p_reason) =>
              adminRpc("admin_refuse", { p_booking_ids: [booking.id], p_reason })
            }
            onDone={() => setVue(null)}
          />
        )}
      </Sheet>
    </article>
  );
}
