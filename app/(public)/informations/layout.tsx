import type { ReactNode } from "react";
import { Suspense } from "react";

import { InfoTabs, InfoTabsView } from "@/components/info/info-tabs";

export default function InformationsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-5">
      <Suspense fallback={<InfoTabsView path={null} />}>
        <InfoTabs />
      </Suspense>
      {children}
    </div>
  );
}
