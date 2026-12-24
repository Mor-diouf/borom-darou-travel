import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { InfoTabs, InfoTabsView } from "@/components/info/info-tabs";
import { SeatLegend } from "@/components/seats/seat-map";
import { ButtonLink } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";
import { faq, guideSteps, STATUS_HELP } from "@/lib/content/guide";
import { whatsappUrl } from "@/lib/domain/identity";
import { getPublicSettings } from "@/lib/server/data/public";

export const metadata: Metadata = { title: "Comment ça marche ?" };

export default async function GuidePage() {
  const s = await getPublicSettings();
  return (
    <div className="space-y-5">
      <Suspense fallback={<InfoTabsView path={null} />}>
        <InfoTabs />
      </Suspense>
      <Card className="space-y-5">
        <div>
          <Eyebrow>Guide de réservation</Eyebrow>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Comment ça marche ?</h1>
          <p className="mt-2 text-muted-foreground">
            Du choix du bus au billet, suivez les cinq étapes, ou entraînez-vous avec des voyageurs
            fictifs.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <ButtonLink href="/entrainement">Apprendre à réserver</ButtonLink>
            <ButtonLink href="/mes-billets" variant="outline">
              Vérifier ma réservation
            </ButtonLink>
          </div>
        </div>

        <ol className="space-y-2">
          {guideSteps(s).map((etape, i) => (
            <li key={etape.title}>
              <details open={i === 0} className="rounded-xl border border-[#d6e4ef]">
                <summary className="flex min-h-12 cursor-pointer items-center gap-3 px-3 font-semibold">
                  <span className="flex size-8 items-center justify-center rounded-full bg-orange-450 font-extrabold text-navy-900">
                    {i + 1}
                  </span>
                  {etape.title}
                </summary>
                <div className="space-y-2 px-4 pb-4 leading-relaxed">
                  {etape.paragraphs.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                  {i === 2 && <SeatLegend />}
                </div>
              </details>
            </li>
          ))}
        </ol>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-xl font-bold">Les statuts dans « Mes billets »</h2>
        <ul className="space-y-3">
          {STATUS_HELP.map((st) => (
            <li key={st.code} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
              <StatusPill status={st.code} className="self-start" />
              <span>{st.text}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-xl font-bold">Questions fréquentes</h2>
        <div className="space-y-2">
          {faq(s).map(({ q, a }) => (
            <details key={q} className="rounded-xl border border-[#d6e4ef]">
              <summary className="min-h-12 cursor-pointer px-3 py-3 font-semibold">{q}</summary>
              <p className="px-4 pb-4 leading-relaxed">{a}</p>
            </details>
          ))}
        </div>
        {s.contact_phone && (
          <a
            href={whatsappUrl(s.contact_phone)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#1f8f4e] px-5 font-bold text-white"
          >
            <MessageCircle aria-hidden className="size-5" /> Contacter le responsable sur WhatsApp
          </a>
        )}
      </Card>
    </div>
  );
}
