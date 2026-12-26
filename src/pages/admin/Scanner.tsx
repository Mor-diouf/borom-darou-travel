import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BusFront, CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { useSearchParams } from "react-router";

import { ActionError, Empty, PageHead } from "@/components/admin/parts";
import { QrCamera } from "@/components/admin/qr-camera";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { toast } from "@/components/ui/toast";
import { useAdminTrips } from "@/hooks/useAdmin";
import { useNow } from "@/hooks/useNow";
import type { AdminTrip } from "@/lib/domain/admin-types";
import {
  boardingTrips,
  isTicketCode,
  nearestTrip,
  ticketVerdict,
  type TicketCheck,
  type Verdict,
} from "@/lib/domain/boarding";
import { formatMoneyShort } from "@/lib/domain/money";
import { endsLabel } from "@/lib/domain/public-types";
import { formatShortDateTime } from "@/lib/domain/time";
import { adminRpc } from "@/lib/rpc";
import { cn } from "@/lib/utils";

/** Le billet qui vient d'être traité reste souvent devant la caméra : ignoré ce temps-là. */
const MEME_BILLET_MS = 5000;

/** Contrôle des billets à la montée dans le bus. */
export function Scanner() {
  const now = useNow();
  // Bus proposé d'après l'heure d'ouverture : il ne change pas tout seul en plein contrôle.
  const [ouverture] = useState(now);
  const [params] = useSearchParams();
  return (
    <>
      <PageHead title="Scanner les billets" />
      <Loaded query={useAdminTrips()}>
        {(tous) => {
          const trips = boardingTrips(tous, now);
          const trip =
            trips.find((t) => t.id === params.get("voyage")) ?? nearestTrip(trips, ouverture);
          return trip ? (
            <Controle trip={trip} trips={trips} />
          ) : (
            <Empty icon={<BusFront aria-hidden />}>
              <p className="font-semibold">Aucune caravane à contrôler.</p>
            </Empty>
          );
        }}
      </Loaded>
    </>
  );
}

