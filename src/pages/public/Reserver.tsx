import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { PassengerFields } from "@/components/booking/passenger-fields";
import { Stepper } from "@/components/booking/stepper";
import { Conditions } from "@/components/info/conditions";
import { TripGate } from "@/components/trips/trip-gate";
import { TripBand, TripRoute } from "@/components/trips/trip-parts";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { StickyBar } from "@/components/ui/sticky-bar";
import { acceptLabel, COLLECTIVE_LABEL, POLICY_VERSION, termsText } from "@/content/conditions";
import { keepNewBooking, openSession } from "@/hooks/useBookings";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { uuid } from "@/lib/browser";
import type { ReserveResult } from "@/lib/domain/booking-types";
import { formatPhone } from "@/lib/domain/identity";
import { holdLabel } from "@/lib/domain/deadlines";
import { formatMoneyShort } from "@/lib/domain/money";
import { fullBrand, type PublicTripDetail } from "@/lib/domain/public-types";
import {
  firstIssue,
  reservationInputSchema,
  toReservePayload,
} from "@/lib/domain/schemas/reservation";
import { formatTime } from "@/lib/domain/time";
import { emptyRow, fareOf, rowErrors, totalOf, type WizardRow } from "@/lib/domain/wizard";
import { isNative } from "@/lib/native";
import { notificationsRpc, passengerRpc, RpcError } from "@/lib/rpc";
import { KEYS, read } from "@/lib/storage";

/** Réservation : les passagers, le résumé, puis la page de paiement. */
export function Reserver() {
  usePageTitle("Réserver");
  return <TripGate>{(trip) => <Assistant key={trip.id} trip={trip} />}</TripGate>;
}

/**
 * Fiches en cours de saisie, par voyage. Gardées en mémoire seulement : un retour
 * en arrière ne perd rien, et aucun nom ne reste sur l'appareil.
 */
const brouillons = new Map<string, WizardRow[]>();

