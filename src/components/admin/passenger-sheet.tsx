import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { TicketFile } from "@/components/tickets/ticket-file";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, Input, Select } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { StatusPill } from "@/components/ui/status-pill";
import { CANCELLATION_FEE } from "@/content/conditions";
import { useAdmin, useAdminAction, useAdminTrips } from "@/hooks/useAdmin";
import { useNow } from "@/hooks/useNow";
import type { AdminPassenger } from "@/lib/domain/admin-types";
import { formatPhone, normalizePhone } from "@/lib/domain/identity";
import { formatMoneyShort } from "@/lib/domain/money";
import {
  DIRECTION_LABELS,
  type PublicBoardingPoint,
  type PublicStop,
} from "@/lib/domain/public-types";
import { formatShortDateTime, HOUR_MS } from "@/lib/domain/time";
import {
  boardingPoints,
  dropoffPoints,
  fareOf,
  withStop,
  type WizardRow,
} from "@/lib/domain/wizard";
import { isNative } from "@/lib/native";
import { adminRpc, lire } from "@/lib/rpc";
import { supabase } from "@/lib/supabase";

import { AmountReceived } from "./amount-received";
import { ReasonForm, TransferForm } from "./forms";
import { ActionError, CallButtons } from "./parts";

type Vue =
  "fiche" | "billet" | "corriger" | "transferer" | "refuser" | "annuler" | "rembourser" | "retirer";
const TITRES: Record<Vue, string> = {
  fiche: "Fiche du passager",
  billet: "Envoyer le billet",
  corriger: "Corriger la fiche",
  transferer: "Changer de bus",
  refuser: "Refuser la réservation",
  annuler: "Annuler ce passager",
  rembourser: "Noter un remboursement",
  retirer: "Retirer la validation",
};

/** Fiche d'un passager et tout ce qu'on peut faire avec. */
export function PassengerSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [vue, setVue] = useState<Vue>("fiche");
  const query = useQuery({
    queryKey: ["admin", "passager", id],
    queryFn: () =>
      lire<AdminPassenger | null>(
        supabase.from("admin_passengers").select().eq("id", id).maybeSingle(),
      ),
  });
  const retour = () => setVue("fiche");
  return (
    <Sheet open onClose={onClose} title={TITRES[vue]}>
      <Loaded query={query}>
        {(p) =>
          p === null ? (
            <Notice tone="warning">Ce passager est introuvable.</Notice>
          ) : (
            <div className="space-y-5">
              {vue === "fiche" ? (
                <Fiche p={p} setVue={setVue} />
              ) : (
                <>
                  <p className="font-bold wrap-anywhere">
                    {p.full_name} · {p.bus_label}
                  </p>
                  {vue === "billet" && <Billet p={p} />}
                  {vue === "corriger" && <Corriger p={p} onDone={retour} />}
                  {vue === "transferer" && <TransferForm passengers={[p]} onDone={retour} />}
                  {vue === "rembourser" && <Rembourser p={p} onDone={retour} />}
                  {vue === "refuser" && (
                    <ReasonForm
                      label="Refuser toute la réservation"
                      action={(p_reason) =>
                        adminRpc("admin_refuse", { p_booking_ids: [p.booking_id], p_reason })
                      }
                      onDone={retour}
                    />
                  )}
                  {vue === "annuler" && (
                    <>
                      <Notice tone="warning">
                        La place est libérée tout de suite. Le paiement reste enregistré : notez un
                        remboursement si vous l&apos;avez rendu.
                      </Notice>
                      <ReasonForm
                        label="Annuler ce passager"
                        reasons={["Désistement", "Voyage annulé"]}
                        action={(p_reason) =>
                          adminRpc("admin_cancel_passenger", { p_passenger_id: p.id, p_reason })
                        }
                        onDone={retour}
                      />
                    </>
                  )}
                  {vue === "retirer" && (
                    <>
                      <Notice tone="warning">
                        Pour une validation faite par erreur. Toute la réservation de{" "}
                        {p.booker_name} repasse en attente, avec un nouveau délai.
                      </Notice>
                      <ReasonForm
                        label="Retirer la validation"
                        reasons={["Validée par erreur"]}
                        action={(p_reason) =>
                          adminRpc("admin_void_validation", {
                            p_booking_id: p.booking_id,
                            p_reason,
                          })
                        }
                        onDone={retour}
                      />
                    </>
                  )}
                  <Button variant="ghost" block onClick={retour}>
                    Revenir à la fiche
                  </Button>
                </>
              )}
            </div>
          )
        }
      </Loaded>
    </Sheet>
  );
}

