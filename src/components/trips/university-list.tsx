import { ChevronRight, GraduationCap } from "lucide-react";
import { Link } from "react-router";

import { Loaded } from "@/components/ui/loaded";
import { useUniversities } from "@/hooks/useTrips";
import type { PublicUniversity } from "@/lib/domain/public-types";
import { cn } from "@/lib/utils";

const departs = (n: number) =>
  n === 0 ? "Aucun départ ouvert" : n === 1 ? "1 départ ouvert" : `${n} départs ouverts`;

/** Première étape : choisir son université. Celles qui sont fermées restent visibles. */
export function UniversityList() {
  return (
    <Loaded query={useUniversities()}>
      {(universites) => (
        <ul className="grid gap-3 md:grid-cols-2 md:gap-4">
          {universites.map((u) => (
            <li key={u.id}>
              {u.is_open ? (
                <Link
                  to={`/universites/${u.id}`}
                  className="group block h-full rounded-[20px] bg-white shadow-card transition-transform hover:-translate-y-0.5"
                >
                  <Ligne universite={u} />
                </Link>
              ) : (
                <div className="h-full rounded-[20px] border-2 border-dashed border-navy-900/15">
                  <Ligne universite={u} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Loaded>
  );
}

function Ligne({ universite: u }: { universite: PublicUniversity }) {
  return (
    <span className="flex min-h-22 items-center gap-3.5 p-4 md:p-5">
      <span
        aria-hidden
        className={cn(
          "flex size-13 shrink-0 items-center justify-center rounded-2xl",
          u.is_open ? "bg-navy-900 text-orange-400" : "bg-slate-200 text-slate-600",
        )}
      >
        <GraduationCap className="size-7" />
      </span>
      <span className="min-w-0 flex-1 leading-snug">
        <strong className="block text-lg leading-tight font-extrabold">{u.name}</strong>
        <span className="mt-1 block text-[15px] text-muted-foreground">
          {u.short_name} ·{" "}
          {u.is_open ? (
            <span className={cn(u.open_trips > 0 && "font-semibold text-success")}>
              {departs(u.open_trips)}
            </span>
          ) : (
            "Indisponible pour l'instant"
          )}
        </span>
      </span>
      {u.is_open && <ChevronRight aria-hidden className="size-6 shrink-0 text-orange-700" />}
    </span>
  );
}