function Assistant({ trip }: { trip: PublicTripDetail }) {
  const settings = useSettings();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // L'étape est dans l'adresse : le bouton « retour » du téléphone revient aux passagers.
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState(() => brouillons.get(trip.id) ?? [emptyRow()]);
  const [verifier, setVerifier] = useState(false);
  const formulaire = useRef<HTMLFormElement>(null);

  const errors = rowErrors(trip, rows);
  const complet = errors.every((e) => Object.keys(e).length === 0);
  const auResume = params.has("etape") && complet;
  const total = totalOf(trip, rows);
  const placesMax = Math.min(settings.max_seats_per_booker, trip.free_seats);

  function modifier(suivantes: WizardRow[]) {
    setRows(suivantes);
    brouillons.set(trip.id, suivantes);
  }

  function ajouter() {
    // Un groupe voyage souvent ensemble : on reprend l'arrêt du premier passager.
    modifier([...rows, { ...rows[0]!, fullName: "", phone: "" }]);
  }

  function continuer() {
    setVerifier(true);
    if (complet) setParams({ etape: "resume" });
    // Amène l'étudiant au premier champ à corriger, une fois les messages affichés.
    else
      setTimeout(() =>
        formulaire.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
  }

  // Même identifiant si la même demande est renvoyée (réseau coupé après l'envoi) :
  // la base ne crée alors qu'une seule réservation.
  const demande = useRef({ contenu: "", id: "" });
  const reserver = useMutation({
    mutationFn: ({ collectif, website }: { collectif: boolean; website: string }) => {
      const contenu = JSON.stringify(rows);
      if (demande.current.contenu !== contenu) demande.current = { contenu, id: uuid() };
      const saisie = reservationInputSchema.safeParse({
        tripId: trip.id,
        bookerName: rows[0]!.fullName,
        bookerPhone: rows[0]!.phone,
        accept: true,
        collectiveConsent: collectif,
        passengers: rows.map((r) => ({
          ...r,
          dropoffPointId: r.dropoffPointId || null,
          fare: fareOf(trip, r),
        })),
        requestId: demande.current.id,
        website,
      });
      if (!saisie.success) throw new RpcError("BDT_INVALID_INPUT", firstIssue(saisie.error));
      return passengerRpc<ReserveResult>("passenger_reserve", {
        p_payload: toReservePayload(saisie.data, {
          policyVersion: POLICY_VERSION,
          termsText: termsText(settings, fullBrand(settings)),
        }),
        p_session: read<string>(KEYS.session),
        p_app: isNative,
      });
    },
    onSuccess: (reponse) => {
      openSession(reponse.session);
      keepNewBooking(reponse);
      if (settings.whatsapp_enabled) {
        // Le code est aussi affiché : si l'envoi échoue, rien n'est perdu.
        const { session, booking_id, code } = reponse;
        void notificationsRpc("code", { session, booking_id, code }).catch(() => undefined);
      }
      brouillons.delete(trip.id);
      void navigate(`/paiement/${reponse.booking_id}`, { replace: true });
    },
    // Tarif changé, bus complet… : on relit le voyage pour afficher les bons chiffres.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["trip"] }),
  });

  const ouvert = trip.is_open && trip.free_seats > 0;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 md:space-y-5">
      <Stepper actuelle={auResume ? 3 : 2} />

      <div className="overflow-hidden rounded-[20px] bg-white shadow-card">
        <TripBand trip={trip}>
          <span className="shrink-0 font-bold">{formatTime(trip.departure_at)}</span>
        </TripBand>
        <div className="px-5 py-3.5">
          <TripRoute trip={trip} className="text-lg tracking-tight" />
          <p className="mt-1 text-sm text-muted-foreground">{trip.bus_label}</p>
        </div>
      </div>

      {auResume ? (
        <Resume
          trip={trip}
          rows={rows}
          total={total}
          erreur={reserver.error?.message}
          enCours={reserver.isPending}
          onReserver={(collectif, website) => reserver.mutate({ collectif, website })}
        />
      ) : !ouvert ? (
        <Card className="space-y-4">
          <h1 className="text-2xl font-extrabold tracking-tight">
            {trip.is_open ? "Ce bus est complet" : "Inscriptions fermées"}
          </h1>
          <p>Choisissez un autre départ, ou contactez l&apos;organisateur.</p>
          <ButtonLink to={`/universites/${trip.university.id}`} variant="navy">
            Voir les autres départs
          </ButtonLink>
        </Card>
      ) : (
        <form
          ref={formulaire}
          noValidate
          className="space-y-4 md:space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            continuer();
          }}
        >
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Qui voyage ?</h1>
            <p className="mt-0.5 leading-snug text-muted-foreground">
              Inscrivez de 1 à {settings.max_seats_per_booker} passagers.
            </p>
          </div>
          {rows.map((row, i) => (
            <PassengerFields
              key={i}
              trip={trip}
              index={i}
              row={row}
              errors={verifier ? errors[i]! : {}}
              onChange={(r) => modifier(rows.map((x, j) => (j === i ? r : x)))}
              onRemove={i > 0 ? () => modifier(rows.filter((_, j) => j !== i)) : undefined}
            />
          ))}
          {rows.length < placesMax ? (
            <Button variant="outline" block onClick={ajouter} className="border-dashed">
              <UserPlus aria-hidden /> Ajouter un passager
            </Button>
          ) : (
            <p className="text-center text-sm text-muted-foreground">
              {rows.length >= settings.max_seats_per_booker
                ? `Maximum ${settings.max_seats_per_booker} passagers par réservation.`
                : "Il ne reste plus d'autre place dans ce bus."}
            </p>
          )}
          <Button type="submit" size="lg" className="ml-auto hidden md:flex">
            Continuer · {formatMoneyShort(total)}
          </Button>
          <StickyBar info={<Montant label="Total" valeur={total} />}>
            <Button type="submit" size="lg">
              Continuer
            </Button>
          </StickyBar>
        </form>
      )}
    </div>
  );
}

function Montant({ label, valeur }: { label: string; valeur: number }) {
  return (
    <>
      <span className="block text-[13px] leading-tight text-muted-foreground">{label}</span>
      <span className="text-xl font-extrabold tracking-tight whitespace-nowrap">
        {formatMoneyShort(valeur)}
      </span>
    </>
  );
}

