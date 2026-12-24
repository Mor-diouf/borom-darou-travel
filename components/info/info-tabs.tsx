"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const ONGLETS = [
  { href: "/informations", label: "Le responsable" },
  { href: "/informations/engagements", label: "Nos engagements" },
  { href: "/informations/avantages", label: "Avantages" },
  { href: "/informations/conditions", label: "Conditions" },
  { href: "/informations/notes", label: "Notes" },
  { href: "/guide", label: "Comment ça marche ?" },
];

export function InfoTabsView({ path }: { path: string | null }) {
  return (
    <nav aria-label="Informations" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex w-max gap-2">
        {ONGLETS.map((o) => {
          const actif = path === o.href;
          return (
            <li key={o.href}>
              <Link
                href={o.href}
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

export function InfoTabs() {
  return <InfoTabsView path={usePathname()} />;
}
