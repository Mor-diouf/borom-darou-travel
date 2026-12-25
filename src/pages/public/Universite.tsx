import { BusFront } from "lucide-react";
import { useParams, useSearchParams } from "react-router";

import { ContactBox } from "@/components/info/contact-box";
import { TripCard } from "@/components/trips/trip-card";
import { Card, SectionTitle } from "@/components/ui/card";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { Tabs } from "@/components/ui/tabs";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { useTrips, useUniversities } from "@/hooks/useTrips";
import {
  routeLabel,
  travelCities,
  type PublicTrip,
  type PublicUniversity,
} from "@/lib/domain/public-types";
import type { Direction } from "@/lib/domain/types";

import { NotFound } from "../NotFound";

/** Les trajets d'une université : on choisit le sens, puis un départ. */
export function Universite() {
  const { id = "" } = useParams();
  const universites = useUniversities();
  const departs = useTrips();
  const settings = useSettings();
  usePageTitle(universites.data?.find((u) => u.id === id)?.name);
  return (
    <div className="space-y-5 md:space-y-6">
      <Loaded query={universites}>
        {(liste) => {
          const u = liste.find((x) => x.id === id);
          if (!u) {
            return (
              <NotFound
                title="Université introuvable"
                text="Choisissez votre université sur l'accueil."
              />
            );
          }
          return (
            <>
              <div>
                <h1 className="text-2xl leading-tight font-extrabold tracking-tight md:text-4xl">
                  {u.name}
                </h1>
                <p className="mt-1 text-muted-foreground">{u.short_name}</p>
              </div>
              {u.is_open ? (
                <Loaded query={departs}>
                  {(trips) => (
                    <Trajets universite={u} trips={trips.filter((t) => t.university.id === u.id)} />
                  )}
                </Loaded>
              ) : (
                <Notice tone="info" title="Indisponible pour l'instant">
                  Les réservations ouvriront bientôt pour cette université.
                </Notice>
              )}
              <ContactBox settings={settings} />
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

function Trajets({ universite: u, trips }: { universite: PublicUniversity; trips: PublicTrip[] }) {
  // Le sens est dans l'adresse : le bouton « retour » du téléphone le retrouve.
  const [params, setParams] = useSearchParams();
  const choisi = params.get("sens");
  const sens: Direction =
    choisi === "aller"
      ? "to_campus"
      : choisi === "retour"
        ? "from_campus"
        : (trips[0]?.direction ?? "to_campus"); // au départ : le sens du prochain bus

  const lignes = u.routes.map((r) => ({
    id: r.id,
    nom: routeLabel(travelCities(r.cities, u.city, sens)),
    trips: trips.filter((t) => t.route_id === r.id && t.direction === sens),
  }));
  const sansDepart = lignes.filter((l) => l.trips.length === 0);
  return (
    <div className="space-y-6">
      <Tabs
        label="Sens du voyage"
        value={sens}
        onChange={(s) =>
          setParams({ sens: s === "to_campus" ? "aller" : "retour" }, { replace: true })
        }
        options={[
          { value: "to_campus", label: `Vers ${u.city}` },
          { value: "from_campus", label: `Depuis ${u.city}` },
        ]}
      />
      {lignes
        .filter((l) => l.trips.length > 0)
        .map((l) => (
          <section key={l.id} aria-label={l.nom} className="space-y-3">
            <SectionTitle>{l.nom}</SectionTitle>
            <div className="grid gap-4 md:grid-cols-2 md:gap-5">
              {l.trips.map((t) => (
                <TripCard key={t.id} trip={t} />
              ))}
            </div>
          </section>
        ))}
      {sansDepart.length > 0 && (
        <Card className="space-y-3">
          <h2 className="font-bold">
            {sansDepart.length < lignes.length
              ? "Autres trajets, sans départ pour l'instant"
              : "Aucun départ ouvert pour l'instant"}
          </h2>
          <ul className="space-y-2.5">
            {sansDepart.map((l) => (
              <li key={l.id} className="flex items-center gap-2.5 text-muted-foreground">
                <BusFront aria-hidden className="size-5 shrink-0 text-sky-700" /> {l.nom}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
