import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router";

import { CodeCard } from "@/components/booking/code-card";
import { Deadline } from "@/components/booking/deadline";
import { PaymentChoice } from "@/components/booking/payment-choice";
import { PaymentInfoForm } from "@/components/booking/payment-info-form";
import { Stepper } from "@/components/booking/stepper";
import { BookingCard } from "@/components/tickets/booking-card";
import { PushCard } from "@/components/tickets/push-card";
import { Button, ButtonAnchor, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { useBookings, useLiveBookings, useNewBookings } from "@/hooks/useBookings";
import { useNow } from "@/hooks/useNow";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { wavePaymentUrl } from "@/lib/domain/amounts";
import { bookingStatus, pendingPayment, type PendingPayment } from "@/lib/domain/booking-view";
import { holdHours } from "@/lib/domain/deadlines";
import { formatMoneyShort } from "@/lib/domain/money";
import { isNative } from "@/lib/native";
import { passengerRpc, waveRpc } from "@/lib/rpc";
import { KEYS, read } from "@/lib/storage";

import { NotFound } from "../NotFound";
import { Merci } from "./Merci";

/**
 * Paiement, en entier ou par acompte. La réservation est déjà « en attente » :
 * l'étudiant paie dans Wave et revient ici. En mode automatique, Wave confirme et les billets
 * apparaissent ; en mode manuel, l'organisateur vérifie puis valide.
 */
export function Paiement() {
  usePageTitle("Paiement");
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const settings = useSettings();
  const now = useNow();
  const { bookings, session, error } = useBookings();
  const nouvelle = useNewBookings()[id];
  useLiveBookings(session ? [id] : []);

  const booking = bookings?.find((b) => b.id === id);
  // Juste après la réservation, les fiches ne sont pas encore lues : la réponse
  // de passenger_reserve() contient déjà tout ce qu'il faut pour payer.
  const paiement: PendingPayment | null = booking
    ? booking.payment_in_review
      ? null // l'argent est arrivé : BookingCard explique la suite
      : pendingPayment(booking, now)
    : nouvelle && new Date(nouvelle.expires_at) > now
      ? {
          full: nouvelle.total,
          deposit: nouvelle.deposit_total,
          payDeposit: false,
          count: 1,
          until: new Date(nouvelle.expires_at),
          url: nouvelle.payment_url,
        }
      : null;

  if (!booking && !nouvelle) {
    if (session && !bookings && !error) {
      return (
        <div
          role="status"
          aria-label="Chargement de la réservation"
          className="h-96 animate-pulse rounded-[20px] bg-white shadow-card"
        />
      );
    }
    if (params.has("retour")) return <Merci />;
    return (
      <NotFound
        title="Réservation introuvable"
        text="Ouvrez « Mes billets » avec votre numéro et votre code pour la retrouver."
      />
    );
  }

  const valide = booking && ["confirmed", "boarded"].includes(bookingStatus(booking, now));
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 md:space-y-5">
      {paiement && <Stepper actuelle={4} />}

      {paiement ? (
        <Card className="space-y-5">
          <h1 className="text-center text-xl leading-snug font-extrabold tracking-tight">
            Paiement par Wave
          </h1>
          <Payer bookingId={id} paiement={paiement} auto={settings.wave_auto} />
          <Deadline until={paiement.until} now={now} hours={holdHours(settings)} />
        </Card>
      ) : (
        <>
          <h1 className="text-2xl font-extrabold tracking-tight">
            {valide ? "Votre réservation est payée" : "Votre réservation"}
          </h1>
          {booking ? (
            <BookingCard booking={booking} now={now} />
          ) : (
            <Notice tone="warning" title="Le délai de paiement est passé">
              Si vous avez payé, contactez l&apos;organisateur.
            </Notice>
          )}
        </>
      )}

      {nouvelle && <CodeCard bookingId={id} code={nouvelle.code} />}
      {paiement && booking && !settings.wave_auto && <PaymentInfoForm booking={booking} />}
      {paiement && <PushCard bookingIds={[id]} />}

      {paiement && (
        <Card>
          <h2 className="font-bold">Et ensuite ?</h2>
          <p className="mt-1 leading-snug text-muted-foreground">
            {settings.wave_auto
              ? "Dès que Wave confirme le paiement, vos billets s'affichent ici et dans « Mes billets »."
              : "L'organisateur vérifie votre paiement et valide votre réservation. Vos billets apparaissent alors dans « Mes billets »."}{" "}
            Sans paiement dans le délai, la réservation est annulée.
          </p>
          <ButtonLink to="/mes-billets" variant="outline" block className="mt-4">
            Voir mes billets
          </ButtonLink>
        </Card>
      )}
    </div>
  );
}