function Controle({ trip, trips }: { trip: AdminTrip; trips: AdminTrip[] }) {
  const queryClient = useQueryClient();
  const [, setParams] = useSearchParams();
  const dernier = useRef("");

  const controler = useMutation({
    mutationFn: ({ texte, tripId }: { texte: string; tripId: string }) =>
      isTicketCode(texte)
        ? adminRpc<TicketCheck>("admin_check_ticket", { p_token: texte, p_trip_id: tripId })
        : Promise.resolve<TicketCheck>({ result: "unknown" }),
    // Un coup : c'est bon. Trois coups : à regarder.
    onSuccess: (r) => navigator.vibrate?.(r.result === "valid" ? 80 : [80, 80, 80, 80, 80]),
  });
  const suivant = () => {
    const texte = controler.variables?.texte ?? "";
    dernier.current = texte;
    setTimeout(() => {
      if (dernier.current === texte) dernier.current = "";
    }, MEME_BILLET_MS);
    controler.reset();
    embarquer.reset();
  };
  const embarquer = useMutation({
    mutationFn: (p: { passenger_id: string; full_name: string }) =>
      adminRpc("admin_board_passenger", { p_passenger_id: p.passenger_id }),
    onSuccess: (_, p) => {
      toast(`${p.full_name} : à bord`);
      // Sans attendre la relecture des chiffres : le passager suivant est déjà là.
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });
  const lu = (texte: string) => {
    if (texte !== dernier.current) controler.mutate({ texte, tripId: trip.id });
  };
  const choisirBus = (id: string) => setParams({ voyage: id }, { replace: true });

  const billet = controler.data;
  return (
    <div className="mx-auto max-w-md space-y-4">
      <Field label="Bus à contrôler">
        <Select
          value={trip.id}
          onChange={(e) => {
            choisirBus(e.target.value);
            controler.reset();
          }}
        >
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.bus_label} · {formatShortDateTime(t.departure_at)} · {endsLabel(t.cities)}
            </option>
          ))}
        </Select>
      </Field>
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">À bord</span>
        <span className="text-2xl font-extrabold tracking-tight tabular-nums">
          {trip.boarded}
          <span className="text-lg text-muted-foreground"> / {trip.confirmed}</span>
        </span>
      </p>

      {/* La réponse se pose sur la caméra, qui reste allumée dessous */}
      <div className="grid *:col-start-1 *:row-start-1">
        <div className={cn("self-start", !controler.isIdle && "invisible")}>
          <QrCamera paused={!controler.isIdle} onRead={lu} />
        </div>
        {!controler.isIdle && (
          <div aria-live="assertive" className="self-start">
            {billet ? (
              <Reponse billet={billet}>
                <ActionError error={embarquer.error} />
                {billet.result === "valid" && (
                  <Button
                    size="lg"
                    block
                    disabled={embarquer.isPending}
                    onClick={() => embarquer.mutate(billet, { onSuccess: suivant })}
                  >
                    {embarquer.isPending ? "Un instant…" : "Faire monter"}
                  </Button>
                )}
                {billet.result === "other_bus" && trips.some((t) => t.id === billet.trip_id) && (
                  <Button
                    variant="outline"
                    block
                    onClick={() => {
                      choisirBus(billet.trip_id);
                      controler.mutate({
                        texte: controler.variables.texte,
                        tripId: billet.trip_id,
                      });
                    }}
                  >
                    Contrôler ce bus-là
                  </Button>
                )}
                <Button
                  variant={billet.result === "valid" ? "ghost" : "navy"}
                  block
                  onClick={suivant}
                >
                  {billet.result === "valid" ? "Ne pas faire monter" : "Billet suivant"}
                </Button>
              </Reponse>
            ) : (
              <div className="space-y-3 rounded-[20px] bg-white p-5 shadow-card">
                {controler.error ? (
                  <>
                    <ActionError error={controler.error} />
                    <Button block onClick={() => controler.mutate(controler.variables)}>
                      Réessayer
                    </Button>
                    <Button variant="ghost" block onClick={suivant}>
                      Revenir à la caméra
                    </Button>
                  </>
                ) : (
                  <p role="status" className="py-16 text-center font-semibold">
                    Vérification…
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <p className="text-center text-[15px] leading-snug text-muted-foreground">
        Présentez le QR code du billet dans le cadre. Billet illisible ou pas de réseau ?
      </p>
      <ButtonLink to={`/admin/voyages/${trip.id}`} variant="outline" block>
        Chercher par nom
      </ButtonLink>
    </div>
  );
}

const TONS: Record<Verdict["tone"], { bande: string; Icone: typeof CircleCheck }> = {
  ok: { bande: "bg-success text-white", Icone: CircleCheck },
  attention: { bande: "bg-orange-450 text-navy-900", Icone: TriangleAlert },
  refus: { bande: "bg-destructive text-white", Icone: CircleX },
};

function Reponse({ billet, children }: { billet: TicketCheck; children: React.ReactNode }) {
  const { tone, title, text } = ticketVerdict(billet);
  const { bande, Icone } = TONS[tone];
  return (
    <section className="overflow-hidden rounded-[20px] bg-white shadow-card">
      <h2 className={cn("flex items-center gap-3 px-5 py-4 text-2xl font-extrabold", bande)}>
        <Icone aria-hidden className="size-8 shrink-0" /> {title}
      </h2>
      <div className="space-y-4 p-5">
        {billet.result !== "unknown" && (
          <div>
            <p className="text-2xl leading-tight font-extrabold wrap-anywhere">
              {billet.full_name}
            </p>
            <p className="mt-1 leading-snug text-muted-foreground">
              {billet.boarding_point === billet.stop
                ? billet.stop
                : `${billet.stop} · ${billet.boarding_point}`}
            </p>
          </div>
        )}
        {text && <p className="leading-snug">{text}</p>}
        {billet.result === "valid" && billet.remaining > 0 && (
          <Notice tone="orange" title={`Reste à encaisser : ${formatMoneyShort(billet.remaining)}`}>
            Le tarif n'a pas été payé en entier.
          </Notice>
        )}
        <div className="space-y-2">{children}</div>
      </div>
    </section>
  );
}