function Fiche({ p, setVue }: { p: AdminPassenger; setVue: (v: Vue) => void }) {
  const { isOwner } = useAdmin();
  const attend = p.status === "pending" || p.status === "expired";
  const valide = p.status === "confirmed";
  const actif = attend || valide;
  const [recu, setRecu] = useState<boolean | null>(null);
  const acompte = recu ?? p.pay_deposit;
  const valider = useAdminAction(
    () =>
      adminRpc("admin_validate", {
        p_booking_id: p.booking_id,
        p_passenger_ids: [p.id],
        p_deposit: acompte,
      }),
    { message: "Passager validé" },
  );
  // Billet illisible : la montée se note aussi ici, à 24 h du départ au plus.
  const now = useNow();
  const jourDuDepart = Math.abs(new Date(p.departure_at).getTime() - now.getTime()) < 24 * HOUR_MS;
  const embarquer = useAdminAction(
    () => adminRpc("admin_board_passenger", { p_passenger_id: p.id }),
    { message: `${p.full_name} : à bord` },
  );
  const code = useAdminAction(() =>
    adminRpc<{ code: string }>("admin_rotate_booking_code", { p_booking_id: p.booking_id }),
  );
  const lignes: [string, string | null][] = [
    ["Trajet", `${p.university} · ${DIRECTION_LABELS[p.direction]}`],
    ["Départ", `${p.bus_label} · ${formatShortDateTime(p.departure_at)}`],
    [p.direction === "to_campus" ? "Monte à" : "Descend à", p.stop],
    ["Embarquement", p.boarding_point],
    ["Descente", p.dropoff_point],
    ["Tarif", formatMoneyShort(p.price)],
    ["Payé", p.paid_amount > 0 ? formatMoneyShort(p.paid_amount) : null],
    [
      "Reste à payer",
      (actif || p.status === "boarded") && p.remaining > 0 ? formatMoneyShort(p.remaining) : null,
    ],
    ["Remboursé", p.refunded > 0 ? formatMoneyShort(p.refunded) : null],
    ["Réservé par", `${p.booker_name} · ${formatPhone(p.booker_phone)}`],
    ["Payé depuis", p.payer_phone && formatPhone(p.payer_phone)],
    ["Référence", p.payment_reference],
    ["Transaction Wave", p.wave_transaction],
    ["Réservé le", formatShortDateTime(p.created_at)],
    ["Validé le", p.confirmed_at && formatShortDateTime(p.confirmed_at)],
    ["Embarqué le", p.boarded_at && formatShortDateTime(p.boarded_at)],
    ["Motif", p.refuse_reason ?? p.cancel_reason],
  ];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-xl leading-snug font-extrabold wrap-anywhere">{p.full_name}</p>
        <StatusPill status={p.status} short />
      </div>
      <CallButtons
        phone={p.phone}
        message={`Bonjour ${p.full_name}, au sujet de votre voyage ${p.bus_label} du ${formatShortDateTime(p.departure_at)} : `}
      />
      <dl className="divide-y divide-[#e6eef6] border-y border-[#e6eef6]">
        {lignes
          .filter(([, valeur]) => valeur)
          .map(([nom, valeur]) => (
            <div key={nom} className="flex justify-between gap-4 py-2.5 leading-snug">
              <dt className="shrink-0 text-muted-foreground">{nom}</dt>
              <dd className="min-w-0 text-right font-semibold wrap-anywhere">{valeur}</dd>
            </div>
          ))}
      </dl>
      <ActionError error={valider.error ?? embarquer.error ?? code.error} />
      {code.data && (
        <Notice tone="success" title="Nouveau code, affiché une seule fois">
          <p className="text-2xl font-extrabold tracking-widest">{code.data.code}</p>
          <p>L&apos;ancien code ne marche plus. Transmettez celui-ci à {p.booker_name}.</p>
          <CopyButton text={code.data.code} label="Copier le code" size="sm" className="mt-2" />
        </Notice>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {attend && (
          <div className="space-y-2 sm:col-span-2">
            <AmountReceived passengers={[p]} value={acompte} onChange={setRecu} />
            <Button block disabled={valider.isPending} onClick={() => valider.mutate()}>
              Valider ce passager
            </Button>
          </div>
        )}
        {valide && jourDuDepart && (
          <Button
            className="sm:col-span-2"
            disabled={embarquer.isPending}
            onClick={() => embarquer.mutate()}
          >
            Noter la montée dans le bus
          </Button>
        )}
        {valide && !isNative && (
          <Button variant="outline" className="sm:col-span-2" onClick={() => setVue("billet")}>
            Envoyer le billet
          </Button>
        )}
        {actif && (
          <>
            <Button variant="outline" onClick={() => setVue("corriger")}>
              Corriger la fiche
            </Button>
            <Button variant="outline" onClick={() => setVue("transferer")}>
              Changer de bus
            </Button>
          </>
        )}
        <Button variant="outline" disabled={code.isPending} onClick={() => code.mutate()}>
          Donner un nouveau code
        </Button>
        {isOwner && p.paid_amount > p.refunded && (
          <Button variant="outline" onClick={() => setVue("rembourser")}>
            Noter un remboursement
          </Button>
        )}
        {isOwner && valide && (
          <>
            <Button variant="outline" onClick={() => setVue("retirer")}>
              Retirer la validation
            </Button>
            <Button variant="ghost" className="text-destructive" onClick={() => setVue("annuler")}>
              Annuler ce passager
            </Button>
          </>
        )}
        {attend && (
          <Button variant="ghost" className="text-destructive" onClick={() => setVue("refuser")}>
            Refuser
          </Button>
        )}
      </div>
    </>
  );
}

/** Le même billet que chez l'étudiant ; l'heure et les villes viennent du voyage. */
function Billet({ p }: { p: AdminPassenger }) {
  return (
    <Loaded query={useAdminTrips()}>
      {(trips) => {
        const trip = trips.find((t) => t.id === p.trip_id);
        return trip ? (
          <TicketFile ticket={{ ...p, trip }} />
        ) : (
          <Notice tone="warning">Ce voyage est introuvable.</Notice>
        );
      }}
    </Loaded>
  );
}

function Corriger({ p, onDone }: { p: AdminPassenger; onDone: () => void }) {
  // Mêmes règles que la réservation (wizard.ts) : arrêt, puis points possibles.
  const [f, setF] = useState<WizardRow>({
    fullName: p.full_name,
    phone: p.phone,
    stopId: p.stop_id,
    boardingPointId: p.boarding_point_id,
    dropoffPointId: p.dropoff_point_id ?? "",
  });
  const { data } = useQuery({
    queryKey: ["admin", "arrets", p.trip_id],
    queryFn: async () => {
      const [stops, points] = await Promise.all([
        lire<PublicStop[]>(
          supabase.from("trip_stops").select().eq("trip_id", p.trip_id).order("position"),
        ),
        lire<(PublicBoardingPoint & { is_active: boolean })[]>(
          supabase.from("boarding_points").select().eq("trip_id", p.trip_id).order("position"),
        ),
      ]);
      return { stops, points };
    },
  });
  // Points fermés et arrêts sans tarif : gardés seulement s'ils sont ceux du passager.
  const trip = data && {
    direction: p.direction,
    stops: data.stops.filter((s) => s.fare > 0 || s.id === p.stop_id),
    boarding_points: data.points.filter(
      (b) => b.is_active || [p.boarding_point_id, p.dropoff_point_id].includes(b.id),
    ),
  };
  const montees = trip ? boardingPoints(trip, f.stopId) : [];
  const descentes = trip ? dropoffPoints(trip, f.stopId) : [];
  const envoyer = useAdminAction(
    () =>
      adminRpc("admin_update_passenger", {
        p_passenger_id: p.id,
        p_payload: {
          full_name: f.fullName,
          phone: normalizePhone(f.phone),
          stop_id: f.stopId,
          boarding_point_id: f.boardingPointId,
          dropoff_point_id: f.dropoffPointId || null,
        },
      }),
    { message: "Fiche corrigée", onDone },
  );
  const incomplet = !trip || !f.boardingPointId || (descentes.length > 0 && !f.dropoffPointId);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer.mutate();
      }}
    >
      <Field label="Prénom et nom">
        <Input
          value={f.fullName}
          maxLength={90}
          onChange={(e) => setF({ ...f, fullName: e.target.value })}
        />
      </Field>
      <Field label="Téléphone">
        <Input
          type="tel"
          value={f.phone}
          maxLength={20}
          onChange={(e) => setF({ ...f, phone: e.target.value })}
        />
      </Field>
      <Field
        label="Arrêt"
        hint={
          trip && f.stopId !== p.stop_id
            ? `Nouveau tarif : ${formatMoneyShort(fareOf(trip, f))}`
            : "Changer d'arrêt ou de point applique le tarif du moment."
        }
      >
        <Select value={f.stopId} onChange={(e) => trip && setF(withStop(trip, f, e.target.value))}>
          {trip?.stops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {formatMoneyShort(s.fare)}
            </option>
          ))}
        </Select>
      </Field>
      <ChoixPoint
        label="Point d'embarquement"
        points={montees}
        value={f.boardingPointId}
        onChange={(boardingPointId) => setF({ ...f, boardingPointId })}
      />
      {descentes.length > 0 && (
        <ChoixPoint
          label="Point de descente"
          points={descentes}
          value={f.dropoffPointId}
          onChange={(dropoffPointId) => setF({ ...f, dropoffPointId })}
        />
      )}
      <ActionError error={envoyer.error} />
      <Button type="submit" block disabled={envoyer.isPending || incomplet}>
        Enregistrer
      </Button>
    </form>
  );
}

