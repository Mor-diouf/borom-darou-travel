import { ArrowLeft } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";

import type { PublicSettings } from "@/lib/domain/public-types";

import { BrandName } from "./brand-name";
import { TopNav } from "./nav";

/**
 * Pages « détail » : sur un téléphone, l'en-tête montre leur titre et une flèche
 * de retour, comme dans une application.
 */
function retour(pathname: string, search: string): { to: string; titre: string } | null {
  const [, page, ref] = pathname.split("/");
  if (!ref) return null;
  if (page === "universites") return { to: "/#universites", titre: "Choisir un départ" };
  if (page === "voyages") return { to: "/#universites", titre: "Détail du départ" };
  if (page === "paiement") return { to: "/mes-billets", titre: "Paiement" };
  if (page === "reserver") {
    return { to: search ? pathname : `/voyages/${ref}`, titre: "Réservation" };
  }
  return null;
}

/** En-tête marine à liseré orange (DESIGN §3.1), compact sur mobile. */
export function SiteHeader({ settings }: { settings: PublicSettings }) {
  const { pathname, search, key } = useLocation();
  const navigate = useNavigate();
  const detail = retour(pathname, search);
  // Départ et réservation : la flèche revient d'où l'on vient (l'université et le
  // sens choisis). Page ouverte par un lien partagé : elle mène à l'adresse prévue.
  const arriere = key !== "default" && /^\/(voyages|reserver)\//.test(pathname);
  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-orange-450 bg-navy-900 pt-(--safe-top) text-white print:hidden">
      {detail && (
        <div className="flex h-14 items-center gap-1 px-1.5 md:hidden">
          <Link
            to={detail.to}
            onClick={(e) => {
              if (!arriere) return;
              e.preventDefault();
              void navigate(-1);
            }}
            aria-label="Retour"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl active:bg-white/10"
          >
            <ArrowLeft aria-hidden className="size-6" />
          </Link>
          <p className="min-w-0 flex-1 truncate text-lg font-bold">{detail.titre}</p>
          <Link to="/" aria-label="Accueil" className="mr-2 shrink-0 rounded-lg bg-white p-1">
            <img src="/brand/logo.webp" alt="" width={72} height={46} className="h-7 w-auto" />
          </Link>
        </div>
      )}
      <div
        className={`mx-auto max-w-[66rem] items-center justify-between gap-3 px-4 py-2 md:flex md:py-2.5 ${detail ? "hidden" : "flex"}`}
      >
        <Link to="/" className="flex min-w-0 items-center gap-3">
          <span className="shrink-0 rounded-[10px] bg-white p-1">
            <img
              src="/brand/logo.webp"
              alt=""
              width={72}
              height={46}
              className="h-9 w-auto md:h-[46px]"
            />
          </span>
          <span className="min-w-0 text-[15px] whitespace-nowrap min-[360px]:text-[17px] lg:text-lg">
            <BrandName settings={settings} />
          </span>
        </Link>
        <TopNav />
      </div>
    </header>
  );
}
