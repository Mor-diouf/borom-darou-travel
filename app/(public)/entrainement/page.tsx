import type { Metadata } from "next";

import { Wizard } from "@/components/booking/wizard";
import { Conditions } from "@/components/info/conditions";
import { DEMO_TRIP } from "@/lib/content/demo-trip";
import { getPublicSettings } from "@/lib/server/data/public";

export const metadata: Metadata = { title: "Apprendre à réserver" };

/** Simulation complète du parcours de réservation, sans enregistrement ni paiement. */
export default async function EntrainementPage() {
  const settings = await getPublicSettings();
  return (
    <Wizard
      practice
      trip={{
        ...DEMO_TRIP,
        deposit_amount: settings.deposit_amount,
        payment_window_minutes: settings.payment_window_minutes,
      }}
      settings={{ ...settings, code_delivery_enabled: false }}
      serverNow={0}
      channels={{ waveUrl: null, orangeMoneyNumber: null, mixxNumber: null, contactPhone: null }}
      conditions={<Conditions settings={settings} />}
    />
  );
}
