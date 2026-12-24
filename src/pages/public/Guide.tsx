import { ChevronDown } from "lucide-react";

import { ReserveBanner } from "@/components/info/perks";
import { Card, SectionTitle } from "@/components/ui/card";
import { RichText } from "@/components/ui/rich-text";
import { guideQuestions, guideSteps } from "@/content/guide";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";

/** « Comment ça marche ? » : le parcours pas à pas, puis les questions fréquentes. */
export function Guide() {
  usePageTitle("Comment ça marche ?");
  const settings = useSettings();
  const etapes = guideSteps(settings);
  return (
    <div className="space-y-5 md:space-y-6">
      <Card>
        <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">Comment ça marche ?</h1>
        <ol className="mt-5">
          {etapes.map((e, i) => (
            <li key={e.title} className="relative flex gap-4 pb-6 last:pb-0">
              {i < etapes.length - 1 && (
                <span
                  aria-hidden
                  className="absolute top-11 bottom-1 left-[19px] w-0.5 bg-orange-450/35"
                />
              )}
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-orange-450 text-lg font-extrabold">
                {i + 1}
              </span>
              <div className="min-w-0 pt-1">
                <h2 className="text-lg leading-snug font-bold">{e.title}</h2>
                <p className="mt-1 max-w-prose text-muted-foreground">
                  <RichText text={e.text} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <section className="space-y-3">
        <SectionTitle>Questions fréquentes</SectionTitle>
        {guideQuestions(settings).map((q) => (
          <details key={q.question} className="group rounded-2xl bg-white shadow-card">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl px-5 py-3 leading-snug font-semibold [&::-webkit-details-marker]:hidden">
              <span className="flex-1">{q.question}</span>
              <ChevronDown
                aria-hidden
                className="size-5 shrink-0 text-orange-700 transition-transform group-open:rotate-180"
              />
            </summary>
            <p className="max-w-prose px-5 pb-5 text-muted-foreground">
              <RichText text={q.answer} />
            </p>
          </details>
        ))}
      </section>

      <ReserveBanner text="Prêt à partir ?" />
    </div>
  );
}
