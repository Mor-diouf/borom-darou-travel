"use client";

import { useState, useTransition } from "react";

import { SeatMap, seatSelectable } from "@/components/seats/seat-map";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { PublicSeat } from "@/lib/domain/public-types";
import { chooseSeatAction } from "@/lib/server/actions/public/tickets";

/** Choisir ou changer de siège depuis « Mes billets ». */
export function SeatChooser({
  bookingId,
  passengerId,
  name,
  seats,
  groupSeats,
  seated,
  current,
  openByDefault = false,
}: {
  bookingId: string;
  passengerId: string;
  name: string;
  seats: PublicSeat[];
  groupSeats: number[];
  /** Vrai si le passager a déjà une place (déplacement immédiat). */
  seated: boolean;
  current: number | null;
  openByDefault?: boolean;
}) {
  const [pick, setPick] = useState<number | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const possible = seats.some((s) => seatSelectable(s.state) && !groupSeats.includes(s.seat_no));
  if (!possible) return null;

  function valider() {
    if (!pick) return;
    startTransition(async () => {
      const r = await chooseSeatAction(bookingId, passengerId, pick);
      if (r.ok) {
        setMessage({
          ok: true,
          text: r.data.seated
            ? `C'est fait : votre place est maintenant le siège ${r.data.seatNo}.`
            : `Siège ${r.data.seatNo} demandé. Il sera attribué si votre paiement est vérifié avant celui d'un autre passager.`,
        });
        setPick(null);
      } else {
        setMessage({ ok: false, text: r.message });
      }
    });
  }

  return (
    <details open={openByDefault || undefined} className="rounded-xl bg-sky-50 p-3">
      <summary className="min-h-9 cursor-pointer font-semibold text-sky-700">
        {current ? "Choisir une autre place" : "Choisir ma place"} · {name}
      </summary>
      <div className="mt-3 space-y-3">
        {seated && (
          <p className="text-sm">
            Votre place est assurée : un changement vers un siège libre est immédiat et gratuit.
          </p>
        )}
        <SeatMap seats={seats} selected={pick} groupSeats={groupSeats} onSelect={setPick} />
        <Button block disabled={!pick || pending} onClick={valider}>
          {pending
            ? "Enregistrement…"
            : pick
              ? `Valider la place ${pick}`
              : "Touchez un siège libre"}
        </Button>
        {message && (
          <Notice tone={message.ok ? "success" : "error"} role={message.ok ? "status" : "alert"}>
            {message.text}
          </Notice>
        )}
      </div>
    </details>
  );
}
