/**
 * Liste des passagers d'une caravane, regroupés par lieu de montée, et son fichier
 * Excel. La bibliothèque Excel n'est téléchargée qu'au clic.
 */
import type { AdminPassenger, AdminTrip } from "./domain/admin-types";
import { sansAccents } from "./domain/admin-view";
import { formatPhone } from "./domain/identity";
import { routeLabel } from "./domain/public-types";
import { formatLongDateTime } from "./domain/time";
import type { Direction } from "./domain/types";

export interface ListPlace {
  /** Lieu de montée précis ; vide s'il porte le nom de la ville. */
  name: string | null;
  passengers: AdminPassenger[];
}

/** Une ville où l'on monte, avec ses lieux de montée. */
export interface ListGroup {
  city: string;
  count: number;
  places: ListPlace[];
}

const fr = (a: string, b: string) => a.localeCompare(b, "fr");
const parNom = (a: AdminPassenger, b: AdminPassenger) => fr(a.full_name, b.full_name);

/**
 * Passagers validés, regroupés là où ils montent, dans l'ordre de la route.
 * Au retour, tous montent à l'université : ils sont rangés par arrêt de descente.
 */
export function listGroups(
  trip: Pick<AdminTrip, "direction" | "cities">,
  passengers: AdminPassenger[],
): ListGroup[] {
  const aller = trip.direction === "to_campus";
  const valides = passengers
    .filter((p) => p.status === "confirmed" || p.status === "boarded")
    .sort((a, b) => a.stop_position - b.stop_position || parNom(a, b));
  const villes = Map.groupBy(valides, (p) => (aller ? p.stop : trip.cities[0]!));
  return [...villes].map(([city, tous]) => ({
    city,
    count: tous.length,
    places: [...Map.groupBy(tous, (p) => p.boarding_point)]
      .sort(([a], [b]) => fr(a, b))
      .map(([lieu, ici]) => ({ name: lieu === city ? null : lieu, passengers: ici })),
  }));
}

/** Où descend un passager : l'arrêt, et le lieu précis s'il y en a un. */
export const dropOff = (p: AdminPassenger): string =>
  p.dropoff_point && p.dropoff_point !== p.stop ? `${p.stop} · ${p.dropoff_point}` : p.stop;

/** Colonnes de la liste. La version chauffeur n'a aucun montant. */
export function listColumns(direction: Direction, montants: boolean): string[] {
  return [
    "N°",
    "Prénom et nom",
    "Téléphone",
    ...(direction === "from_campus" ? ["Descente"] : []),
    ...(montants ? ["Tarif", "Payé", "Reste à encaisser"] : []),
  ];
}

/** « 1 passager », « 12 passagers » */
export const countLabel = (n: number): string => `${n} ${n > 1 ? "passagers" : "passager"}`;

export const listTotal = (
  groupes: ListGroup[],
  champ: "price" | "paid_amount" | "remaining",
): number =>
  groupes
    .flatMap((g) => g.places)
    .flatMap((l) => l.passengers)
    .reduce((n, p) => n + p[champ], 0);

/** « passagers-bus-1-2027-01-02.xlsx » */
export function listFileName(
  trips: AdminTrip[],
  montants: boolean,
  type: "xlsx" | "pdf" = "xlsx",
): string {
  const bus =
    trips.length === 1 ? sansAccents(trips[0]!.bus_label).replace(/[^a-z0-9]+/g, "-") : "";
  return `${["passagers", bus, trips[0]!.departure_at.slice(0, 10), montants ? "" : "chauffeur"]
    .filter(Boolean)
    .join("-")}.${type}`;
}

