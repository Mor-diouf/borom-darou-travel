import { ChevronRight, SearchX } from "lucide-react";
import { useSearchParams } from "react-router";

import { StatusPill } from "@/components/ui/status-pill";
import type { AdminPassenger } from "@/lib/domain/admin-types";
import { initials } from "@/lib/domain/admin-view";
import { formatPhone } from "@/lib/domain/identity";
import { formatMoneyShort } from "@/lib/domain/money";
import { formatShortDateTime } from "@/lib/domain/time";

import { Empty } from "./parts";
import { PassengerSheet } from "./passenger-sheet";

/**
 * Liste de passagers ; un appui ouvre la fiche. La fiche ouverte est dans
 * l'adresse (« ?passager=… ») : le bouton « retour » du téléphone la referme.
 */
export function PassengerList({
  passengers,
  showTrip,
}: {
  passengers: AdminPassenger[];
  /** Affiche aussi le bus (recherche dans tous les voyages). */
  showTrip?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const ouvrir = (id: string | null) => {
    const suite = new URLSearchParams(params);
    if (id) suite.set("passager", id);
    else suite.delete("passager");
    setParams(suite, { preventScrollReset: true, replace: id === null });
  };
  const ouvert = params.get("passager");

  return (
    <>
      {passengers.length === 0 ? (
        <Empty icon={<SearchX aria-hidden />}>
          <p className="font-semibold">Aucun passager.</p>
        </Empty>
      ) : (
        <ul className="divide-y divide-[#e6eef6] overflow-hidden rounded-[20px] bg-white shadow-card">
          {passengers.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => ouvrir(p.id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sky-50"
              >
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-extrabold max-[359px]:hidden"
                >
                  {initials(p.full_name)}
                </span>
                <span className="min-w-0 flex-1 leading-snug">
                  <strong className="block wrap-anywhere">{p.full_name}</strong>
                  <span className="block text-sm text-muted-foreground">
                    {showTrip
                      ? `${p.bus_label} · ${formatShortDateTime(p.departure_at)}`
                      : `${p.stop} · ${formatPhone(p.phone)}`}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 text-sm">
                  <StatusPill status={p.status} short className="px-2.5 py-0.5" />
                  {(p.status === "confirmed" || p.status === "boarded") && p.remaining > 0 && (
                    <span className="whitespace-nowrap text-muted-foreground">
                      reste {formatMoneyShort(p.remaining)}
                    </span>
                  )}
                </span>
                <ChevronRight
                  aria-hidden
                  className="size-5 shrink-0 text-slate-400 max-md:hidden"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      {ouvert && <PassengerSheet key={ouvert} id={ouvert} onClose={() => ouvrir(null)} />}
    </>
  );
}
