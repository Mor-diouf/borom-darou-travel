import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Wizard } from "@/components/booking/wizard";
import { Conditions } from "@/components/info/conditions";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { serverNow } from "@/lib/server/clock";
import { getPublicSettings, getTrip } from "@/lib/server/data/public";
import { serverEnv } from "@/lib/server/env";

export const metadata: Metadata = { title: "Réserver" };

export default function ReserverPage({ params }: PageProps<"/reserver/[tripId]">) {
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-[18px] bg-white/70" />}>
      {params.then(({ tripId }) => (
        <Reservation tripId={tripId} />
      ))}
    </Suspense>
  );
}

async function Reservation({ tripId }: { tripId: string }) {
  const [trip, settings, now] = await Promise.all([
    getTrip(tripId),
    getPublicSettings(),
    serverNow(),
  ]);
  if (!trip) notFound();

  if (!trip.is_open) {
    return (
      <Card className="space-y-4">
        <Notice tone="warning" title="Inscriptions fermées">
          Ce départ ({trip.bus_label}) n&apos;accepte plus de réservation.
        </Notice>
        <ButtonLink href="/#voyages">Voir les autres caravanes</ButtonLink>
      </Card>
    );
  }

  const env = serverEnv();
  return (
    <Wizard
      trip={trip}
      settings={settings}
      serverNow={now}
      channels={{
        waveUrl: env.WAVE_PAYMENT_URL ?? null,
        orangeMoneyNumber: settings.orange_money_number,
        mixxNumber: settings.mixx_number,
        contactPhone: settings.contact_phone,
      }}
      conditions={<Conditions settings={settings} />}
    />
  );
}
