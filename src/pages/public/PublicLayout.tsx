import { WifiOff } from "lucide-react";
import { Outlet, ScrollRestoration, useLocation } from "react-router";

import { BottomNav } from "@/components/brand/nav";
import { SiteFooter } from "@/components/brand/site-footer";
import { SiteHeader } from "@/components/brand/site-header";
import { useOnline } from "@/hooks/useOnline";
import { useSettings } from "@/hooks/useSettings";

/** Cadre des pages publiques : en-tête marine, navigation basse sur mobile, pied à vagues. */
export function PublicLayout() {
  const settings = useSettings();
  const enLigne = useOnline();
  const { pathname } = useLocation();
  // Pendant la réservation, rien ne détourne l'attention : ni menu, ni pied de page.
  const reservation = pathname.startsWith("/reserver/");
  // Ces pages ont leur propre barre d'action en bas du téléphone (StickyBar).
  const barreAction = reservation || pathname.startsWith("/voyages/");
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenu"
        className="sr-only z-50 rounded-full bg-orange-450 px-4 py-2 font-bold text-navy-900 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Aller au contenu
      </a>
      <SiteHeader settings={settings} />
      {!enLigne && (
        <p
          role="status"
          className="flex items-center justify-center gap-2 bg-orange-100 px-4 py-2 text-center text-sm font-semibold text-navy-900"
        >
          <WifiOff aria-hidden className="size-4 shrink-0" />
          Vous êtes hors connexion. Les places affichées ont pu changer.
        </p>
      )}
      <main
        id="contenu"
        className={`page flex-1 pt-5 md:py-8 ${reservation ? "pb-[calc(7rem+var(--safe-bottom))]" : "pb-6"}`}
      >
        <Outlet />
      </main>
      {!reservation && <SiteFooter settings={settings} />}
      {!barreAction && <BottomNav />}
      {/* Remonte en haut à chaque nouvelle page et suit les liens « /#universites » */}
      <ScrollRestoration />
    </div>
  );
}
