import {
  Armchair,
  ArrowRight,
  BusFront,
  ClipboardCheck,
  Handshake,
  Luggage,
  MapPin,
  MessagesSquare,
  Ticket,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Grille de cartes numérotées + bannière marine (Engagements, Avantages : DESIGN §3.7). */
const PERK_ICONS: Record<string, LucideIcon> = {
  "clipboard-check": ClipboardCheck,
  armchair: Armchair,
  "messages-square": MessagesSquare,
  handshake: Handshake,
  "map-pin": MapPin,
  luggage: Luggage,
  "bus-front": BusFront,
};

export function PerkGrid({
  items,
  className,
}: {
  items: { icon: string; title: ReactNode; body: ReactNode }[];
  className?: string;
}) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2", className)}>
      {items.map((it, i) => {
        const Icon = PERK_ICONS[it.icon] ?? ClipboardCheck;
        return (
          <article
            key={i}
            className="animate-rise space-y-3 rounded-[18px] border border-[#d6e4ef] bg-white p-5 shadow-sm"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="flex items-center justify-between">
              <span className="flex size-11 items-center justify-center rounded-full bg-[#fff0df]">
                <Icon aria-hidden className="size-6 text-orange-700" />
              </span>
              <b className="text-lg text-orange-700 tabular-nums">
                {String(i + 1).padStart(2, "0")}
              </b>
            </div>
            <h2 className="text-lg font-bold">{it.title}</h2>
            <p className="leading-relaxed">{it.body}</p>
          </article>
        );
      })}
    </div>
  );
}

export function ReserveBanner({ text }: { text?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[18px] bg-navy-900 p-6 text-center text-white md:flex-row md:justify-between md:text-left">
      {text && <p className="text-lg font-bold">{text}</p>}
      <ButtonLink to="/#voyages" size="lg" className="shrink-0">
        <Ticket aria-hidden /> Réserver ma place <ArrowRight aria-hidden />
      </ButtonLink>
    </div>
  );
}
