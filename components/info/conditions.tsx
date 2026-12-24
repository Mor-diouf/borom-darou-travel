import {
  Ban,
  Calendar,
  Clock,
  Coins,
  FileText,
  Handshake,
  Hourglass,
  Luggage,
  MapPin,
  Megaphone,
  Phone,
  Timer,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { RichText } from "@/components/ui/rich-text";
import { SIGNATURE } from "@/lib/content/guide";
import { conditionGroups, essentials, type ConditionIcon } from "@/lib/content/conditions";
import { fullBrand, type PublicSettings } from "@/lib/domain/public-types";

const ICONES: Record<ConditionIcon, LucideIcon> = {
  clock: Clock,
  luggage: Luggage,
  megaphone: Megaphone,
  timer: Timer,
  wallet: Wallet,
  hourglass: Hourglass,
  calendar: Calendar,
  coins: Coins,
  "map-pin": MapPin,
  phone: Phone,
  handshake: Handshake,
  ban: Ban,
  "file-text": FileText,
};

const nombre = new Intl.NumberFormat("fr-FR");

/** Les 13 conditions de voyage (DESIGN §3.7) : dépliants numérotés, sans JavaScript. */
export function Conditions({ settings }: { settings: PublicSettings }) {
  const groupes = conditionGroups(settings);
  const debuts = groupes.map((_, i) =>
    groupes.slice(0, i).reduce((total, g) => total + g.items.length, 0),
  );
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold tracking-[.15em] text-sky-700 uppercase">
          {fullBrand(settings)}
        </p>
        <h2 className="mt-1 text-2xl font-extrabold tracking-tight">Nos conditions de voyage</h2>
        <p className="mt-2 text-muted-foreground">
          Pour faciliter l&apos;organisation des caravanes et respecter les horaires, nous invitons
          chaque passager à suivre ces 13 conditions.
        </p>
      </div>

      <section className="rounded-xl bg-sky-50 p-4">
        <h3 className="font-bold">L&apos;essentiel à retenir</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {essentials(settings).map((e) => (
            <div
              key={e.label}
              className="rounded-lg border-l-4 border-orange-450 bg-white px-3 py-2"
            >
              <p className="text-sm text-muted-foreground">{e.label}</p>
              <p className="font-bold">{e.value}</p>
            </div>
          ))}
        </div>
      </section>

      {groupes.map((g, gi) => (
        <section key={g.title} className="space-y-2">
          <h3 className="text-lg font-bold">{g.title}</h3>
          {g.items.map((c, ci) => {
            const Icon = ICONES[c.icon];
            const n = (debuts[gi] ?? 0) + ci + 1;
            return (
              <details key={c.title} className="group rounded-xl border border-[#d6e4ef] bg-white">
                <summary className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 font-semibold">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#fff0df]">
                    <Icon aria-hidden className="size-5 text-orange-700" />
                  </span>
                  <span className="text-orange-700 tabular-nums">{String(n).padStart(2, "0")}</span>
                  <span>{c.title}</span>
                </summary>
                <div className="space-y-3 px-4 pb-4 leading-relaxed">
                  <p>
                    <RichText text={c.body} />
                  </p>
                  {c.example && (
                    <table className="w-full max-w-sm text-sm">
                      <caption className="pb-1 text-left text-muted-foreground">
                        {c.example.caption}
                      </caption>
                      <thead>
                        <tr className="border-b">
                          {c.example.head.map((h) => (
                            <th key={h} className="py-1 text-left font-semibold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {c.example.rows.map((r, i) => (
                          <tr key={i} className="border-b border-dashed">
                            {r.map((v, j) => (
                              <td key={j} className="py-1 tabular-nums">
                                {nombre.format(v)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </details>
            );
          })}
        </section>
      ))}

      <p className="text-sm text-muted-foreground">
        Le premier paiement doit être effectué dans les {settings.payment_window_minutes} minutes
        qui suivent la réservation. Seul un versement vérifié confirme une place disponible. En
        liste d&apos;attente, attendez les instructions du responsable. Conservez votre code pour «
        Mes billets ».
      </p>

      <div className="rounded-xl bg-navy-900 p-5 text-center text-white">
        <p>Votre ponctualité facilite notre organisation.</p>
        <p>Votre collaboration garantit la réussite de nos caravanes.</p>
        <p className="mt-3 font-bold text-orange-400">{fullBrand(settings)}</p>
        <p className="text-sm">{SIGNATURE}</p>
      </div>
    </div>
  );
}
