import { LogOut, Phone } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { AutoRefresh } from "@/components/tickets/auto-refresh";
import { BookingCard } from "@/components/tickets/booking-card";
import { ForgotCode, LoginForm } from "@/components/tickets/login-form";
import { Button } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { formatPhone, telUrl } from "@/lib/domain/identity";
import { logoutAction } from "@/lib/server/actions/public/tickets";
import { serverNow } from "@/lib/server/clock";
import { getSessionBookings } from "@/lib/server/data/passenger";
import { getPublicSettings } from "@/lib/server/data/public";
import { serverEnv } from "@/lib/server/env";

export const metadata: Metadata = { title: "Mes billets" };

export default function MesBilletsPage() {
  return (
    <div className="space-y-5">
      <header>
        <Eyebrow>Mes billets</Eyebrow>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Mes réservations</h1>
      </header>
      <Suspense fallback={<div className="h-80 animate-pulse rounded-[18px] bg-white/70" />}>
        <Contenu />
      </Suspense>
    </div>
  );
}

async function Contenu() {
  const [bookings, settings] = await Promise.all([getSessionBookings(), getPublicSettings()]);
  const contact = settings.contact_phone ? (
    <a
      href={telUrl(settings.contact_phone)}
      className="inline-flex items-center gap-2 font-semibold text-sky-700"
    >
      <Phone aria-hidden className="size-4" /> Appeler le responsable ·{" "}
      {formatPhone(settings.contact_phone)}
    </a>
  ) : null;

  if (!bookings || bookings.length === 0) {
    return (
      <div className="grid gap-5 md:grid-cols-[1fr_1fr]">
        <Card className="space-y-4">
          <p>
            Saisissez le <strong>téléphone du réservataire</strong> (premier passager) et le{" "}
            <strong>code confidentiel</strong> reçu à la fin de la réservation.
          </p>
          <LoginForm />
        </Card>
        <div className="space-y-4">
          <ForgotCode contact={contact} />
          <Notice tone="info" title="Sur un téléphone partagé">
            Fermez la session après consultation : le bouton « Fermer la session » apparaît en haut
            de vos billets.
          </Notice>
        </div>
      </div>
    );
  }

  const env = serverEnv();
  const channels = {
    waveUrl: env.WAVE_PAYMENT_URL ?? null,
    orangeMoneyNumber: settings.orange_money_number,
    mixxNumber: settings.mixx_number,
    contactPhone: settings.contact_phone,
  };
  const now = await serverNow();

  return (
    <div className="space-y-5">
      <AutoRefresh intervalMs={30_000} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Mise à jour automatique toutes les 30 secondes.
        </p>
        <form action={logoutAction}>
          <Button type="submit" variant="outline" size="sm">
            <LogOut aria-hidden /> Fermer la session
          </Button>
        </form>
      </div>
      {bookings.map((b) => (
        <BookingCard key={b.booking_id} booking={b} now={now} channels={channels} />
      ))}
      <details className="rounded-xl border border-[#d6e4ef] bg-white p-4">
        <summary className="min-h-9 cursor-pointer font-semibold">
          Ajouter une autre réservation (autre code)
        </summary>
        <div className="mt-3 max-w-md">
          <LoginForm submitLabel="Ajouter" />
        </div>
      </details>
      {contact}
    </div>
  );
}
