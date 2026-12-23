/**
 * Plan du bus et attribution des sièges (ARCHITECTURE §4.6, §5, §10.2).
 *
 * Règle d'or : AUCUN siège n'est tenu avant un paiement vérifié. Un siège
 * « demandé » est seulement affiché (violet) et ne bloque personne.
 * Le premier paiement vérifié (heure réelle du versement) est prioritaire.
 *
 * L'attribution réelle se fait en SQL (private.record_payment) ; cette version
 * pure sert à l'affichage, aux tests et à documenter l'algorithme.
 */
import type { SeatState } from "./types";

export interface SeatRow {
  seatNo: number;
  blockedReason: string | null;
  /** Passager assis sur ce siège, s'il y en a un. */
  holder: { paid: number; price: number } | null;
}

export interface SeatView {
  seatNo: number;
  state: SeatState;
}

/** Plan affiché : bloqué, payé, acompte, demandé (encore libre) ou libre. */
export function seatMap(rows: SeatRow[], requestedSeats: ReadonlySet<number>): SeatView[] {
  return [...rows]
    .sort((a, b) => a.seatNo - b.seatNo)
    .map((r) => {
      let state: SeatState;
      if (r.blockedReason !== null) state = "blocked";
      else if (r.holder) state = r.holder.paid >= r.holder.price ? "paid" : "deposit";
      else if (requestedSeats.has(r.seatNo)) state = "requested";
      else state = "free";
      return { seatNo: r.seatNo, state };
    });
}

/** Places libres = sièges ni bloqués ni attribués (un siège « demandé » reste libre). */
export function freeSeatCount(rows: SeatRow[]): number {
  return rows.filter((r) => r.blockedReason === null && r.holder === null).length;
}

/** Sièges de 1 à capacité, sans passager. */
export function emptySeats(capacity: number, blocked: Iterable<number> = []): SeatRow[] {
  const b = new Set(blocked);
  return Array.from({ length: capacity }, (_, i) => ({
    seatNo: i + 1,
    blockedReason: b.has(i + 1) ? "Indisponible" : null,
    holder: null,
  }));
}

// ---------------------------------------------------------------------------
// Attribution avec priorité au premier paiement vérifié
// ---------------------------------------------------------------------------

export interface SeatHolder {
  passengerId: string;
  seatNo: number;
  /** Heure du premier versement vérifié. */
  claimAt: Date | null;
  requestedSeat: number | null;
  boarded: boolean;
}

export interface Claimant {
  passengerId: string;
  /** Heure réelle du premier versement (paid_at). */
  claimAt: Date;
  requestedSeat: number | null;
}

export interface AllocationResult {
  /** Siège obtenu par chaque demandeur (null = paiement enregistré sans place). */
  seats: Map<string, number | null>;
  /** Titulaires déplacés parce qu'un paiement antérieur réclamait leur siège. */
  displaced: { passengerId: string; from: number; to: number }[];
}

/**
 * Attribue un siège à chaque demandeur dont c'est le PREMIER versement vérifié.
 * Ordre de traitement : heure du versement croissante.
 *  1. siège demandé libre → il le prend ;
 *  2. siège demandé tenu par un titulaire dont le versement est PLUS RÉCENT,
 *     qui avait lui-même demandé ce siège, non embarqué, avant le départ,
 *     et s'il reste un siège libre pour lui → le titulaire est déplacé ;
 *  3. sinon premier siège libre ;
 *  4. aucun siège libre → sans place.
 */
export function allocateSeats(args: {
  capacity: number;
  blocked: ReadonlySet<number>;
  holders: SeatHolder[];
  claimants: Claimant[];
  departureAt: Date;
  now: Date;
}): AllocationResult {
  const occupant = new Map<number, SeatHolder>();
  for (const h of args.holders) occupant.set(h.seatNo, { ...h });
  const seats = new Map<string, number | null>();
  const displaced: AllocationResult["displaced"] = [];
  const beforeDeparture = args.now.getTime() < args.departureAt.getTime();

  const firstFree = (): number | null => {
    for (let n = 1; n <= args.capacity; n++) {
      if (!args.blocked.has(n) && !occupant.has(n)) return n;
    }
    return null;
  };

  const ordered = [...args.claimants].sort((a, b) => a.claimAt.getTime() - b.claimAt.getTime());
  for (const c of ordered) {
    const want = c.requestedSeat;
    let seat: number | null = null;
    if (want !== null && want >= 1 && want <= args.capacity && !args.blocked.has(want)) {
      const holder = occupant.get(want);
      if (!holder) {
        seat = want;
      } else if (
        beforeDeparture &&
        !holder.boarded &&
        holder.requestedSeat === want &&
        holder.claimAt !== null &&
        holder.claimAt.getTime() > c.claimAt.getTime()
      ) {
        const to = firstFree();
        if (to !== null) {
          occupant.delete(want);
          occupant.set(to, { ...holder, seatNo: to });
          displaced.push({ passengerId: holder.passengerId, from: want, to });
          if (seats.has(holder.passengerId)) seats.set(holder.passengerId, to);
          seat = want;
        }
      }
    }
    if (seat === null) seat = firstFree();
    if (seat !== null) {
      occupant.set(seat, {
        passengerId: c.passengerId,
        seatNo: seat,
        claimAt: c.claimAt,
        requestedSeat: want,
        boarded: false,
      });
    }
    seats.set(c.passengerId, seat);
  }
  return { seats, displaced };
}
