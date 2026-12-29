import { CalendarPlus, Copy, Download, Pencil, ScanQrCode, Search } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";

import { ActionError, PageHead, SeatsMeter, TripStatePill } from "@/components/admin/parts";
import { PassengerList } from "@/components/admin/passenger-list";
import { ShareTrip } from "@/components/trips/share-trip";
import { TripBand, TripRoute } from "@/components/trips/trip-parts";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { Tabs } from "@/components/ui/tabs";
import {
  useAdmin,
  useAdminAction,
  useAdminSettings,
  useAdminTrips,
  useTripPassengers,
} from "@/hooks/useAdmin";
import { useNow } from "@/hooks/useNow";
import type { AdminPassenger, AdminTrip } from "@/lib/domain/admin-types";
import { sansAccents, tripState } from "@/lib/domain/admin-view";
import { formatMoneyShort } from "@/lib/domain/money";
import { routeLabel } from "@/lib/domain/public-types";
import { formatLongDateTime, formatTime } from "@/lib/domain/time";
import { env } from "@/lib/env";
import { adminRpc } from "@/lib/rpc";

type Filtre = "actifs" | "valides" | "attente" | "autres";
const FILTRES: Record<Filtre, (p: AdminPassenger) => boolean> = {
  actifs: (p) => ["pending", "confirmed", "boarded"].includes(p.status),
  valides: (p) => p.status === "confirmed" || p.status === "boarded",
  attente: (p) => p.status === "pending",
  autres: (p) => ["expired", "refused", "cancelled"].includes(p.status),
};

export function Voyage() {
  const { id = "" } = useParams();
  return (
    <>
      <PageHead title="Caravane" />
      <Loaded query={useAdminTrips()}>
        {(trips) => {
          const trip = trips.find((t) => t.id === id);
          return trip ? (
            <Details trip={trip} />
          ) : (
            <Notice tone="warning">Ce voyage est introuvable.</Notice>
          );
        }}
      </Loaded>
    </>
  );
}

function Details({ trip }: { trip: AdminTrip }) {
  const now = useNow();
  const { isOwner } = useAdmin();
  const etat = tripState(trip, now);
  // Sans lien Wave, une caravane ne se publie pas (sauf si Wave confirme tout seul).
  const reglages = useAdminSettings().data;
  const payable = !reglages || reglages.wave_auto || Boolean(reglages.wave_link);
  const chiffres = [
    { nom: "Reçu", montant: trip.received },
    // Si un tarif a changé depuis le paiement, ou pour un ancien acompte
    ...(trip.to_collect > 0 ? [{ nom: "Reste à encaisser", montant: trip.to_collect }] : []),
  ];
  return (
    <>
      <section className="overflow-hidden rounded-[20px] bg-white shadow-card">
        <TripBand trip={trip}>
          <span className="shrink-0 font-bold">{formatTime(trip.departure_at)}</span>
        </TripBand>
        <div className="space-y-4 p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold wrap-anywhere">{trip.bus_label}</h2>
            <TripStatePill trip={trip} now={now} />
          </div>
          <TripRoute trip={trip} className="text-lg" />
          <SeatsMeter trip={trip} />
          <dl className="grid grid-cols-2 gap-3">
            {chiffres.map(({ nom, montant }) => (
              <div key={nom} className="rounded-xl bg-sky-50 p-3.5">
                <dt className="text-sm text-muted-foreground">{nom}</dt>
                <dd className="text-lg font-extrabold whitespace-nowrap">
                  {formatMoneyShort(montant)}
                </dd>
              </div>
            ))}
          </dl>
          {isOwner && etat === "draft" && (
            <Notice tone="warning" title="Brouillon">
              {payable
                ? "Les étudiants ne voient pas encore cette caravane."
                : "Ajoutez votre lien Wave dans les réglages pour pouvoir la publier."}
            </Notice>
          )}
          <Actions trip={trip} etat={etat} isOwner={isOwner} payable={payable} />
        </div>
      </section>
      <Passagers trip={trip} />
    </>
  );
}

