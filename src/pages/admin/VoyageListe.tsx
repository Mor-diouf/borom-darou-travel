import { FileSpreadsheet, FileText, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { useParams } from "react-router";

import { ActionError, PageHead } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { useAdminAction, useAdminTrips } from "@/hooks/useAdmin";
import type { AdminPassenger, AdminTrip } from "@/lib/domain/admin-types";
import { formatPhone, telUrl } from "@/lib/domain/identity";
import { formatMoneyShort } from "@/lib/domain/money";
import { routeLabel } from "@/lib/domain/public-types";
import { formatLongDateTime } from "@/lib/domain/time";
import {
  countLabel,
  dropOff,
  exporterExcel,
  listColumns,
  listGroups,
  listTotal,
} from "@/lib/export-passagers";
import { exporterPdf } from "@/lib/export-pdf";
import { isNative } from "@/lib/native";
import { lire } from "@/lib/rpc";
import { supabase } from "@/lib/supabase";

/** Passagers validés, regroupés par lieu de montée : à télécharger (PDF ou Excel) ou à imprimer. */
export function VoyageListe() {
  const { id = "" } = useParams();
  return (
    <Loaded query={useAdminTrips()}>
      {(trips) => {
        const trip = trips.find((t) => t.id === id);
        if (!trip) return <Notice tone="warning">Ce voyage est introuvable.</Notice>;
        const freres = trips.filter(
          (t) =>
            !t.deleted_at &&
            t.route_id === trip.route_id &&
            t.direction === trip.direction &&
            t.departure_at === trip.departure_at,
        );
        return <Feuilles trip={trip} freres={freres} />;
      }}
    </Loaded>
  );
}

function Feuilles({ trip, freres }: { trip: AdminTrip; freres: AdminTrip[] }) {
  const [montants, setMontants] = useState(true);
  const [tous, setTous] = useState(false);
  const bus = tous ? freres : [trip];
  const query = useQuery({
    queryKey: ["admin", "liste", bus.map((t) => t.id)],
    // Un bus à la fois : une seule lecture ne renvoie jamais plus de 1 000 lignes.
    queryFn: () =>
      Promise.all(
        bus.map(async (t) => ({
          trip: t,
          passengers: await lire<AdminPassenger[]>(
            supabase
              .from("admin_passengers")
              .select()
              .eq("trip_id", t.id)
              .in("status", ["confirmed", "boarded"]),
          ),
        })),
      ),
  });
  const excel = useAdminAction(() => exporterExcel(query.data ?? [], montants), {
    message: "Fichier Excel téléchargé",
  });
  const pdf = useAdminAction(() => exporterPdf(query.data ?? [], montants), {
    message: "Fichier PDF téléchargé",
  });
  return (
    <>
      <PageHead title="Liste des passagers" />
      <Card className="space-y-4 print:hidden">
        <Checkbox checked={!montants} onChange={(e) => setMontants(!e.target.checked)}>
          Version chauffeur, sans les montants
        </Checkbox>
        {freres.length > 1 && (
          <Checkbox checked={tous} onChange={(e) => setTous(e.target.checked)}>
            Les {freres.length} bus de ce départ
          </Checkbox>
        )}
        <ActionError error={pdf.error ?? excel.error} />
        {isNative ? (
          <Notice tone="info">
            Pour télécharger ou imprimer la liste, ouvrez cette page sur le site.
          </Notice>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            <Button disabled={!query.data || pdf.isPending} onClick={() => pdf.mutate()}>
              <FileText aria-hidden /> Télécharger (PDF)
            </Button>
            <Button
              variant="outline"
              disabled={!query.data || excel.isPending}
              onClick={() => excel.mutate()}
            >
              <FileSpreadsheet aria-hidden /> Télécharger (Excel)
            </Button>
            <Button variant="outline" disabled={!query.data} onClick={() => window.print()}>
              <Printer aria-hidden /> Imprimer
            </Button>
          </div>
        )}
      </Card>
      <Loaded query={query}>
        {(feuilles) =>
          feuilles.map(({ trip: t, passengers }) => (
            <Feuille key={t.id} trip={t} passengers={passengers} montants={montants} />
          ))
        }
      </Loaded>
    </>
  );
}

/** La liste d'un bus : une bande par ville, puis par lieu de montée. */
function Feuille({
  trip: t,
  passengers,
  montants,
}: {
  trip: AdminTrip;
  passengers: AdminPassenger[];
  montants: boolean;
}) {
  const groupes = listGroups(t, passengers);
  const inscrits = groupes.reduce((n, g) => n + g.count, 0);
  const colonnes = listColumns(t.direction, montants);
  let numero = 0;
  return (
    <Card className="space-y-3 print:break-after-page print:p-0 print:shadow-none">
      <div>
        <h2 className="text-lg font-extrabold wrap-anywhere">
          {t.bus_label} · {t.university} · {routeLabel(t.cities)}
        </h2>
        <p className="text-muted-foreground">
          {formatLongDateTime(t.departure_at)} · {countLabel(inscrits)}
        </p>
        {t.pending > 0 && (
          <p className="text-sm text-muted-foreground print:hidden">
            Seuls les passagers validés sont dans la liste. En attente : {t.pending}.
          </p>
        )}
      </div>
      {inscrits === 0 ? (
        <p className="font-semibold">Aucun passager validé pour l&apos;instant.</p>
      ) : (
        <div className="-mx-5 overflow-x-auto px-5 print:mx-0 print:overflow-visible print:px-0">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b-2 border-navy-900">
                {colonnes.map((c) => (
                  <th key={c} className="py-2 pr-3 whitespace-nowrap">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            {groupes.map((g) => (
              <tbody key={g.city} className="divide-y divide-[#dbe4ee]">
                <tr className="break-after-avoid bg-navy-900 text-white">
                  <th colSpan={colonnes.length} className="px-2 py-2 text-base">
                    {g.city} · {countLabel(g.count)}
                  </th>
                </tr>
                {g.places.map((l) => (
                  <Fragment key={l.name}>
                    {l.name && (
                      <tr className="break-after-avoid bg-sky-100">
                        <th colSpan={colonnes.length} className="px-2 py-1.5">
                          {l.name} · {countLabel(l.passengers.length)}
                        </th>
                      </tr>
                    )}
                    {l.passengers.map((p) => (
                      <tr key={p.id} className="break-inside-avoid">
                        <td className="py-2 pr-3 pl-2 tabular-nums">{++numero}</td>
                        <td className="min-w-36 py-2 pr-3 font-semibold wrap-anywhere">
                          {p.full_name}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap tabular-nums">
                          <a href={telUrl(p.phone)}>{formatPhone(p.phone)}</a>
                        </td>
                        {t.direction === "from_campus" && (
                          <td className="min-w-36 py-2 pr-3">{dropOff(p)}</td>
                        )}
                        {montants &&
                          [p.price, p.paid_amount, p.remaining].map((v, i) => (
                            <td
                              key={["tarif", "payé", "reste"][i]}
                              className="py-2 pr-3 whitespace-nowrap tabular-nums"
                            >
                              {formatMoneyShort(v)}
                            </td>
                          ))}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      {montants && inscrits > 0 && (
        <p className="border-t-2 border-navy-900 pt-3 text-right font-bold">
          Payé : {formatMoneyShort(listTotal(groupes, "paid_amount"))} · Reste à encaisser :{" "}
          {formatMoneyShort(listTotal(groupes, "remaining"))}
        </p>
      )}
    </Card>
  );
}
