/**
 * Montants acceptés pour un versement (ARCHITECTURE §5 « Montants acceptés »).
 * Seuls deux montants sont possibles : l'acompte exact (premier versement)
 * ou le reste dû exact. Le statut « Montant insuffisant » ne peut plus exister.
 */
import type { AllocationKind, PaymentPlan } from "./types";

export interface PayablePassenger {
  price: number;
  paid: number;
}

/** Reste à payer (jamais négatif : un trop-perçu après transfert devient un crédit). */
export function amountDue(p: PayablePassenger): number {
  return Math.max(0, p.price - p.paid);
}

export interface AcceptedAmount {
  kind: AllocationKind;
  amount: number;
}

/** Versements acceptables pour ce passager, dans l'ordre d'affichage. */
export function acceptedAmounts(p: PayablePassenger, depositAmount: number): AcceptedAmount[] {
  const due = amountDue(p);
  if (due === 0) return [];
  const out: AcceptedAmount[] = [];
  if (p.paid === 0 && due > depositAmount) out.push({ kind: "deposit", amount: depositAmount });
  out.push({ kind: p.paid === 0 ? "full" : "balance", amount: due });
  return out;
}

export type AllocationCheck =
  | { ok: true; kind: AllocationKind }
  | {
      ok: false;
      error: "BDT_NOT_VERIFIED" | "BDT_ALREADY_PAID" | "BDT_INVALID_AMOUNT";
      expected: number[];
    };

/**
 * Contrôle d'un versement saisi par l'admin. `verified` correspond à la case
 * « J'ai vérifié la réception » : sans elle, rien n'est enregistré.
 */
export function checkAllocation(
  p: PayablePassenger,
  amount: number,
  depositAmount: number,
  verified: boolean,
): AllocationCheck {
  const accepted = acceptedAmounts(p, depositAmount);
  const expected = accepted.map((a) => a.amount);
  if (!verified) return { ok: false, error: "BDT_NOT_VERIFIED", expected };
  if (accepted.length === 0) return { ok: false, error: "BDT_ALREADY_PAID", expected };
  const match = accepted.find((a) => a.amount === amount);
  if (!Number.isInteger(amount) || !match)
    return { ok: false, error: "BDT_INVALID_AMOUNT", expected };
  return { ok: true, kind: match.kind };
}

/**
 * L'acompte est-il proposé ? Avant l'échéance des acomptes, hors liste
 * d'attente, et seulement si CHAQUE tarif dépasse le montant de l'acompte.
 */
export function depositAvailable(args: {
  now: Date;
  depositDeadline: Date;
  waitlisted: boolean;
  fares: number[];
  depositAmount: number;
}): boolean {
  return (
    args.now.getTime() < args.depositDeadline.getTime() &&
    !args.waitlisted &&
    args.fares.length > 0 &&
    args.fares.every((f) => f > args.depositAmount)
  );
}

/** Montant à payer maintenant, selon la formule choisie à la réservation. */
export function amountToPayNow(
  p: PayablePassenger,
  plan: PaymentPlan,
  depositAmount: number,
): number {
  const due = amountDue(p);
  if (plan === "deposit" && p.paid === 0 && due > depositAmount) return depositAmount;
  return due;
}

/** Remboursement proposé par défaut après annulation : versé − frais d'annulation. */
export function suggestedRefund(paid: number, cancellationFee: number): number {
  return Math.max(0, paid - cancellationFee);
}

/**
 * Référence normalisée : même règle que la colonne SQL
 * reference_normalized = upper(btrim(reference)) (btrim ne retire que les espaces).
 */
export function normalizeReference(ref: string): string {
  return ref.replace(/^ +| +$/g, "").toUpperCase();
}
