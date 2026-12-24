/** Le journal en phrases simples : de quoi il s'agit, et ce qui a changé. */
import type { JournalEntry } from "./admin-types";
import { formatPhone } from "./identity";
import { formatMoneyShort } from "./money";
import { formatShortDateTime } from "./time";

/** Champs montrés avec leur valeur avant et après. Les autres ne sont pas détaillés. */
const CHAMPS: Record<string, [string, (v: unknown) => string]> = {
  full_name: ["Nom", String],
  phone: ["Téléphone", (v) => formatPhone(String(v))],
  price: ["Tarif", (v) => formatMoneyShort(Number(v))],
  fare: ["Tarif", (v) => formatMoneyShort(Number(v))],
  seat_no: ["Place", String],
  bus_label: ["Bus", String],
  capacity: ["Places", String],
  departure_at: ["Départ", (v) => formatShortDateTime(String(v))],
  boarding_time: ["Embarquement", (v) => String(v).slice(0, 5)],
  payment_url: ["Lien de paiement", String],
  contact_phone: ["Téléphone", (v) => formatPhone(String(v))],
  whatsapp_phone: ["WhatsApp", (v) => formatPhone(String(v))],
  orange_money_number: ["Orange Money", (v) => formatPhone(String(v))],
  mixx_number: ["Mixx", (v) => formatPhone(String(v))],
  deposit_amount: ["Acompte", (v) => formatMoneyShort(Number(v))],
  booking_expiry_hours: ["Délai de validation", (v) => `${String(v)} h`],
  refuse_reason: ["Motif", String],
  cancel_reason: ["Motif", String],
  role: ["Rôle", String],
};

export const ACTORS = { admin: "Équipe", passenger: "Étudiant", system: "Automatique" };

/** « Awa Diop, Fatou Sarr · Bus 1 » */
export function journalSubject(e: JournalEntry): string {
  const uniques = (l: (string | null)[]) => [...new Set(l.filter(Boolean))];
  // Les passagers d'abord : le nom des arrêts d'un nouveau voyage n'apprend rien.
  const gens = uniques(
    e.changes
      .filter((c) =>
        ["passengers", "bookings", "admins", "refunds", "passenger_moves"].includes(c.table),
      )
      .map((c) => c.name),
  );
  const bus = uniques(e.changes.map((c) => c.bus));
  return [gens.join(", "), bus.join(", ")].filter(Boolean).join(" · ");
}

/** « Téléphone : 77 123 45 67 → 78 000 00 00 », sans répétition. */
export function journalDetails(e: JournalEntry): string[] {
  const lignes = e.changes
    .filter((c) => c.op === "UPDATE")
    .flatMap((c) =>
      Object.entries(c.fields).flatMap(([champ, [avant, apres]]) => {
        const [nom, texte] = CHAMPS[champ] ?? [];
        if (!nom || !texte) return [];
        const lu = (v: unknown) => (v === null || v === "" ? "vide" : texte(v));
        const ou = c.table === "trip_stops" ? ` (${c.name})` : "";
        return [`${nom}${ou} : ${lu(avant)} → ${lu(apres)}`];
      }),
    );
  return [...new Set(lignes)];
}
