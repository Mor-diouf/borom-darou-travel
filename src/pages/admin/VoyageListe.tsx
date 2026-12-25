import { FileSpreadsheet, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";

import { ActionError, PageHead } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { useAdminAction, useAdminTrips } from "@/hooks/useAdmin";
import type { AdminPassenger, AdminTrip } from "@/lib/domain/admin-types";
import { formatMoneyShort } from "@/lib/domain/money";
import { routeLabel } from "@/lib/domain/public-types";
import { formatLongDateTime } from "@/lib/domain/time";
import { exporterExcel, listColumns, listRows } from "@/lib/export-passagers";
import { isNative } from "@/lib/native";
import { lire } from "@/lib/rpc";
import { supabase } from "@/lib/supabase";

/** Feuille d'appel des passagers validés : à imprimer ou à ouvrir dans Excel. */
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
        <ActionError error={excel.error} />
        {isNative ? (
          <Notice tone="info">
            Pour imprimer ou télécharger le fichier Excel, ouvrez cette page sur le site.
          </Notice>
        ) : (
          <div className="grid gap-2 min-[400px]:grid-cols-2">
            <Button disabled={!query.data || excel.isPending} onClick={() => excel.mutate()}>
              <FileSpreadsheet aria-hidden /> Excel
            </Button>
            <Button variant="outline" disabled={!query.data} onClick={() => window.print()}>
              <Printer aria-hidden /> Imprimer
            </Button>
          </div>
        )}
      </Card>
      <Loaded query={query}>
        {(feuilles) =>
          feuilles.map(({ trip: t, passengers }) => {
            const lignes = listRows(passengers, montants);
            return (
              <Card
                key={t.id}
                className="space-y-3 print:break-after-page print:p-0 print:shadow-none"
              >
                <div>
                  <h2 className="text-lg font-extrabold">
                    {t.bus_label} · {t.university} · {routeLabel(t.cities)}
                  </h2>
                  <p className="text-muted-foreground">
                    {formatLongDateTime(t.departure_at)} · {lignes.length}{" "}
                    {lignes.length > 1 ? "passagers validés" : "passager validé"}
                  </p>
                </div>
                <div className="-mx-5 overflow-x-auto px-5 print:mx-0 print:overflow-visible print:px-0">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-navy-900">
                        {listColumns(montants).map((c) => (
                          <th key={c} className="py-2 pr-3 whitespace-nowrap">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#dbe4ee]">
                      {lignes.map((l) => (
                        <tr key={l[0]}>
                          {l.map((v, i) => (
                            <td
                              key={listColumns(montants)[i]}
                              className={`py-2 pr-3 tabular-nums ${i === 1 ? "min-w-36 font-semibold" : "whitespace-nowrap"}`}
                            >
                              {i >= 6 ? formatMoneyShort(Number(v)) : v}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {montants && (
                  <p className="border-t-2 border-navy-900 pt-3 text-right font-bold">
                    Payé : {formatMoneyShort(lignes.reduce((n, l) => n + Number(l[7]), 0))} · Reste
                    à encaisser : {formatMoneyShort(lignes.reduce((n, l) => n + Number(l[8]), 0))}
                  </p>
                )}
              </Card>
            );
          })
        }
      </Loaded>
    </>
  );
}
