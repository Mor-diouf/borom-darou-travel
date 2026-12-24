import type { ReactNode } from "react";
import { Suspense } from "react";

import { BottomNav, BottomNavView } from "@/components/brand/nav";
import { SiteFooter } from "@/components/brand/site-footer";
import { SiteHeader } from "@/components/brand/site-header";
import { getPublicSettings } from "@/lib/server/data/public";

/** Portail public : en-tête marine, navigation basse sur mobile, pied à vagues. */
export default async function PublicLayout({ children }: { children: ReactNode }) {
  const settings = await getPublicSettings();
  return (
    <>
      <a
        href="#contenu"
        className="sr-only z-50 rounded-full bg-orange-450 px-4 py-2 font-bold text-navy-900 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Aller au contenu
      </a>
      <SiteHeader settings={settings} />
      <main id="contenu" className="mx-auto max-w-5xl px-4 py-6 md:py-8">
        {children}
      </main>
      <SiteFooter settings={settings} />
      <Suspense fallback={<BottomNavView path={null} />}>
        <BottomNav />
      </Suspense>
    </>
  );
}
