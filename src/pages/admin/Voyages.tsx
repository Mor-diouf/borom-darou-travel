import { BusFront, ChevronDown, MapPin, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

import { Empty, PageHead, SeatsMeter, TripStatePill } from "@/components/admin/parts";
import { TripBand, TripRoute } from "@/components/trips/trip-parts";
import { ButtonLink } from "@/components/ui/button";
import { Loaded } from "@/components/ui/loaded";
import { Tabs } from "@/components/ui/tabs";
import { useAdmin, useAdminLines, useAdminTrips } from "@/hooks/useAdmin";
import { useNow } from "@/hooks/useNow";
import type { AdminTrip, University } from "@/lib/domain/admin-types";
import { isUpcoming } from "@/lib/domain/admin-view";
import { formatMoneyShort } from "@/lib/domain/money";
import { formatTime } from "@/lib/domain/time";

type Onglet = "venir" | "passes" | "corbeille";

/** Les bus de chaque université. */
export function Voyages() {
  const now = useNow();
  const { isOwner } = useAdmin();
  const trips = useAdminTrips();
  const lignes = useAdminLines();
  const [onglet, setOnglet] = useState<Onglet>("venir");
  const corbeille = trips.data?.filter((t) => t.deleted_at).length ?? 0;
  return (
    <>
      <PageHead title="Voyages">
        {isOwner && (
          <div className="grid gap-2 min-[400px]:grid-cols-2">
            <ButtonLink to="/admin/voyages/nouveau" className="px-3">
              <Plus aria-hidden /> Nouvelle caravane
            </ButtonLink>
            <ButtonLink to="/admin/lignes" variant="outline" className="px-3">
              <MapPin aria-hidden /> Arrêts et tarifs
            </ButtonLink>
          </div>
        )}
      </PageHead>
      <Tabs
        label="Voyages affichés"
        value={onglet}
        onChange={setOnglet}
        options={[
          { value: "venir", label: "À venir" },
          { value: "passes", label: "Passés" },
          { value: "corbeille", label: `Corbeille (${corbeille})` },
        ]}
      />
      <Loaded query={trips}>
        {(tous) => (
          <Loaded query={lignes}>
            {({ universities }) => {
              const visibles =
                onglet === "corbeille"
                  ? tous.filter((t) => t.deleted_at)
                  : onglet === "venir"
                    ? tous.filter((t) => isUpcoming(t, now))
                    : tous.filter((t) => !t.deleted_at && !isUpcoming(t, now)).reverse();
              const groupes = universities
                .map((u) => ({ u, bus: visibles.filter((t) => t.university_id === u.id) }))
                // « À venir » montre toutes les universités, même sans bus.
                .filter(({ bus }) => onglet === "venir" || bus.length > 0);
              return groupes.length === 0 ? (
                <Empty icon={<BusFront aria-hidden />}>
                  <p className="font-semibold">Rien à afficher ici.</p>
                </Empty>
              ) : (
                <div className="space-y-4">
                  {groupes.map(({ u, bus }) => (
                    <Groupe key={`${onglet}-${u.id}`} universite={u} bus={bus} now={now} />
                  ))}
                </div>
              );
            }}
          </Loaded>
        )}
      </Loaded>
    </>
  );
}

/** « UASZ · Université de Ziguinchor – 3 bus », à déplier. */
function Groupe({
  universite: u,
  bus,
  now,
}: {
  universite: University;
  bus: AdminTrip[];
  now: Date;
}) {
  const { isOwner } = useAdmin();
  return (
    <details open={bus.length > 0} className="group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl bg-white px-4 py-2.5 leading-snug shadow-card [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <strong className="font-extrabold">{u.short_name}</strong> · {u.name}
          {!u.is_open && <span className="text-sm text-muted-foreground"> (fermée)</span>}
        </span>
        <span className="font-bold whitespace-nowrap">{bus.length} bus</span>
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 text-orange-700 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="grid gap-4 pt-3 lg:grid-cols-2">
        {bus.map((t) => (
          <TripItem key={t.id} trip={t} now={now} />
        ))}
        {bus.length === 0 && (
          <p className="px-4 text-muted-foreground">
            Aucune caravane programmée.{" "}
            {isOwner && (
              <Link
                to={`/admin/voyages/nouveau?universite=${u.id}`}
                className="font-bold text-sky-700 underline underline-offset-4"
              >
                En créer une
              </Link>
            )}
          </p>
        )}
      </div>
    </details>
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
          Reçu :{" "}
          <strong className="whitespace-nowrap text-navy-900">
            {formatMoneyShort(trip.received)}
          </strong>
          {trip.to_collect > 0 && (
            <>
              {" "}
              · Reste à encaisser :{" "}
              <strong className="whitespace-nowrap text-navy-900">
                {formatMoneyShort(trip.to_collect)}
              </strong>
            </>
          )}
        </p>
      </div>
    </Link>
  );
}
