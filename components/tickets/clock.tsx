"use client";

import { useEffect, useState } from "react";

import { COUNTDOWN_COLORS, countdown } from "@/lib/domain/deadlines";
import { cn } from "@/lib/utils";

/**
 * Heure actuelle recalée sur celle du serveur : une horloge de téléphone en
 * avance ou en retard ne fausse pas le compte à rebours.
 * `serverNow` = Date.now() côté serveur au moment du rendu (0 : horloge de l'appareil).
 */
export function useServerNow(serverNow: number, intervalMs = 500): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const decalage = serverNow ? serverNow - Date.now() : 0;
    const tic = () => setNow(new Date(Date.now() + decalage));
    const premier = setTimeout(tic, 0);
    const id = setInterval(tic, intervalMs);
    return () => {
      clearTimeout(premier);
      clearInterval(id);
    };
  }, [serverNow, intervalMs]);
  return now;
}

/** Compte à rebours des minutes de paiement (DESIGN §3.6). */
export function PayCountdown({
  until,
  serverNow,
  windowMinutes,
  onExpire,
}: {
  until: string;
  serverNow: number;
  windowMinutes: number;
  onExpire?: () => void;
}) {
  const now = useServerNow(serverNow);
  const c = now ? countdown(new Date(until), now, windowMinutes) : null;
  const fini = c?.seconds === 0;
  useEffect(() => {
    if (fini) onExpire?.();
  }, [fini, onExpire]);
  return (
    <div className="rounded-xl bg-[#eef4f9] p-4 text-center" aria-live="polite">
      <p className="text-sm font-semibold">Temps restant pour payer</p>
      <p
        className="text-4xl font-extrabold tabular-nums"
        style={{ color: c ? COUNTDOWN_COLORS[c.tone] : undefined }}
        aria-label={
          c ? `${Math.floor(c.seconds / 60)} minutes ${c.seconds % 60} secondes` : undefined
        }
      >
        {c ? c.time : "--:--"}
      </p>
      {fini && <p className="mt-1 font-bold text-[#b6232c]">Délai de paiement expiré</p>}
    </div>
  );
}

/** Temps restant avant l'échéance du solde (heures, minutes, secondes). */
export function BalanceCountdown({ until, serverNow }: { until: string; serverNow: number }) {
  const now = useServerNow(serverNow, 1000);
  if (!now) return <span className="tabular-nums">--</span>;
  const s = Math.max(0, Math.ceil((new Date(until).getTime() - now.getTime()) / 1000));
  const j = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (
    <span className={cn("font-bold tabular-nums", s < 3600 && "text-[#b6232c]")}>
      {j > 0 && `${j} j `}
      {h} h {String(m).padStart(2, "0")} min {String(s % 60).padStart(2, "0")} s
    </span>
  );
}