function ChoixPoint({
  label,
  points,
  value,
  onChange,
}: {
  label: string;
  points: PublicBoardingPoint[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Field label={label}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>
          Choisir
        </option>
        {points.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function Rembourser({ p, onDone }: { p: AdminPassenger; onDone: () => void }) {
  const [montant, setMontant] = useState(String(p.paid_amount - p.refunded));
  const [motif, setMotif] = useState("");
  const envoyer = useAdminAction(
    () =>
      adminRpc("admin_record_refund", {
        p_passenger_id: p.id,
        p_amount: Number(montant),
        p_reason: motif,
      }),
    { message: "Remboursement noté", onDone },
  );
  return (
    <div className="space-y-4">
      <Notice tone="info">
        L&apos;application n&apos;envoie pas d&apos;argent : remboursez dans Wave, puis notez ici ce
        que vous avez rendu.
      </Notice>
      <Field
        label="Montant rendu (F CFA)"
        hint={`Annulation définitive : ${formatMoneyShort(CANCELLATION_FEE)} de retenue par personne, selon vos conditions.`}
      >
        <Input
          inputMode="numeric"
          value={montant}
          maxLength={7}
          onChange={(e) => setMontant(e.target.value.replace(/\D/g, ""))}
        />
      </Field>
      <Field label="Motif (facultatif)">
        <Input value={motif} maxLength={300} onChange={(e) => setMotif(e.target.value)} />
      </Field>
      <ActionError error={envoyer.error} />
      <Button block disabled={envoyer.isPending || !montant} onClick={() => envoyer.mutate()}>
        Noter le remboursement
      </Button>
    </div>
  );
}
