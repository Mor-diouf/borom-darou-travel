"use client";

import { Copy, ExternalLink, Phone } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { formatPhone, telUrl } from "@/lib/domain/identity";
import { formatMoney, formatMoneyShort } from "@/lib/domain/money";
import { METHOD_LABELS } from "@/lib/domain/public-types";
import type { PaymentMethod } from "@/lib/domain/types";

export interface PaymentChannels {
  /** Lien marchand Wave (WAVE_PAYMENT_URL), null si non configuré. */
  waveUrl: string | null;
  orangeMoneyNumber: string | null;
  mixxNumber: string | null;
  contactPhone: string | null;
}

/**
 * Comment payer (ARCHITECTURE §9.1) : bouton Wave pleine largeur, ou numéro
 * Orange Money / Mixx à copier. `practice` : simulation, aucun vrai paiement.
 */
export function PaymentInstructions({
  method,
  amount,
  channels,
  practice = false,
}: {
  method: PaymentMethod;
  amount: number;
  channels: PaymentChannels;
  practice?: boolean;
}) {
  const [message, setMessage] = useState("");
  const libelle = METHOD_LABELS[method];

  async function copier(valeur: string, quoi: string) {
    try {
      await navigator.clipboard.writeText(valeur);
      setMessage(`${quoi} copié.`);
    } catch {
      setMessage("Sélectionnez la valeur et copiez-la.");
    }
  }

  const numero = practice
    ? "000000000"
    : method === "orange_money"
      ? channels.orangeMoneyNumber
      : method === "mixx"
        ? channels.mixxNumber
        : null;

  return (
    <div className="space-y-3">
      <p>
        Montant à envoyer avec {libelle} :{" "}
        <strong className="text-lg tabular-nums">{formatMoney(amount)}</strong>
      </p>

      {method === "wave" ? (
        practice ? (
          <p className="rounded-full bg-wave/30 px-4 py-3 text-center font-bold">
            Simulation Wave · aucun paiement réel
          </p>
        ) : channels.waveUrl ? (
          <a
            href={channels.waveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-13 w-full items-center justify-center gap-2 rounded-full bg-wave px-6 text-lg font-extrabold text-wave-foreground shadow-sm hover:brightness-95"
          >
            Payer {formatMoneyShort(amount)} avec Wave{" "}
            <ExternalLink aria-hidden className="size-5" />
          </a>
        ) : (
          <Notice tone="warning">
            Le lien de paiement Wave n&apos;est pas encore configuré. Demandez au responsable
            comment payer avant tout versement.
          </Notice>
        )
      ) : numero ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-sky-50 p-3">
          <span className="font-mono text-2xl font-bold tracking-wider select-all">
            {formatPhone(numero)}
          </span>
          <Button variant="outline" size="sm" onClick={() => copier(numero, `Numéro ${libelle}`)}>
            <Copy aria-hidden /> Copier le numéro
          </Button>
        </div>
      ) : (
        <Notice tone="warning">
          Numéro {libelle} non renseigné. Demandez-le au responsable avant de payer.
        </Notice>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" onClick={() => copier(String(amount), "Montant")}>
          <Copy aria-hidden /> Copier le montant
        </Button>
        {!practice && channels.contactPhone && (
          <a
            href={telUrl(channels.contactPhone)}
            className="inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-bold hover:bg-sky-50"
          >
            <Phone aria-hidden className="size-5" /> Appeler le responsable
          </a>
        )}
      </div>
      <p role="status" className="text-sm font-semibold text-success">
        {message}
      </p>
      {!practice && (
        <p className="text-sm text-muted-foreground">
          {method === "wave"
            ? "Vérifiez le bénéficiaire, le montant et des frais de 0 F CFA avant de confirmer. Gardez la référence de la transaction."
            : "Vérifiez le nom du bénéficiaire avant de confirmer et envoyez exactement le montant demandé. Gardez la référence de la transaction. Ne communiquez jamais votre code secret."}
        </p>
      )}
    </div>
  );
}
