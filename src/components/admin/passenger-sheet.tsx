import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { StatusPill } from "@/components/ui/status-pill";
import { useAdmin, useAdminAction } from "@/hooks/useAdmin";
import type { AdminPassenger } from "@/lib/domain/admin-types";
import { formatPhone, normalizePhone } from "@/lib/domain/identity";
import { formatMoneyShort } from "@/lib/domain/money";
import { METHOD_LABELS, terminusOf } from "@/lib/domain/public-types";
import { formatShortDateTime } from "@/lib/domain/time";
import { adminRpc, lire } from "@/lib/rpc";
import { supabase } from "@/lib/supabase";

import { ReasonForm, TransferForm } from "./forms";
import { ActionError, CallButtons, Loaded } from "./parts";

type Vue = "fiche" | "corriger" | "transferer" | "refuser" | "annuler" | "rembourser" | "retirer";
const TITRES: Record<Vue, string> = {
  fiche: "Fiche du passager",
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
                        La place est libérée tout de suite. L&apos;acompte reste enregistré : notez
                        un remboursement si vous l&apos;avez rendu.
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
  const valider = useAdminAction(
    () => adminRpc("admin_validate", { p_booking_id: p.booking_id, p_passenger_ids: [p.id] }),
    { message: "Passager validé" },
  );
  const code = useAdminAction(() =>
    adminRpc<{ code: string }>("admin_rotate_booking_code", { p_booking_id: p.booking_id }),
  );
  const lignes: [string, string | null][] = [
    ["Trajet", `${p.origin} → ${terminusOf(p.origin)}`],
    ["Départ", `${p.bus_label} · ${formatShortDateTime(p.departure_at)}`],
    [p.origin === "Dakar" ? "Monte à" : "Descend à", p.stop],
    ["Embarquement", p.boarding_point],
    ["Place", p.seat_no ? String(p.seat_no) : null],
    ["Tarif", formatMoneyShort(p.price)],
    [
      p.paid_amount > 0 ? "Acompte reçu" : "Acompte demandé",
      formatMoneyShort(p.paid_amount || p.deposit_amount),
    ],
    ["Reste à payer", actif || p.status === "boarded" ? formatMoneyShort(p.remaining) : null],
    ["Remboursé", p.refunded > 0 ? formatMoneyShort(p.refunded) : null],
    ["Réservé par", `${p.booker_name} · ${formatPhone(p.booker_phone)}`],
    ["Payé depuis", p.payer_phone && formatPhone(p.payer_phone)],
    ["Moyen", p.payment_method && METHOD_LABELS[p.payment_method]],
    ["Référence", p.payment_reference],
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
      <ActionError error={valider.error ?? code.error} />
      {code.data && (
        <Notice tone="success" title="Nouveau code, affiché une seule fois">
          <p className="text-2xl font-extrabold tracking-widest">{code.data.code}</p>
          <p>L&apos;ancien code ne marche plus. Transmettez celui-ci à {p.booker_name}.</p>
          <CopyButton text={code.data.code} label="Copier le code" size="sm" className="mt-2" />
        </Notice>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {attend && (
          <Button
            className="sm:col-span-2"
            disabled={valider.isPending}
            onClick={() => valider.mutate()}
          >
            Valider ce passager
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

function Corriger({ p, onDone }: { p: AdminPassenger; onDone: () => void }) {
  const [f, setF] = useState({
    full_name: p.full_name,
    phone: p.phone,
    stop_id: p.stop_id,
    boarding_point_id: p.boarding_point_id,
    seat_no: p.seat_no ? String(p.seat_no) : "",
  });
  const { data: itineraire } = useQuery({
    queryKey: ["admin", "arrets", p.trip_id],
    queryFn: async () => {
      const [stops, points] = await Promise.all([
        lire<{ id: string; name: string; fare: number }[]>(
          supabase.from("trip_stops").select().eq("trip_id", p.trip_id).order("position"),
        ),
        lire<{ id: string; name: string; stop_id: string | null; is_active: boolean }[]>(
          supabase.from("boarding_points").select().eq("trip_id", p.trip_id).order("position"),
        ),
      ]);
      return { stops, points };
    },
  });
  const pointsDe = (stop: string) =>
    (itineraire?.points ?? []).filter(
      (b) =>
        (b.stop_id === null || b.stop_id === stop) && (b.is_active || b.id === p.boarding_point_id),
    );
  const envoyer = useAdminAction(
    () =>
      adminRpc("admin_update_passenger", {
        p_passenger_id: p.id,
        p_payload: {
          ...f,
          phone: normalizePhone(f.phone),
          seat_no: f.seat_no ? Number(f.seat_no) : null,
        },
      }),
    { message: "Fiche corrigée", onDone },
  );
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
          value={f.full_name}
          maxLength={90}
          onChange={(e) => setF({ ...f, full_name: e.target.value })}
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
      <Field label="Arrêt" hint="Changer d'arrêt change le tarif et le reste à payer.">
        <Select
          value={f.stop_id}
          onChange={(e) => {
            const stop_id = e.target.value;
            const points = pointsDe(stop_id);
            const garde = points.some((b) => b.id === f.boarding_point_id);
            setF({
              ...f,
              stop_id,
              boarding_point_id: garde ? f.boarding_point_id : (points[0]?.id ?? ""),
            });
          }}
        >
          {itineraire?.stops
            .filter((s) => s.fare > 0 || s.id === p.stop_id)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {formatMoneyShort(s.fare)}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Point d'embarquement">
        <Select
          value={f.boarding_point_id}
          onChange={(e) => setF({ ...f, boarding_point_id: e.target.value })}
        >
          {pointsDe(f.stop_id).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </Field>
      {p.status === "confirmed" && (
        <Field label="Numéro de place (facultatif)">
          <Input
            inputMode="numeric"
            value={f.seat_no}
            maxLength={3}
            onChange={(e) => setF({ ...f, seat_no: e.target.value.replace(/\D/g, "") })}
          />
        </Field>
      )}
      <ActionError error={envoyer.error} />
      <Button type="submit" block disabled={envoyer.isPending || !itineraire}>
        Enregistrer
      </Button>
    </form>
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
        L&apos;application n&apos;envoie pas d&apos;argent : notez ici ce que vous avez déjà rendu.
      </Notice>
      <Field label="Montant rendu (F CFA)">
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
