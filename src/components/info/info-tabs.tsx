import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router";

import { cn } from "@/lib/utils";

const ONGLETS = [
  { to: "/informations", label: "Le responsable" },
  { to: "/informations/engagements", label: "Nos engagements" },
  { to: "/informations/avantages", label: "Avantages" },
  { to: "/informations/conditions", label: "Conditions" },
  { to: "/guide", label: "Comment ça marche ?" },
];

/** Onglets des pages d'information ; ils défilent sur un petit écran. */
export function InfoTabs() {
  const { pathname } = useLocation();
  const onglets = useRef<HTMLUListElement>(null);

  // L'onglet actif reste visible, même quand il dépasse de l'écran.
  useEffect(() => {
    onglets.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pathname]);

  return (
    <nav aria-label="Informations" className="-mx-4 overflow-x-auto px-4">
      <ul ref={onglets} className="flex w-max gap-2">
        {ONGLETS.map((o) => {
          const actif = pathname === o.to;
          return (
            <li key={o.to}>
              <Link
                to={o.to}
                aria-current={actif ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center rounded-full border-2 px-4 text-sm font-bold whitespace-nowrap",
                  actif
                    ? "border-navy-900 bg-navy-900 text-white"
                    : "border-navy-900/15 bg-white hover:border-orange-450",
                )}
              >
                {o.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