/** Un onglet par bus, et un onglet « Total » s'il y a plusieurs bus. */
export async function exporterExcel(
  bus: { trip: AdminTrip; passengers: AdminPassenger[] }[],
  montants: boolean,
): Promise<void> {
  const { default: ecrire } = await import("write-excel-file/browser");
  const gras = { fontWeight: "bold" } as const;
  const titre = { ...gras, backgroundColor: "#062859", textColor: "#ffffff" } as const;
  const ville = { ...gras, backgroundColor: "#ffb068" } as const;
  const lieu = { ...gras, backgroundColor: "#e3effa" } as const;
  const nombre = (value: number, style = {}) => ({ value, format: "#,##0", ...style });

  const contenu = bus.map(({ trip, passengers }) => {
    const groupes = listGroups(trip, passengers);
    return { trip, groupes, inscrits: groupes.reduce((n, g) => n + g.count, 0) };
  });
  const onglets = contenu.map(({ trip, groupes, inscrits }, i) => {
    const colonnes = listColumns(trip.direction, montants);
    const retour = trip.direction === "from_campus";
    /** Une ligne colorée sur toute la largeur. */
    const bandeau = (value: string, style: object) =>
      colonnes.map((_, c) => ({ value: c === 0 ? value : "", ...style }));
    let numero = 0;
    return {
      // Excel : 31 caractères au plus, sans : \ / ? * [ ], et jamais deux fois le même nom
      sheet: `${i + 1}. ${trip.bus_label.replace(/[:\\/?*[\]]/g, " ")}`.slice(0, 31),
      orientation: "landscape" as const,
      stickyRowsCount: 3,
      columns: [5, 32, 16, ...(retour ? [36] : []), ...(montants ? [12, 12, 18] : [])].map(
        (width) => ({ width }),
      ),
      data: [
        [{ value: `${trip.bus_label} · ${trip.university} · ${routeLabel(trip.cities)}`, ...gras }],
        [{ value: formatLongDateTime(trip.departure_at) }],
        colonnes.map((value) => ({ value, ...titre })),
        ...groupes.flatMap((g) => [
          bandeau(`${g.city} : ${countLabel(g.count)}`, ville),
          ...g.places.flatMap((l) => [
            ...(l.name ? [bandeau(`${l.name} : ${countLabel(l.passengers.length)}`, lieu)] : []),
            ...l.passengers.map((p) => [
              nombre(++numero),
              { value: p.full_name },
              { value: formatPhone(p.phone) },
              ...(retour ? [{ value: dropOff(p) }] : []),
              ...(montants ? [nombre(p.price), nombre(p.paid_amount), nombre(p.remaining)] : []),
            ]),
          ]),
        ]),
        [
          null,
          { value: `Total : ${countLabel(inscrits)}`, ...gras },
          null,
          ...(retour ? [null] : []),
          ...(montants
            ? (["price", "paid_amount", "remaining"] as const).map((c) =>
                nombre(listTotal(groupes, c), gras),
              )
            : []),
        ],
      ],
    };
  });
  if (montants && contenu.length > 1) {
    const lignes = contenu.map(({ trip, groupes, inscrits }) => ({
      nom: trip.bus_label,
      valeurs: [inscrits, listTotal(groupes, "paid_amount"), listTotal(groupes, "remaining")],
    }));
    onglets.push({
      sheet: "Total",
      orientation: "landscape",
      stickyRowsCount: 1,
      columns: [30, 14, 18, 20].map((width) => ({ width })),
      data: [
        ["Bus", "Passagers", "Payé", "Reste à encaisser"].map((value) => ({ value, ...titre })),
        ...lignes.map((l) => [{ value: l.nom }, ...l.valeurs.map((v) => nombre(v))]),
        [
          { value: "Total", ...gras },
          ...[0, 1, 2].map((c) =>
            nombre(
              lignes.reduce((n, l) => n + l.valeurs[c]!, 0),
              gras,
            ),
          ),
        ],
      ],
    });
  }
  // worker: false : nos règles de sécurité interdisent les scripts créés à la volée
  await ecrire(onglets, { worker: false }).toFile(
    listFileName(
      bus.map((b) => b.trip),
      montants,
    ),
  );
}