function Actions({
  trip,
  etat,
  isOwner,
  payable,
}: {
  trip: AdminTrip;
  etat: ReturnType<typeof tripState>;
  isOwner: boolean;
  payable: boolean;
}) {
  const navigate = useNavigate();
  const [corbeille, setCorbeille] = useState(false);
  const version = { p_trip_id: trip.id, p_version: trip.version };
  const publier = useAdminAction(
    (p_published: boolean) => adminRpc("admin_set_trip_published", { ...version, p_published }),
    { message: "C'est enregistré" },
  );
  const jeter = useAdminAction(() => adminRpc("admin_delete_trip", version), {
    message: "Caravane mise à la corbeille",
    onDone: () => void navigate("/admin/voyages", { replace: true }),
  });
  const restaurer = useAdminAction(() => adminRpc("admin_restore_trip", { p_trip_id: trip.id }), {
    message: "Caravane restaurée en brouillon",
  });

  return (
    <div className="space-y-3">
      <ActionError error={publier.error ?? restaurer.error} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {isOwner && etat === "deleted" && (
          <Button disabled={restaurer.isPending} onClick={() => restaurer.mutate()}>
            Restaurer
          </Button>
        )}
        {isOwner && etat === "draft" && payable && (
          <Button disabled={publier.isPending} onClick={() => publier.mutate(true)}>
            Publier
          </Button>
        )}
        {isOwner && etat !== "deleted" && (
          <>
            <ButtonLink variant="outline" to={`/admin/voyages/${trip.id}/modifier`}>
              <Pencil aria-hidden /> Modifier
            </ButtonLink>
            <ButtonLink variant="outline" to={`/admin/voyages/nouveau?copie=${trip.id}`}>
              <Copy aria-hidden /> Ajouter un bus
            </ButtonLink>
            <ButtonLink variant="outline" to={`/admin/voyages/nouveau?modele=${trip.id}`}>
              <CalendarPlus aria-hidden /> Réutiliser
            </ButtonLink>
          </>
        )}
        <ButtonLink variant="outline" to={`/admin/voyages/${trip.id}/liste`}>
          <Download aria-hidden /> Liste des passagers
        </ButtonLink>
        {etat !== "deleted" && trip.is_published && (
          <ButtonLink variant="outline" to={`/admin/scanner?voyage=${trip.id}`}>
            <ScanQrCode aria-hidden /> Scanner les billets
          </ButtonLink>
        )}
        {isOwner && etat !== "deleted" && trip.is_published && (
          <Button
            variant="ghost"
            disabled={publier.isPending}
            onClick={() => publier.mutate(false)}
          >
            Retirer du site
          </Button>
        )}
        {isOwner && etat !== "deleted" && (
          <Button variant="ghost" className="text-destructive" onClick={() => setCorbeille(true)}>
            Mettre à la corbeille
          </Button>
        )}
      </div>
      {["open", "full"].includes(etat) && (
        <ShareTrip
          url={`${env.siteUrl}/voyages/${trip.id}`}
          text={`${routeLabel(trip.cities)}, ${formatLongDateTime(trip.departure_at)} (${trip.bus_label}). Réservez votre place :`}
        />
      )}
      <Sheet
        open={corbeille}
        onClose={() => setCorbeille(false)}
        title="Mettre à la corbeille ?"
        footer={
          <Button variant="danger" block disabled={jeter.isPending} onClick={() => jeter.mutate()}>
            Oui, mettre à la corbeille
          </Button>
        }
      >
        <div className="space-y-4">
          <p>
            La caravane disparaît du site. Ses réservations sont conservées et vous pourrez la
            restaurer.
          </p>
          {trip.confirmed + trip.pending > 0 && (
            <Notice tone="warning">
              Passagers inscrits : {trip.confirmed + trip.pending}. Prévenez-les.
            </Notice>
          )}
          <ActionError error={jeter.error} />
        </div>
      </Sheet>
    </div>
  );
}

function Passagers({ trip }: { trip: AdminTrip }) {
  const query = useTripPassengers(trip.id);
  const [filtre, setFiltre] = useState<Filtre>("actifs");
  const [texte, setTexte] = useState("");
  return (
    <Loaded query={query}>
      {(tous) => {
        const compte = (f: Filtre) => tous.filter(FILTRES[f]).length;
        const mots = sansAccents(texte).split(/\s+/);
        const visibles = tous
          .filter(FILTRES[filtre])
          .filter((p) => mots.every((m) => p.search.includes(m)));
        return (
          <div className="space-y-4">
            <Tabs
              label="Passagers affichés"
              value={filtre}
              onChange={setFiltre}
              options={[
                { value: "actifs", label: `Tous (${compte("actifs")})` },
                { value: "valides", label: `Validés (${compte("valides")})` },
                { value: "attente", label: `En attente (${compte("attente")})` },
                { value: "autres", label: `Sans suite (${compte("autres")})` },
              ]}
            />
            <SearchInput value={texte} onChange={setTexte} />
            <PassengerList passengers={visibles} />
          </div>
        );
      }}
    </Loaded>
  );
}

export function SearchInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (texte: string) => void;
}) {
  return (
    <Card className="relative p-0 md:p-0">
      <Search
        aria-hidden
        className="absolute top-1/2 left-4 size-5 -translate-y-1/2 text-orange-700"
      />
      <Input
        type="search"
        aria-label="Rechercher un passager"
        placeholder="Nom ou téléphone"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-13 rounded-[20px] border-0 pl-12"
      />
    </Card>
  );
}
