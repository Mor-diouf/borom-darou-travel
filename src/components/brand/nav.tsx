import { BusFront, House, Info, Ticket } from "lucide-react";
import { Link, useLocation } from "react-router";

import { cn } from "@/lib/utils";

const ITEMS = [
  { to: "/", label: "Accueil", icon: House, match: (p: string) => p === "/" },
  {
    to: "/#voyages",
    label: "Réserver",
    icon: BusFront,
    match: (p: string) => p.startsWith("/reserver") || p.startsWith("/voyages"),
  },
  {
    to: "/mes-billets",
    label: "Mes billets",
    icon: Ticket,
    match: (p: string) => p.startsWith("/mes-billets") || p.startsWith("/paiement"),
  },
  {
    to: "/informations",
    label: "Informations",
    icon: Info,
    match: (p: string) => p.startsWith("/informations") || p.startsWith("/guide"),
  },
];

/** Navigation de l'en-tête (ordinateur) : onglet actif souligné d'orange. */
export function TopNav() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Navigation principale" className="hidden gap-1 md:flex">
      {ITEMS.map(({ to, label, match }) => {
        const actif = match(pathname);
        return (
          <Link
            key={to}
            to={to}
            aria-current={actif ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center border-b-4 px-2 font-semibold whitespace-nowrap transition-colors hover:text-white lg:px-3",
              actif ? "border-orange-450 text-white" : "border-transparent text-white/85",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Barre fixée en bas de l'écran sur mobile : 4 icônes et libellés, cibles ≥ 44 px. */
export function BottomNav() {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Navigation principale (mobile)"
      className="fixed inset-x-0 bottom-0 z-40 border-t-[3px] border-orange-450 bg-navy-900 pb-(--safe-bottom) md:hidden print:hidden"
    >
      <ul className="grid grid-cols-4">
        {ITEMS.map(({ to, label, icon: Icon, match }) => {
          const actif = match(pathname);
          return (
            <li key={to}>
              <Link
                to={to}
                aria-current={actif ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors min-[360px]:text-xs",
                  actif ? "text-orange-400" : "text-white/80",
                )}
              >
                <Icon aria-hidden className="size-5" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
