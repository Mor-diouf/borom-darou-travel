/** Refuser une réservation, transférer des passagers : communs à « À valider » et à la fiche. */
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAdminAction, useAdminTrips } from "@/hooks/useAdmin";
import { useNow } from "@/hooks/useNow";
import type { AdminPassenger } from "@/lib/domain/admin-types";
import { endsLabel } from "@/lib/domain/public-types";
import { formatShortDateTime } from "@/lib/domain/time";
import { adminRpc } from "@/lib/rpc";

import { ActionError } from "./parts";

const MOTIFS = ["Paiement non reçu", "Bus complet, paiement rendu", "Réservation en double"];

/** Motif au choix ou libre : l'étudiant le lit dans « Mes billets ». */
export function ReasonForm({
  label,
  reasons = MOTIFS,
  action,
  onDone,
}: {
  label: string;
  reasons?: string[];
  action: (motif: string) => Promise<unknown>;
  onDone: () => void;
}) {
  const [motif, setMotif] = useState("");
  const envoyer = useAdminAction(action, { message: "C'est enregistré", onDone });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {reasons.map((m) => (
          <Button key={m} variant="outline" size="sm" onClick={() => setMotif(m)}>
            {m}
          </Button>
        ))}
      </div>
      <Field label="Motif (l'étudiant le verra)">
        <Input value={motif} maxLength={300} onChange={(e) => setMotif(e.target.value)} />
      </Field>
      <ActionError error={envoyer.error} />
      <Button
        variant="danger"
        block
        disabled={envoyer.isPending || motif.trim() === ""}
        onClick={() => envoyer.mutate(motif)}
      >
        {label}
      </Button>
    </div>
  );
}

/** Vers un autre bus à venir : même université, même sens, assez de places. */
export function TransferForm({
  passengers,
  onDone,
}: {
  passengers: AdminPassenger[];
  onDone: () => void;
}) {
  const now = useNow();
  const premier = passengers[0]!;
  const bus = (useAdminTrips().data ?? []).filter(
    (t) =>
      t.id !== premier.trip_id &&
      t.university_id === premier.university_id &&
      t.direction === premier.direction &&
      !t.deleted_at &&
      new Date(t.departure_at) > now &&
      t.free_seats >= passengers.length,
  );
  const [vers, setVers] = useState("");
  const transferer = useAdminAction(
    async () => {
      // Un par un : chaque transfert vérifie les places et le tarif du nouveau bus.
      for (const p of passengers) {
        await adminRpc("admin_move_passenger", { p_passenger_id: p.id, p_to_trip_id: vers });
      }
    },
    { message: "Transfert effectué", onDone },
  );
  if (bus.length === 0) {
    return (
      <Notice tone="warning">
        Aucun autre bus à venir de cette université, dans ce sens, n&apos;a assez de places. Créez
        une caravane ou augmentez la capacité.
      </Notice>
    );
  }
  return (
    <div className="space-y-4">
      <Field
        label="Nouveau bus"
        hint="Le paiement suit le passager ; le tarif est celui du nouveau bus."
      >
        <Select value={vers} onChange={(e) => setVers(e.target.value)}>
          <option value="">Choisir…</option>
          {bus.map((t) => (
            <option key={t.id} value={t.id}>
              {t.bus_label} · {endsLabel(t.cities)} · {formatShortDateTime(t.departure_at)} ·{" "}
              {t.free_seats} libres
            </option>
          ))}
        </Select>
      </Field>
      <ActionError error={transferer.error} />
      <Button
        block
        disabled={!vers || transferer.isPending}
        onClick={() => transferer.mutate(undefined)}
      >
        {transferer.isPending
          ? "Transfert…"
          : passengers.length > 1
            ? `Transférer ${passengers.length} passagers`
            : "Transférer"}
      </Button>
    </div>
  );
}
