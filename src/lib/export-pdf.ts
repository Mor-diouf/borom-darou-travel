/**
 * La liste des passagers en PDF : le même contenu que le fichier Excel, prêt à envoyer
 * ou à imprimer. La bibliothèque PDF n'est téléchargée qu'au clic.
 */
import type { CellInput, RowInput } from "jspdf-autotable";

import type { AdminPassenger, AdminTrip } from "./domain/admin-types";
import { formatPhone } from "./domain/identity";
import { formatMoneyShort } from "./domain/money";
import { routeLabel } from "./domain/public-types";
import { formatLongDateTime } from "./domain/time";
import {
  countLabel,
  dropOff,
  listColumns,
  listFileName,
  listGroups,
  listTotal,
} from "./export-passagers";

const MARINE = "#062859";
const MARGE = 12;

/** La police du PDF ne connaît que l'alphabet latin : les autres signes sont remplacés. */
export function pourPdf(texte: string): string {
  return texte
    .replace(/\s/g, " ")
    .replace(/→/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "Oe")
    .replace(/ŋ/g, "n")
    .replace(/Ŋ/g, "N")
    .normalize("NFC")
    .replace(/[^ -ÿ]/g, (c) => c.normalize("NFD").replace(/[^ -ÿ]/g, "") || "?");
}

/** Lignes du tableau : une bande par ville, puis par lieu de montée, puis les passagers. */
export function pdfRows(
  trip: AdminTrip,
  passengers: AdminPassenger[],
  montants: boolean,
): RowInput[] {
  const groupes = listGroups(trip, passengers);
  const colonnes = listColumns(trip.direction, montants).length;
  const bandeau = (texte: string, fillColor: string): CellInput[] => [
    { content: pourPdf(texte), colSpan: colonnes, styles: { fillColor, fontStyle: "bold" } },
  ];
  if (groupes.length === 0) return [bandeau("Aucun passager validé pour l'instant.", "#ffffff")];
  let numero = 0;
  const lignes: RowInput[] = groupes.flatMap((g) => [
    bandeau(`${g.city} : ${countLabel(g.count)}`, "#ffb068"),
    ...g.places.flatMap((l) => [
      ...(l.name ? [bandeau(`${l.name} : ${countLabel(l.passengers.length)}`, "#e3effa")] : []),
      ...l.passengers.map((p) =>
        [
          String(++numero),
          p.full_name,
          formatPhone(p.phone),
          ...(trip.direction === "from_campus" ? [dropOff(p)] : []),
          ...(montants ? [p.price, p.paid_amount, p.remaining].map(formatMoneyShort) : []),
        ].map(pourPdf),
      ),
    ]),
  ]);
  if (montants) {
    const total = (["price", "paid_amount", "remaining"] as const).map((c) => ({
      content: pourPdf(formatMoneyShort(listTotal(groupes, c))),
      styles: { fontStyle: "bold" as const },
    }));
    lignes.push([
      { content: "Total", colSpan: colonnes - 3, styles: { fontStyle: "bold" } },
      ...total,
    ]);
  }
  return lignes;
}

/** Chaque bus commence sur une nouvelle page. */
export async function exporterPdf(
  bus: { trip: AdminTrip; passengers: AdminPassenger[] }[],
  montants: boolean,
): Promise<void> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ format: "a4" });
  const largeur = doc.internal.pageSize.getWidth() - 2 * MARGE;
  doc.setTextColor(MARINE);

  bus.forEach(({ trip, passengers }, i) => {
    if (i > 0) doc.addPage();
    const inscrits = listGroups(trip, passengers).reduce((n, g) => n + g.count, 0);
    doc.setFont("helvetica", "bold").setFontSize(14);
    const titre = doc.splitTextToSize(
      pourPdf(`${trip.bus_label} · ${trip.university} · ${routeLabel(trip.cities)}`),
      largeur,
    ) as string[];
    doc.text(titre, MARGE, 18);
    const dessous = 18 + titre.length * 6;
    doc.setFont("helvetica", "normal").setFontSize(11);
    doc.text(
      pourPdf(`${formatLongDateTime(trip.departure_at)} · ${countLabel(inscrits)}`),
      MARGE,
      dessous,
    );
    const colonnes = listColumns(trip.direction, montants).map(pourPdf);
    const n = colonnes.length;
    autoTable(doc, {
      startY: dessous + 5,
      margin: { left: MARGE, right: MARGE, bottom: 16 },
      theme: "grid",
      rowPageBreak: "avoid",
      head: [colonnes],
      headStyles: { fillColor: MARINE, textColor: "#ffffff" },
      // Lignes serrées : un bus de 60 passagers tient sur deux pages
      styles: {
        fontSize: 10,
        cellPadding: { vertical: 1.3, horizontal: 1.8 },
        textColor: MARINE,
        lineColor: "#c9d9e8",
      },
      columnStyles: {
        0: { cellWidth: 11 },
        2: { cellWidth: 28 },
        // Un montant n'est jamais coupé en deux lignes
        ...(montants && {
          [n - 3]: { cellWidth: "wrap" },
          [n - 2]: { cellWidth: "wrap" },
          [n - 1]: { cellWidth: 25 },
        }),
      },
      body: pdfRows(trip, passengers, montants),
    });
  });

  // Numéros de page, une fois que l'on connaît leur nombre
  const pages = doc.getNumberOfPages();
  doc.setFont("helvetica", "normal").setFontSize(9);
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.text(`Page ${p} / ${pages}`, MARGE + largeur, 290, { align: "right" });
  }
  doc.save(
    listFileName(
      bus.map((b) => b.trip),
      montants,
      "pdf",
    ),
  );
}
