"use client";

import { BusFront, House, Info, Ticket } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "Accueil", icon: House, match: (p: string) => p === "/" },
  {
    href: "/#voyages",
    label: "Réserver",
    icon: BusFront,
    match: (p: string) => p.startsWith("/reserver") || p.startsWith("/voyages"),
  },
  {
    href: "/mes-billets",
    label: "Mes billets",
    icon: Ticket,
    match: (p: string) => p.startsWith("/mes-billets"),
  },
  {
    href: "/informations",
    label: "Informations",
    icon: Info,
    match: (p: string) =>
      p.startsWith("/informations") || p.startsWith("/guide") || p.startsWith("/entrainement"),
  },
];

/** Navigation de l'en-tête (ordinateur) : onglet actif souligné d'orange. */
export function TopNavView({ path }: { path: string | null }) {
  return (
    <nav aria-label="Navigation principale" className="hidden gap-1 md:flex">
      {ITEMS.map(({ href, label, match }) => {
        const actif = path !== null && match(path);
        return (
          <Link
            key={href}
            href={href}
            aria-current={actif ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center border-b-4 px-3 font-semibold text-white/85 hover:text-white",
              actif ? "border-orange-450 text-white" : "border-transparent",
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
export function BottomNavView({ path }: { path: string | null }) {
  return (
    <nav
      aria-label="Navigation principale (mobile)"
      className="fixed inset-x-0 bottom-0 z-40 border-t-[3px] border-orange-450 bg-navy-900 pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <ul className="grid grid-cols-4">
        {ITEMS.map(({ href, label, icon: Icon, match }) => {
          const actif = path !== null && match(path);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={actif ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold",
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

export function TopNav() {
  return <TopNavView path={usePathname()} />;
}

export function BottomNav() {
  return <BottomNavView path={usePathname()} />;
}