/** Le choix entre tout payer et un acompte, puis le bouton Wave à ce montant. */
function Payer({
  bookingId,
  paiement: p,
  auto,
}: {
  bookingId: string;
  paiement: PendingPayment;
  auto: boolean;
}) {
  const queryClient = useQueryClient();
  // Choix fait à l'instant : affiché sans attendre la réponse de la base.
  const [choix, setChoix] = useState<boolean | null>(null);
  const choisir = useMutation({
    mutationFn: (p_deposit: boolean) =>
      passengerRpc("passenger_choose_payment", {
        p_session: read<string>(KEYS.session),
        p_booking_id: bookingId,
        p_deposit,
      }),
    scope: { id: "choix-paiement" }, // deux appuis rapides : l'un après l'autre
    onMutate: setChoix,
    onError: () => setChoix(null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["bookings"] }),
  });

  const possible = p.deposit < p.full;
  const acompte = possible && (choix ?? p.payDeposit);
  const montant = acompte ? p.deposit : p.full;
  const libelle = `Payer ${formatMoneyShort(montant)} avec Wave`;
  return (
    <>
      {possible ? (
        <PaymentChoice
          full={p.full}
          deposit={p.deposit}
          count={p.count}
          value={acompte}
          onChange={(v) => choisir.mutate(v)}
        />
      ) : (
        <p className="text-center text-5xl leading-none font-extrabold tracking-tight whitespace-nowrap">
          {formatMoneyShort(montant)}
        </p>
      )}
      {choisir.error && (
        <Notice tone="error" role="alert">
          {choisir.error.message}
        </Notice>
      )}
      {auto ? (
        // La base calcule le montant d'après le choix : on attend qu'il soit enregistré.
        <PayerEnLigne bookingId={bookingId} label={libelle} disabled={choisir.isPending} />
      ) : p.url ? (
        <div className="space-y-2">
          <ButtonAnchor href={wavePaymentUrl(p.url, montant)} variant="wave" size="lg" block>
            {libelle} <ExternalLink aria-hidden />
          </ButtonAnchor>
          <p className="text-center text-sm leading-snug text-muted-foreground">
            Le montant est déjà écrit dans Wave : ne le changez pas. Payez, puis revenez ici.
          </p>
        </div>
      ) : (
        <Notice tone="warning" title="Le paiement en ligne est indisponible">
          Contactez l&apos;organisateur pour payer.
        </Notice>
      )}
    </>
  );
}

/** Après le retour de Wave : une vérification toutes les 5 secondes, 12 fois. */
const ESSAIS_RAPIDES = 12;
/** Pendant ce temps, pas de bouton « Payer » : personne ne paie deux fois. */
const PATIENCE_MS = 20_000;

/** Mode automatique : Wave ouvre une page au montant exact, puis confirme tout seul. */
function PayerEnLigne({
  bookingId,
  label,
  disabled,
}: {
  bookingId: string;
  label: string;
  disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const retour = params.get("retour"); // ajouté par Wave : « ok » ou « echec »
  const relire = () => queryClient.invalidateQueries({ queryKey: ["bookings"] });
  const demande = () => ({ session: read<string>(KEYS.session), booking_id: bookingId });

  const payer = useMutation({
    mutationFn: () => waveRpc<{ url: string }>("payer", { ...demande(), app: isNative }),
    // Sur le site, la page de Wave remplace celle-ci ; dans l'application Android,
    // elle s'ouvre à côté (Wave refuse d'être affiché à l'intérieur d'une application).
    onSuccess: ({ url }) => window.location.assign(url),
    onError: relire, // déjà payée, expirée… : on affiche le vrai statut
  });

  const verification = useQuery({
    queryKey: ["wave", bookingId],
    queryFn: async () => {
      const { paid } = await waveRpc<{ paid: boolean }>("verifier", demande());
      if (paid) await relire();
      return paid;
    },
    staleTime: 0,
    refetchInterval: ({ state }) => {
      if (state.data) return false;
      const essais = state.dataUpdateCount + state.errorUpdateCount;
      return retour === "ok" && essais < ESSAIS_RAPIDES ? 5_000 : 20_000;
    },
  });

  const verifier = useMutation({ mutationFn: () => verification.refetch() });

  const [patiente, setPatiente] = useState(retour === "ok");
  useEffect(() => {
    const id = setTimeout(() => setPatiente(false), PATIENCE_MS);
    return () => clearTimeout(id);
  }, []);
  if (patiente || verification.data) {
    return (
      <Notice tone="info" role="status" title="Vérification de votre paiement…">
        Gardez cette page ouverte : vos billets s&apos;affichent dès que Wave confirme.
      </Notice>
    );
  }
  return (
    <div className="space-y-3">
      {retour === "echec" && (
        <Notice tone="warning" title="Le paiement n'a pas abouti">
          Vous pouvez réessayer.
        </Notice>
      )}
      {(retour === "ok" || verifier.isSuccess) && (
        <Notice tone="warning" role="status" title="Wave n'a pas encore confirmé">
          Si Wave a débité votre compte, patientez ici : ne payez pas une deuxième fois.
        </Notice>
      )}
      <Button
        variant="wave"
        size="lg"
        block
        disabled={disabled || payer.isPending}
        onClick={() => payer.mutate()}
      >
        {payer.isPending ? "Ouverture de Wave…" : label}
      </Button>
      <Button variant="ghost" block disabled={verifier.isPending} onClick={() => verifier.mutate()}>
        {verifier.isPending ? "Vérification…" : "J'ai payé, vérifier"}
      </Button>
      {payer.error && (
        <Notice tone="error" role="alert">
          {payer.error.message}
        </Notice>
      )}
    </div>
  );
}
