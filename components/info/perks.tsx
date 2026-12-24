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
import Link from "next/link";
import type { ReactNode } from "react";

/** Grille de cartes numérotées + bannière marine (Engagements, Avantages : DESIGN §3.7). */
export const PERK_ICONS: Record<string, LucideIcon> = {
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
}: {
  items: { icon: string; title: ReactNode; body: ReactNode }[];
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <h3 className="text-lg font-bold">{it.title}</h3>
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
      <Link
        href="/#voyages"
        className="inline-flex min-h-12 items-center gap-2 rounded-full bg-orange-450 px-6 font-extrabold text-navy-900"
      >
        <Ticket aria-hidden className="size-5" /> RÉSERVER MA PLACE{" "}
        <ArrowRight aria-hidden className="size-5" />
      </Link>
    </div>
  );
}
