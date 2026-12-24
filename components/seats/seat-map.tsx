"use client";

import { Check, Clock, Lock, UserRound, Users } from "lucide-react";
import type { ReactNode } from "react";

import type { PublicSeat } from "@/lib/domain/public-types";
import type { SeatState } from "@/lib/domain/types";
import { cn } from "@/lib/utils";

/**
 * Plan du bus (DESIGN §3.5) : 4 sièges par rangée, allée au milieu, avant du
 * bus avec le poste du chauffeur. Chaque siège porte son numéro ET un
 * pictogramme : la couleur n'est jamais le seul repère.
 */

const LIBELLES: Record<SeatState, string> = {
  free: "Libre",
  requested: "Demandée, encore libre",
  deposit: "Acompte validé",
  paid: "Payée",
  blocked: "Indisponible",
};

const COULEURS: Record<SeatState | "selected" | "group", string> = {
  free: "bg-seat-free text-white",
  requested: "bg-seat-requested text-white",
  deposit: "bg-[linear-gradient(135deg,var(--color-seat-deposit)_55%,#3d8fd1_55%)] text-white",
  paid: "bg-seat-paid text-white",
  blocked: "bg-seat-blocked text-white",
  selected: "bg-seat-selected text-navy-800 ring-2 ring-navy-900",
  group: "bg-slate-300 text-navy-900",
};

const ICONES: Partial<Record<SeatState | "selected" | "group", ReactNode>> = {
  requested: <Clock aria-hidden className="size-3.5" />,
  deposit: <UserRound aria-hidden className="size-3.5" />,
  paid: <UserRound aria-hidden className="size-3.5" />,
  blocked: <Lock aria-hidden className="size-3.5" />,
  selected: <Check aria-hidden className="size-4" strokeWidth={3} />,
  group: <Users aria-hidden className="size-3.5" />,
};

/** Un siège peut être choisi s'il n'est ni attribué ni bloqué (« demandé » reste libre). */
export function seatSelectable(state: SeatState): boolean {
  return state === "free" || state === "requested";
}

export function SeatMap({
  seats,
  selected = null,
  groupSeats = [],
  onSelect,
  label = "Plan des sièges",
}: {
  seats: PublicSeat[];
  /** Siège choisi pour le passager en cours. */
  selected?: number | null;
  /** Sièges déjà choisis par les autres passagers du groupe. */
  groupSeats?: number[];
  /** Absent : plan en lecture seule. Recevoir null = placement automatique. */
  onSelect?: (seat: number | null) => void;
  label?: string;
}) {
  const tries = [...seats].sort((a, b) => a.seat_no - b.seat_no);
  const rangees: PublicSeat[][] = [];
  for (let i = 0; i < tries.length; i += 4) rangees.push(tries.slice(i, i + 4));

  return (
    <div className="space-y-3">
      <div
        role={onSelect ? "group" : "img"}
        aria-label={label}
        className="mx-auto w-full max-w-[360px] rounded-t-[42px] rounded-b-2xl border-4 border-navy-900/80 bg-sky-50 px-3 pt-3 pb-4 md:max-w-[420px]"
      >
        {/* Avant du bus : chauffeur à gauche, porte à droite */}
        <div className="mb-3 flex items-center justify-between border-b-2 border-dashed border-navy-900/20 px-1 pb-2 text-xs font-semibold text-navy-900/70">
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block size-6 rounded-full border-[3px] border-navy-900/60"
            />
            Chauffeur
          </span>
          <span>Porte ▸</span>
        </div>
        <div className="space-y-2">
          {rangees.map((rangee, r) => (
            <div
              key={r}
              className="grid grid-cols-[1.5rem_1fr_1fr_0.9rem_1fr_1fr] items-center gap-1.5"
            >
              <span className="text-center text-[11px] font-semibold text-navy-900/50">
                {r + 1}
              </span>
              {[0, 1, 2, 3].map((c) => {
                const s = rangee[c];
                const cellule = s ? (
                  <Siege
                    key={s.seat_no}
                    seat={s}
                    selected={selected === s.seat_no}
                    group={groupSeats.includes(s.seat_no)}
                    onSelect={onSelect}
                  />
                ) : (
                  <span key={`vide-${c}`} />
                );
                return c === 2 ? [<span key="allee" aria-hidden />, cellule] : cellule;
              })}
            </div>
          ))}
        </div>
      </div>
      <SeatLegend interactive={Boolean(onSelect)} />
    </div>
  );
}

function Siege({
  seat,
  selected,
  group,
  onSelect,
}: {
  seat: PublicSeat;
  selected: boolean;
  group: boolean;
  onSelect?: (seat: number | null) => void;
}) {
  const style = selected ? "selected" : group ? "group" : seat.state;
  const etat = selected
    ? "votre choix"
    : group
      ? "déjà choisi dans votre groupe"
      : LIBELLES[seat.state].toLowerCase();
  const classes = cn(
    "flex min-h-11 flex-col items-center justify-center rounded-lg text-sm leading-none font-bold tabular-nums",
    COULEURS[style],
  );
  const contenu = (
    <>
      {seat.seat_no}
      {ICONES[style]}
    </>
  );
  if (!onSelect) {
    return (
      <span className={classes} title={`Siège ${seat.seat_no} : ${etat}`}>
        {contenu}
      </span>
    );
  }
  const possible = selected || (!group && seatSelectable(seat.state));
  return (
    <button
      type="button"
      disabled={!possible}
      aria-pressed={selected}
      aria-label={`Siège ${seat.seat_no} : ${etat}`}
      onClick={() => onSelect(selected ? null : seat.seat_no)}
      className={cn(
        classes,
        "disabled:cursor-not-allowed disabled:opacity-80",
        possible && "hover:brightness-110",
      )}
    >
      {contenu}
    </button>
  );
}

export function SeatLegend({ interactive = false }: { interactive?: boolean }) {
  const elements: { style: keyof typeof COULEURS; texte: string }[] = [
    { style: "free", texte: "Libre" },
    { style: "requested", texte: "Demandée, encore libre" },
    { style: "deposit", texte: "Acompte validé" },
    { style: "paid", texte: "Payée" },
    { style: "blocked", texte: "Indisponible" },
    ...(interactive
      ? [
          { style: "selected" as const, texte: "Votre choix" },
          { style: "group" as const, texte: "Choisie dans votre groupe" },
        ]
      : []),
  ];
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
      {elements.map((e) => (
        <li key={e.style} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn("flex size-6 items-center justify-center rounded-md", COULEURS[e.style])}
          >
            {ICONES[e.style]}
          </span>
          {e.texte}
        </li>
      ))}
    </ul>
  );
}
