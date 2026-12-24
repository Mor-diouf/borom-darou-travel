import { Outlet } from "react-router";

import { InfoTabs } from "@/components/info/info-tabs";

/** Onglets communs aux pages d'information, puis la page choisie. */
export function InformationLayout() {
  return (
    <div className="space-y-5">
      <InfoTabs />
      <Outlet />
    </div>
  );
}
