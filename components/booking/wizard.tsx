"use client";

import { ArrowLeft, ArrowRight, MapPin, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

import { SeatMap } from "@/components/seats/seat-map";
import { useServerNow } from "@/components/tickets/clock";
import { Deadlines, FareTable, SeatsGauge } from "@/components/trips/trip-parts";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { acceptLabel, COLLECTIVE_LABEL } from "@/lib/content/conditions";
import { normalizePhone } from "@/lib/domain/identity";
import { formatMoney } from "@/lib/domain/money";
import {
  fullBrand,
  METHOD_LABELS,
  terminusOf,
  type PublicSettings,
  type PublicTripDetail,
} from "@/lib/domain/public-types";
import { formatLongDateTime } from "@/lib/domain/time";
import { PAYMENT_METHODS, type PaymentMethod, type PaymentPlan } from "@/lib/domain/types";
import {
  depositPossible,
  emptyRow,
  fareOf,
  pointsForStop,
  rowErrors,
  totals,
  withStop,
  type WizardRow,
} from "@/lib/domain/wizard";
import { reserveAction, type ReserveSuccess } from "@/lib/server/actions/public/reservation";
import { cn } from "@/lib/utils";

import { Confirmation } from "./confirmation";
import type { PaymentChannels } from "./payment-instructions";
import { SeatPolicy } from "./seat-policy";

const ETAPES = ["Voyage", "Passagers", "Sièges", "Paiement", "Confirmation"] as const;

export interface WizardProps {
  trip: PublicTripDetail;
  settings: PublicSettings;
  channels: PaymentChannels;
  serverNow: number;
  /** Les 13 conditions, rendues par le serveur. */
  conditions: ReactNode;
  /** Entraînement : voyage fictif, rien n'est envoyé ni payé. */
  practice?: boolean;
}

/** Assistant de réservation en 5 étapes (ARCHITECTURE §9.1, DESIGN §3.4). */
export function Wizard({
  trip,
  settings,
  channels,
  serverNow,
  conditions,
  practice = false,
}: WizardProps) {
  const router = useRouter();
  const now = useServerNow(serverNow, 30_000) ?? new Date(serverNow);
  const [step, setStep] = useState(1);
  const [rows, setRows] = useState<WizardRow[]>([emptyRow()]);
  const [active, setActive] = useState(0);
  const [plan, setPlan] = useState<PaymentPlan>("full");
  const [method, setMethod] = useState<PaymentMethod>("wave");
  const [accept, setAccept] = useState(false);
  const [collective, setCollective] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [wantsCode, setWantsCode] = useState(false);
  const [website, setWebsite] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReserveSuccess | null>(null);
  const [createdAt, setCreatedAt] = useState(0);
  const [pending, startTransition] = useTransition();
  const startedAt = useRef(0);
  const haut = useRef<HTMLDivElement>(null);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  const waitlist = rows.length > trip.free_seats;
  const acompte = depositPossible(trip, rows, waitlist, now);
  const planEffectif: PaymentPlan = acompte ? plan : "full";
  const montants = totals(trip, rows, planEffectif);
  const erreurs = rowErrors(trip, rows);
  const maxPassagers = Math.max(1, Math.min(5, settings.max_seats_per_booker));

  function aller(n: number) {
    setStep(n);
    setError(null);
    setShowErrors(false);
    requestAnimationFrame(() =>
      haut.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  function majRow(i: number, patch: Partial<WizardRow>) {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  function nombre(n: number) {
    setRows((rs) => Array.from({ length: n }, (_, i) => rs[i] ?? emptyRow()));
    setActive(0);
    setCollective(false);
  }

  function suivantPassagers() {
    if (erreurs.some((e) => e !== null)) {
      setShowErrors(true);
      setError("Complétez chaque fiche passager.");
      return;
    }
    aller(3);
  }

  function envoyer() {
    setError(null);
    if (!accept) return setError("Veuillez lire et accepter les conditions de voyage.");
    if (rows.length > 1 && !collective) {
      return setError("Pour un groupe, confirmez que chaque passager accepte les conditions.");
    }
    if (!understood) return setError("Cochez « J'ai compris » pour confirmer la règle des places.");
    const premier = rows[0]!;
    if (practice) {
      const t = Date.now();
      setCreatedAt(t);
      setResult({
        bookingId: "00000000-0000-4000-8000-000000000000",
        code: "DEMO-2030",
        waitlisted: waitlist,
        payUntil: waitlist
          ? null
          : new Date(t + trip.payment_window_minutes * 60_000).toISOString(),
      });
      aller(5);
      return;
    }
    startTransition(async () => {
      const r = await reserveAction({
        tripId: trip.id,
        bookerName: premier.fullName,
        bookerPhone: normalizePhone(premier.phone),
        method,
        plan: planEffectif,
        accept: true,
        understood: true,
        collectiveConsent: rows.length > 1 && collective,
        wantsCodeByWhatsapp: settings.code_delivery_enabled && wantsCode,
        expectWaitlist: waitlist,
        passengers: rows.map((p) => ({
          fullName: p.fullName,
          phone: normalizePhone(p.phone),
          stopId: p.stopId,
          boardingPointId: p.boardingPointId,
          fare: fareOf(trip, p.stopId),
          requestedSeat: waitlist ? null : p.requestedSeat,
        })),
        website,
        startedAt: startedAt.current,
      });
      if (r.ok) {
        setCreatedAt(Date.now());
        setResult(r.data);
        aller(5);
        router.refresh();
        return;
      }
      setError(r.message);
      if (
        r.code === "BDT_AVAILABILITY_CHANGED" ||
        r.code === "BDT_SEAT_UNAVAILABLE" ||
        r.code === "BDT_SEAT_DUPLICATE_IN_GROUP"
      ) {
        router.refresh();
        setRows((rs) => rs.map((p) => ({ ...p, requestedSeat: null })));
        setStep(3);
      } else if (r.code === "BDT_FARE_CHANGED" || r.code === "BDT_STOP_UNAVAILABLE") {
        router.refresh();
        setStep(2);
      }
    });
  }

  return (
    <div ref={haut} className="scroll-mt-4 space-y-5">
      <header className="space-y-3">
        <p className="text-xs font-semibold tracking-[.15em] text-sky-700 uppercase">
          Réservation · {trip.bus_label}
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">
          {trip.origin} → {terminusOf(trip.origin)}
        </h1>
        {practice && (
          <Notice tone="orange" title="Simulation gratuite">
            Voyage fictif : aucune réservation n&apos;est enregistrée, aucun message n&apos;est
            envoyé et aucun paiement n&apos;est demandé. Utilisez des noms inventés.
          </Notice>
        )}
        <Progression step={step} />
      </header>

      {step === 1 && (
        <Etape titre="Votre voyage">
          <p className="text-muted-foreground">Départ le {formatLongDateTime(trip.departure_at)}</p>
          <SeatsGauge free={trip.free_seats} capacity={trip.capacity} />
          <Deadlines trip={trip} gatheringHours={settings.gathering_hours} />
          <div className="space-y-2">
            <p className="font-semibold">
              Tarifs par {trip.origin === "Dakar" ? "lieu de montée" : "destination"}
            </p>
            <FareTable stops={trip.stops} />
          </div>
          <SeatPolicy minutes={trip.payment_window_minutes} />
          <Navigation suivant={() => aller(2)} />
        </Etape>
      )}

      {step === 2 && (
        <Etape titre="Les passagers">
          <Field
            label="Nombre de passagers"
            hint={`Jusqu'à ${maxPassagers} places par réservataire pour un même départ.`}
          >
            <Select value={rows.length} onChange={(e) => nombre(Number(e.target.value))}>
              {Array.from({ length: maxPassagers }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} passager{n > 1 ? "s" : ""}
                </option>
              ))}
            </Select>
          </Field>
          {rows.map((r, i) => (
            <fieldset key={i} className="space-y-3 rounded-xl border border-[#d6e4ef] p-4">
              <legend className="px-1 font-bold">
                Passager {i + 1}
                {i === 0 && " · réservataire (contact principal)"}
              </legend>
              <Field label="Prénom et nom">
                <Input
                  value={r.fullName}
                  maxLength={90}
                  autoComplete={i === 0 ? "name" : "off"}
                  onChange={(e) => majRow(i, { fullName: e.target.value })}
                />
              </Field>
              <Field
                label="Téléphone (9 chiffres)"
                hint={i === 0 ? "Ce numéro et votre code ouvriront « Mes billets »." : undefined}
              >
                <Input
                  type="tel"
                  inputMode="numeric"
                  maxLength={16}
                  value={r.phone}
                  autoComplete={i === 0 ? "tel-national" : "off"}
                  onChange={(e) => majRow(i, { phone: e.target.value })}
                />
              </Field>
              <StopPicker
                trip={trip}
                row={r}
                onChange={(nr) => setRows((rs) => rs.map((x, j) => (j === i ? nr : x)))}
              />
              {showErrors && erreurs[i] && (
                <p role="alert" className="text-sm font-semibold text-error">
                  {erreurs[i]}
                </p>
              )}
            </fieldset>
          ))}
          {error && (
            <Notice tone="error" role="alert">
              {error}
            </Notice>
          )}
          <Navigation precedent={() => aller(1)} suivant={suivantPassagers} />
        </Etape>
      )}

      {step === 3 && (
        <Etape titre="Les sièges">
          {waitlist ? (
            <Notice tone="info" title="Liste d'attente">
              {trip.free_seats > 0
                ? `Il reste ${trip.free_seats} place${trip.free_seats > 1 ? "s" : ""} pour ${rows.length} passagers.`
                : "Le bus est complet."}{" "}
              Vous pouvez rejoindre la liste d&apos;attente sans payer. Le responsable vous
              contactera si des places se libèrent. Vous pouvez aussi réduire le nombre de
              passagers.
            </Notice>
          ) : (
            <>
              <Notice tone="warning" title="Votre choix est une demande">
                Si quelqu&apos;un paie avant vous pour ce siège, une autre place vous sera
                attribuée. Si le bus se remplit avant votre paiement, votre versement sera
                enregistré « sans place » et le responsable vous proposera un autre bus ou un
                remboursement.
              </Notice>
              {rows.length > 1 && (
                <div className="flex flex-wrap gap-2" role="tablist" aria-label="Passager">
                  {rows.map((r, i) => (
                    <button
                      key={i}
                      type="button"
                      role="tab"
                      aria-selected={i === active}
                      onClick={() => setActive(i)}
                      className={cn(
                        "min-h-11 rounded-full border-2 px-4 text-sm font-bold",
                        i === active
                          ? "border-navy-900 bg-navy-900 text-white"
                          : "border-navy-900/15 bg-white",
                      )}
                    >
                      {r.fullName.split(" ")[0] || `Passager ${i + 1}`} ·{" "}
                      {r.requestedSeat ? `siège ${r.requestedSeat}` : "auto"}
                    </button>
                  ))}
                </div>
              )}
              <p className="font-semibold">
                {rows[active]?.fullName || `Passager ${active + 1}`} :{" "}
                {rows[active]?.requestedSeat
                  ? `siège ${rows[active]?.requestedSeat} demandé`
                  : "placement automatique"}
              </p>
              <SeatMap
                seats={trip.seats}
                selected={rows[active]?.requestedSeat ?? null}
                groupSeats={rows
                  .filter((_, j) => j !== active)
                  .map((r) => r.requestedSeat)
                  .filter((s): s is number => s !== null)}
                onSelect={(s) => majRow(active, { requestedSeat: s })}
              />
              <p className="text-center text-sm text-muted-foreground">
                Touchez un siège libre ; touchez-le de nouveau pour revenir au placement
                automatique. Deux sièges voisins sur le plan sont indicatifs.
              </p>
            </>
          )}
          {error && (
            <Notice tone="error" role="alert">
              {error}
            </Notice>
          )}
          <Navigation precedent={() => aller(2)} suivant={() => aller(4)} />
        </Etape>
      )}

      {step === 4 && (
        <Etape titre={waitlist ? "Liste d'attente" : "Le paiement"}>
          {!waitlist && (
            <>
              <fieldset className="space-y-2">
                <legend className="mb-1 font-semibold">Règlement</legend>
                <Choix
                  name="plan"
                  checked={planEffectif === "full"}
                  onChange={() => setPlan("full")}
                  titre="Paiement intégral"
                  detail={formatMoney(totals(trip, rows, "full").payNow)}
                />
                <Choix
                  name="plan"
                  checked={planEffectif === "deposit"}
                  disabled={!acompte}
                  onChange={() => setPlan("deposit")}
                  titre={`Acompte de ${formatMoney(trip.deposit_amount)} par place`}
                  detail={
                    acompte
                      ? `${formatMoney(totals(trip, rows, "deposit").payNow)} maintenant, le solde avant le ${formatLongDateTime(trip.balance_deadline)}`
                      : "Indisponible pour cette réservation (échéance passée ou tarif trop bas)."
                  }
                />
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="mb-1 font-semibold">Moyen de paiement</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {PAYMENT_METHODS.map((m) => (
                    <Choix
                      key={m}
                      name="method"
                      checked={method === m}
                      onChange={() => setMethod(m)}
                      titre={METHOD_LABELS[m]}
                    />
                  ))}
                </div>
              </fieldset>
            </>
          )}

          <Recapitulatif trip={trip} rows={rows} montants={montants} waitlist={waitlist} />

          <div className="space-y-3 rounded-xl bg-sky-50 p-4">
            <p className="font-bold">Acceptation des conditions de voyage</p>
            <ConditionsDialog>{conditions}</ConditionsDialog>
            <Checkbox checked={accept} onChange={(e) => setAccept(e.target.checked)}>
              {acceptLabel(fullBrand(settings))}
            </Checkbox>
            {rows.length > 1 && (
              <Checkbox checked={collective} onChange={(e) => setCollective(e.target.checked)}>
                {COLLECTIVE_LABEL}
              </Checkbox>
            )}
            {settings.code_delivery_enabled && (
              <Checkbox checked={wantsCode} onChange={(e) => setWantsCode(e.target.checked)}>
                Recevoir aussi mon code par WhatsApp au numéro du réservataire.
              </Checkbox>
            )}
          </div>

          {/* Règle des places : AVANT le bouton, avec « J'ai compris » obligatoire */}
          <div className="space-y-3 rounded-xl border-2 border-orange-450 bg-orange-100 p-4">
            {waitlist ? (
              <p>
                <strong>Ne payez pas maintenant.</strong> Une inscription en liste d&apos;attente ne
                réserve aucune place. Le responsable vous contactera si des places se libèrent.
              </p>
            ) : (
              <p>
                Vous avez <strong>{trip.payment_window_minutes} minutes</strong> pour payer.{" "}
                <strong>
                  Tant que votre paiement n&apos;est pas vérifié, aucune place n&apos;est bloquée.
                </strong>{" "}
                Premier paiement vérifié = premier servi.
              </p>
            )}
            <Checkbox checked={understood} onChange={(e) => setUnderstood(e.target.checked)}>
              <strong>J&apos;ai compris</strong>
            </Checkbox>
          </div>

          {/* Champ piège pour les robots : invisible et ignoré par les lecteurs d'écran */}
          <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
            <label>
              Site web
              <input
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </label>
          </div>

          {error && (
            <Notice tone="error" role="alert">
              {error}
            </Notice>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button variant="outline" onClick={() => aller(3)} disabled={pending}>
              <ArrowLeft aria-hidden /> Retour
            </Button>
            <Button size="lg" onClick={envoyer} disabled={pending}>
              {pending
                ? "Enregistrement…"
                : waitlist
                  ? "Rejoindre la liste d'attente"
                  : `Réserver · ${formatMoney(montants.payNow)} à payer`}
            </Button>
          </div>
        </Etape>
      )}

      {step === 5 && result && (
        <Confirmation
          trip={trip}
          rows={rows}
          result={result}
          method={method}
          amount={montants.payNow}
          channels={channels}
          serverNow={serverNow}
          createdAt={createdAt}
          brand={fullBrand(settings)}
          practice={practice}
          onRestart={() => {
            setRows([emptyRow()]);
            setActive(0);
            setAccept(false);
            setCollective(false);
            setUnderstood(false);
            setResult(null);
            aller(1);
          }}
        />
      )}

      {step >= 2 && step <= 4 && !waitlist && montants.total > 0 && (
        <div className="sticky bottom-16 z-30 flex items-center justify-between gap-3 rounded-2xl bg-navy-900 px-4 py-3 text-white shadow-lg md:bottom-4">
          <span className="text-sm">
            Total <strong className="tabular-nums">{formatMoney(montants.total)}</strong>
          </span>
          <span className="text-sm">
            À payer maintenant{" "}
            <strong className="text-orange-400 tabular-nums">{formatMoney(montants.payNow)}</strong>
          </span>
        </div>
      )}
    </div>
  );
}

function Progression({ step }: { step: number }) {
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-sky-100">
        <div
          className="h-full rounded-full bg-orange-450 transition-all"
          style={{ width: `${(step / ETAPES.length) * 100}%` }}
        />
      </div>
      <ol className="mt-2 grid grid-cols-5 text-center text-[11px] font-semibold sm:text-xs">
        {ETAPES.map((e, i) => (
          <li
            key={e}
            aria-current={i + 1 === step ? "step" : undefined}
            className={cn(i + 1 === step ? "text-navy-900" : "text-navy-900/50")}
          >
            <span className="block tabular-nums">{i + 1}</span>
            {e}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Etape({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <section className="animate-rise space-y-5 rounded-[18px] border border-[#d6e4ef] bg-white p-5 shadow-sm md:p-6">
      <h2 className="text-xl font-bold tracking-tight">{titre}</h2>
      {children}
    </section>
  );
}

function Navigation({ precedent, suivant }: { precedent?: () => void; suivant: () => void }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
      {precedent ? (
        <Button variant="outline" onClick={precedent}>
          <ArrowLeft aria-hidden /> Retour
        </Button>
      ) : (
        <Link
          href="/#voyages"
          className="inline-flex min-h-11 items-center justify-center font-semibold text-sky-700"
        >
          Choisir un autre bus
        </Link>
      )}
      <Button onClick={suivant}>
        Continuer <ArrowRight aria-hidden />
      </Button>
    </div>
  );
}

function Choix({
  name,
  checked,
  onChange,
  titre,
  detail,
  disabled = false,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  titre: string;
  detail?: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3",
        checked ? "border-orange-450 bg-orange-100" : "border-[#d6e4ef] bg-white",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="mt-1 size-5 accent-navy-900"
      />
      <span>
        <span className="block font-bold">{titre}</span>
        {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
      </span>
    </label>
  );
}

function StopPicker({
  trip,
  row,
  onChange,
}: {
  trip: PublicTripDetail;
  row: WizardRow;
  onChange: (r: WizardRow) => void;
}) {
  const retour = trip.origin === "Dakar";
  const points = row.stopId ? pointsForStop(trip, row.stopId) : [];
  const fare = fareOf(trip, row.stopId);
  return (
    <div className="space-y-3 rounded-xl bg-[#f0f6fc] p-3">
      <Field
        label={
          <span className="flex items-center gap-1.5">
            <MapPin aria-hidden className="size-4 text-orange-700" />
            {retour ? "Lieu de montée" : "Destination"}
          </span>
        }
      >
        <Select value={row.stopId} onChange={(e) => onChange(withStop(trip, row, e.target.value))}>
          <option value="">Sélectionner un arrêt</option>
          {trip.stops.map((s) => (
            <option key={s.id} value={s.id} disabled={s.fare <= 0}>
              {s.name} · {s.fare > 0 ? formatMoney(s.fare) : "non desservi"}
            </option>
          ))}
        </Select>
      </Field>
      {points.length > 1 && (
        <Field label="Point d'embarquement précis">
          <Select
            value={row.boardingPointId}
            onChange={(e) => onChange({ ...row, boardingPointId: e.target.value })}
          >
            <option value="">Choisir le point</option>
            {points.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <p className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          {retour
            ? "Destination · Ziguinchor"
            : `Départ · Ziguinchor${points.length === 1 ? `, ${points[0]?.name}` : ""}`}
          {retour && points.length === 1 && ` · montée à ${points[0]?.name}`}
        </span>
        {fare > 0 && (
          <span className="rounded-full bg-[#ffe8cc] px-2.5 py-0.5 font-bold text-[#8a3700]">
            {formatMoney(fare)}
          </span>
        )}
      </p>
    </div>
  );
}

function Recapitulatif({
  trip,
  rows,
  montants,
  waitlist,
}: {
  trip: PublicTripDetail;
  rows: WizardRow[];
  montants: { total: number; payNow: number; later: number };
  waitlist: boolean;
}) {
  return (
    <div className="space-y-2">
      <p className="font-semibold">Récapitulatif</p>
      <ul className="divide-y divide-[#e3ebf3] rounded-xl border border-[#d6e4ef] text-sm">
        {rows.map((r, i) => (
          <li key={i} className="flex justify-between gap-3 px-3 py-2">
            <span>
              <strong>{r.fullName}</strong> · {trip.stops.find((s) => s.id === r.stopId)?.name}
              {!waitlist && r.requestedSeat && ` · siège ${r.requestedSeat} demandé`}
            </span>
            <span className="tabular-nums">{formatMoney(fareOf(trip, r.stopId))}</span>
          </li>
        ))}
      </ul>
      {!waitlist && (
        <p className="text-right">
          Total {formatMoney(montants.total)} ·{" "}
          <strong>à payer maintenant {formatMoney(montants.payNow)}</strong>
          {montants.later > 0 && ` · solde ensuite ${formatMoney(montants.later)}`}
        </p>
      )}
    </div>
  );
}

function ConditionsDialog({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          ref.current?.showModal();
          if (ref.current) ref.current.scrollTop = 0;
        }}
      >
        Lire les 13 conditions de voyage
      </Button>
      <dialog
        ref={ref}
        aria-label="Conditions de voyage"
        className="m-auto max-h-[90dvh] w-[min(720px,94vw)] rounded-2xl p-0 backdrop:bg-navy-950/60"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="sticky top-0 z-10 flex justify-end bg-white/95 p-2">
          <Button variant="navy" size="sm" onClick={() => ref.current?.close()}>
            <X aria-hidden /> Fermer
          </Button>
        </div>
        <div className="px-5 pb-6">{children}</div>
      </dialog>
    </>
  );
}
