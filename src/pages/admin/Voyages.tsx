import { BusFront, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import { Empty, Loaded, PageHead, SeatsMeter, TripStatePill } from "@/components/admin/parts";
import { TripBand, TripRoute } from "@/components/trips/trip-parts";
import { ButtonLink } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { useAdmin, useAdminTrips } from "@/hooks/useAdmin";
import { useNow } from "@/hooks/useNow";
import type { AdminTrip } from "@/lib/domain/admin-types";
import { isUpcoming } from "@/lib/domain/admin-view";
import { formatMoneyShort } from "@/lib/domain/money";
import { formatTime } from "@/lib/domain/time";

type Onglet = "venir" | "passes" | "corbeille";

export function Voyages() {
  const now = useNow();
  const { isOwner } = useAdmin();
  const query = useAdminTrips();
  const [onglet, setOnglet] = useState<Onglet>("venir");
  return (
    <>
      <PageHead title="Voyages">
        {isOwner && (
          <ButtonLink to="/admin/voyages/nouveau">
            <Plus aria-hidden /> Nouvelle caravane
          </ButtonLink>
        )}
      </PageHead>
      <Tabs
        label="Voyages affichés"
        value={onglet}
        onChange={setOnglet}
        options={[
          { value: "venir", label: "À venir" },
          { value: "passes", label: "Passés" },
          { value: "corbeille", label: "Corbeille" },
        ]}
      />
      <Loaded query={query}>
        {(trips) => {
          const visibles =
            onglet === "corbeille"
              ? trips.filter((t) => t.deleted_at)
              : onglet === "venir"
                ? trips.filter((t) => isUpcoming(t, now))
                : trips.filter((t) => !t.deleted_at && !isUpcoming(t, now)).reverse();
          return visibles.length === 0 ? (
            <Empty icon={<BusFront aria-hidden />}>
              <p className="font-semibold">
                {onglet === "venir" ? "Aucune caravane programmée." : "Rien à afficher ici."}
              </p>
            </Empty>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {visibles.map((t) => (
                <TripItem key={t.id} trip={t} now={now} />
              ))}
            </div>
          );
        }}
      </Loaded>
    </>
  );
}

function TripItem({ trip, now }: { trip: AdminTrip; now: Date }) {
  return (
    <Link
      to={`/admin/voyages/${trip.id}`}
      className="block overflow-hidden rounded-[20px] bg-white shadow-card transition-transform hover:-translate-y-0.5"
    >
      <TripBand trip={trip}>
        <span className="shrink-0 font-bold">{formatTime(trip.departure_at)}</span>
      </TripBand>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold wrap-anywhere">{trip.bus_label}</h2>
          <TripStatePill trip={trip} now={now} />
        </div>
        <TripRoute trip={trip} />
        <SeatsMeter trip={trip} />
        <p className="border-t border-[#e6eef6] pt-3 text-sm text-muted-foreground">
          Reste à encaisser au départ :{" "}
          <strong className="whitespace-nowrap text-navy-900">
            {formatMoneyShort(trip.to_collect)}
          </strong>
        </p>
      </div>
    </Link>
  );
}