/** Étape 3 : tout relire, accepter les conditions, puis réserver. */
function Resume({
  trip,
  rows,
  total,
  erreur,
  enCours,
  onReserver,
}: {
  trip: PublicTripDetail;
  rows: WizardRow[];
  total: number;
  erreur?: string;
  enCours: boolean;
  onReserver: (collectif: boolean, website: string) => void;
}) {
  const settings = useSettings();
  const [accepte, setAccepte] = useState(false);
  const [collectif, setCollectif] = useState(false);
  const [rappel, setRappel] = useState(false);
  const [conditions, setConditions] = useState(false);
  const [website, setWebsite] = useState("");
  const groupe = rows.length > 1;
  const pret = accepte && (!groupe || collectif);
  const formulaire = useRef<HTMLFormElement>(null);

  // Refus de la base ou panne de réseau : le message vient sous les yeux.
  const alerte = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (erreur) alerte.current?.scrollIntoView({ block: "center" });
  }, [erreur]);

  function envoyer() {
    if (pret) return onReserver(collectif, website);
    setRappel(true);
    // Le bouton est collé en bas de l'écran : on amène l'étudiant à la case oubliée.
    const oubliee = formulaire.current?.querySelector<HTMLElement>("[type=checkbox]:not(:checked)");
    oubliee?.focus({ preventScroll: true });
    oubliee?.scrollIntoView({ block: "center" });
  }

  const nomArret = (id: string) => trip.stops.find((s) => s.id === id)?.name;
  const nomPoint = (id: string) => trip.boarding_points.find((p) => p.id === id)?.name;

  return (
    <form
      ref={formulaire}
      className="space-y-4 md:space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer();
      }}
    >
      <h1 className="text-2xl font-extrabold tracking-tight">Vérifiez votre réservation</h1>

      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <SectionTitle>{groupe ? `${rows.length} passagers` : "Passager"}</SectionTitle>
          <ButtonLink
            to={{ search: "" }}
            variant="ghost"
            size="sm"
            className="-mr-3 text-sky-700 [&_svg]:size-4"
          >
            <Pencil aria-hidden /> Modifier
          </ButtonLink>
        </div>
        <ul className="divide-y divide-[#e6eef6]">
          {rows.map((r, i) => (
            <li key={i} className="flex justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 leading-snug">
                <p className="font-bold wrap-anywhere">{r.fullName.trim()}</p>
                <p className="text-[15px] text-muted-foreground">{formatPhone(r.phone)}</p>
                <p className="text-[15px] text-muted-foreground">
                  Embarquement : {trip.direction === "to_campus" && `${nomArret(r.stopId)}, `}
                  {nomPoint(r.boardingPointId)}
                </p>
                {trip.direction === "from_campus" && (
                  <p className="text-[15px] text-muted-foreground">
                    Destination : {nomArret(r.stopId)}
                    {r.dropoffPointId && `, ${nomPoint(r.dropoffPointId)}`}
                  </p>
                )}
              </div>
              <p className="font-bold whitespace-nowrap tabular-nums">
                {formatMoneyShort(fareOf(trip, r))}
              </p>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <dl className="flex items-center justify-between gap-3 rounded-xl bg-navy-900 px-4 py-3 text-white">
          <dt className="font-semibold">Total</dt>
          <dd className="text-2xl font-extrabold tracking-tight whitespace-nowrap text-orange-400">
            {formatMoneyShort(total)}
          </dd>
        </dl>
        <p className="mt-3 text-sm leading-snug text-muted-foreground">
          {rows.some((r) => fareOf(trip, r) > settings.deposit_amount) &&
            `À l'étape suivante, payez tout ou un acompte de ${formatMoneyShort(settings.deposit_amount)} par passager. `}
          {settings.wave_auto
            ? `Vous avez ${holdLabel(settings)} pour payer.`
            : `Vos places sont gardées ${holdLabel(settings)}, le temps que l'organisateur vérifie votre paiement.`}
        </p>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle>Conditions de voyage</SectionTitle>
          <Button variant="outline" size="sm" onClick={() => setConditions(true)}>
            Lire les conditions
          </Button>
        </div>
        <Checkbox checked={accepte} onChange={(e) => setAccepte(e.target.checked)}>
          {acceptLabel(fullBrand(settings))}
        </Checkbox>
        {groupe && (
          <Checkbox checked={collectif} onChange={(e) => setCollectif(e.target.checked)}>
            {COLLECTIVE_LABEL}
          </Checkbox>
        )}
        {rappel && !pret && (
          <p role="alert" className="text-sm font-semibold text-error">
            {accepte
              ? "Confirmez aussi l'accord des autres passagers."
              : "Cochez la case pour accepter les conditions."}
          </p>
        )}
      </Card>

      {/* Champ piège, invisible : seul un robot le remplit */}
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="absolute size-px opacity-0"
      />

      {erreur && (
        <div ref={alerte}>
          <Notice tone="error" role="alert" title="La réservation n'a pas été enregistrée">
            {erreur}
          </Notice>
        </div>
      )}

      <Button type="submit" size="lg" disabled={enCours} className="ml-auto hidden md:flex">
        {enCours ? "Réservation en cours…" : "Réserver et payer"}
      </Button>
      <StickyBar info={<Montant label="Total" valeur={total} />}>
        <Button type="submit" size="lg" disabled={enCours} className="px-5">
          {enCours ? "En cours…" : "Réserver et payer"}
        </Button>
      </StickyBar>

      <Sheet
        open={conditions}
        onClose={() => setConditions(false)}
        title="Conditions de voyage"
        footer={
          <Button
            block
            onClick={() => {
              setAccepte(true);
              setConditions(false);
            }}
          >
            J&apos;ai lu et j&apos;accepte
          </Button>
        }
      >
        <Conditions settings={settings} />
      </Sheet>
    </form>
  );
}
