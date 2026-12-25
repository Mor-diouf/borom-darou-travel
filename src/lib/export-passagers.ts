/** Fichier Excel des passagers. La bibliothèque n'est téléchargée qu'au clic. */
import type { AdminPassenger, AdminTrip } from "./domain/admin-types";
import { formatPhone } from "./domain/identity";
import { routeLabel } from "./domain/public-types";
import { formatLongDateTime } from "./domain/time";

type Cellule = string | number | null;

/** Colonnes de la liste. La version chauffeur n'a aucun montant. */
export function listColumns(montants: boolean): string[] {
  const base = ["N°", "Nom", "Téléphone", "Arrêt", "Embarquement", "Descente"];
  return montants ? [...base, "Tarif", "Payé", "Reste à encaisser"] : base;
}

/** Passagers validés, dans l'ordre de la route puis par nom. */
export function listRows(passengers: AdminPassenger[], montants: boolean): Cellule[][] {
  return passengers
    .filter((p) => p.status === "confirmed" || p.status === "boarded")
    .sort(
      (a, b) => a.stop_position - b.stop_position || a.full_name.localeCompare(b.full_name, "fr"),
    )
    .map((p, i) => [
      i + 1,
      p.full_name,
      formatPhone(p.phone),
      p.stop,
      p.boarding_point,
      p.dropoff_point,
      ...(montants ? [p.price, p.paid_amount, p.remaining] : []),
    ]);
}

/** Un onglet par bus, et un onglet « Total » s'il y a plusieurs bus. */
export async function exporterExcel(
  bus: { trip: AdminTrip; passengers: AdminPassenger[] }[],
  montants: boolean,
): Promise<void> {
  const { default: ecrire } = await import("write-excel-file/browser");
  const titre = {
    fontWeight: "bold",
    backgroundColor: "#062859",
    textColor: "#ffffff",
  } as const;
  const gras = { fontWeight: "bold" } as const;
  const nombre = (value: number, style = {}) => ({ value, format: "#,##0", ...style });
  const cellule = (v: Cellule, colonne: number) =>
    v === null ? null : typeof v === "number" && colonne >= 6 ? nombre(v) : { value: v };
  const total = (lignes: Cellule[][], colonne: number) =>
    lignes.reduce((n, l) => n + Number(l[colonne]), 0);
  const largeurs = [5, 30, 15, 20, 30, 30, 12, 12, 18].map((width) => ({ width }));

  const contenu = bus.map(({ trip, passengers }) => ({
    trip,
    lignes: listRows(passengers, montants),
  }));
  const onglets = contenu.map(({ trip, lignes }, i) => ({
    // Excel : 31 caractères au plus, sans : \ / ? * [ ], et jamais deux fois le même nom
    sheet: `${i + 1}. ${trip.bus_label.replace(/[:\\/?*[\]]/g, " ")}`.slice(0, 31),
    orientation: "landscape" as const,
    stickyRowsCount: 3,
    columns: largeurs.slice(0, listColumns(montants).length),
    data: [
      [{ value: `${trip.bus_label} · ${trip.university} · ${routeLabel(trip.cities)}`, ...gras }],
      [{ value: formatLongDateTime(trip.departure_at) }],
      listColumns(montants).map((value) => ({ value, ...titre })),
      ...lignes.map((l) => l.map(cellule)),
      montants
        ? [
            null,
            { value: `Total : ${lignes.length} passagers`, ...gras },
            null,
            null,
            null,
            null,
            ...[6, 7, 8].map((c) => nombre(total(lignes, c), gras)),
          ]
        : [null, { value: `Total : ${lignes.length} passagers`, ...gras }],
    ],
  }));
  if (montants && contenu.length > 1) {
    onglets.push({
      sheet: "Total",
      orientation: "landscape",
      stickyRowsCount: 1,
      columns: [30, 14, 18, 20].map((width) => ({ width })),
      data: [
        ["Bus", "Passagers", "Payé", "Reste à encaisser"].map((value) => ({ value, ...titre })),
        ...contenu.map(({ trip, lignes }) => [
          { value: trip.bus_label },
          nombre(lignes.length),
          nombre(total(lignes, 7)),
          nombre(total(lignes, 8)),
        ]),
        [
          { value: "Total", ...gras },
          nombre(
            contenu.reduce((n, c) => n + c.lignes.length, 0),
            gras,
          ),
          nombre(
            contenu.reduce((n, c) => n + total(c.lignes, 7), 0),
            gras,
          ),
          nombre(
            contenu.reduce((n, c) => n + total(c.lignes, 8), 0),
            gras,
          ),
        ],
      ],
    });
  }
  const date = bus[0]!.trip.departure_at.slice(0, 10);
  // worker: false : nos règles de sécurité interdisent les scripts créés à la volée
  await ecrire(onglets, { worker: false }).toFile(
    `passagers-${date}${montants ? "" : "-chauffeur"}.xlsx`,
  );
}
