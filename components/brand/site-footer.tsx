import Link from "next/link";

import { SIGNATURE } from "@/lib/content/guide";
import { fullBrand, type PublicSettings } from "@/lib/domain/public-types";

import { Waves } from "./waves";

/** Pied de page : vagues puis bandeau bleu (DESIGN §3.8). */
export function SiteFooter({ settings }: { settings: PublicSettings }) {
  return (
    <footer className="mt-12 print:hidden">
      <Waves className="h-12 w-full" />
      <div className="bg-navy-600 px-4 pt-6 pb-24 text-center text-white md:pb-8">
        <p className="font-bold">{SIGNATURE}</p>
        <nav
          aria-label="Liens utiles"
          className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-white/85"
        >
          <Link href="/guide" className="underline-offset-4 hover:underline">
            Comment ça marche ?
          </Link>
          <Link href="/informations/conditions" className="underline-offset-4 hover:underline">
            Conditions de voyage
          </Link>
          <Link href="/informations" className="underline-offset-4 hover:underline">
            Nous contacter
          </Link>
          <Link href="/administration" className="underline-offset-4 hover:underline">
            Administration
          </Link>
        </nav>
        <p className="mt-4 text-xs text-white/70">{fullBrand(settings)}</p>
      </div>
    </footer>
  );
}
