import { Link } from "react-router";

import { SIGNATURE } from "@/content/engagements";
import { fullBrand, type PublicSettings } from "@/lib/domain/public-types";

import { Waves } from "./waves";

const LIENS = [
  { to: "/guide", label: "Comment ça marche ?" },
  { to: "/informations/conditions", label: "Conditions de voyage" },
  { to: "/informations", label: "Nous contacter" },
  { to: "/admin", label: "Administration" },
];

/** Pied de page : vagues puis bandeau bleu (DESIGN §3.8). */
export function SiteFooter({ settings }: { settings: PublicSettings }) {
  return (
    <footer className="mt-8 print:hidden">
      <Waves className="h-12 w-full" />
      {/* Sur mobile, on laisse la place de la barre de navigation fixe */}
      <div className="-mt-px bg-navy-600 px-4 pt-6 pb-[calc(5rem+var(--safe-bottom))] text-center text-white md:pb-8">
        <p className="font-bold text-balance">{SIGNATURE}</p>
        <nav aria-label="Liens utiles" className="mt-3 flex flex-wrap justify-center gap-x-5">
          {LIENS.map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              className="flex min-h-11 items-center text-sm text-white/85 underline-offset-4 hover:text-white hover:underline"
            >
              {label}
            </Link>
          ))}
        </nav>
        <p className="mt-3 text-xs text-white/70">{fullBrand(settings)}</p>
      </div>
    </footer>
  );
}
