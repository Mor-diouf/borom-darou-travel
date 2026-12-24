import type { Metadata } from "next";

import { Conditions } from "@/components/info/conditions";
import { ReserveBanner } from "@/components/info/perks";
import { Card } from "@/components/ui/card";
import { getPublicSettings } from "@/lib/server/data/public";

export const metadata: Metadata = { title: "Conditions de voyage" };

export default async function ConditionsPage() {
  const settings = await getPublicSettings();
  return (
    <div className="space-y-5">
      <Card>
        <Conditions settings={settings} />
      </Card>
      <ReserveBanner />
    </div>
  );
}
