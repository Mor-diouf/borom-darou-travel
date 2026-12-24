"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { METHOD_LABELS } from "@/lib/domain/public-types";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/domain/types";
import { declarePaymentAction } from "@/lib/server/actions/public/tickets";

/**
 * « J'ai déjà payé » : signaler la référence d'un versement pour un ou
 * plusieurs passagers. Ne change aucun montant : seul le responsable valide.
 */
export function DeclareForm({
  bookingId,
  passengers,
  defaultMethod,
}: {
  bookingId: string;
  passengers: { id: string; name: string }[];
  defaultMethod: PaymentMethod;
}) {
  const [ids, setIds] = useState<string[]>(passengers.map((p) => p.id));
  const [method, setMethod] = useState<PaymentMethod>(defaultMethod);
  const [reference, setReference] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function envoyer(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const r = await declarePaymentAction({ bookingId, passengerIds: ids, method, reference });
      if (r.ok) {
        setReference("");
        setMessage({
          ok: true,
          text: r.data.late
            ? "Paiement signalé après la fin du délai. Le responsable va vérifier ; ne payez pas une deuxième fois."
            : "Paiement signalé. Le responsable va le vérifier ; ne payez pas une deuxième fois.",
        });
      } else {
        setMessage({ ok: false, text: r.message });
      }
    });
  }

  return (
    <form onSubmit={envoyer} className="space-y-3 rounded-xl border border-[#d6e4ef] p-4">
      <p className="font-bold">J&apos;ai déjà payé : signaler la référence</p>
      {passengers.length > 1 && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold">
            Passagers couverts par ce versement
          </legend>
          {passengers.map((p) => (
            <Checkbox
              key={p.id}
              checked={ids.includes(p.id)}
              onChange={(e) =>
                setIds((v) => (e.target.checked ? [...v, p.id] : v.filter((x) => x !== p.id)))
              }
            >
              {p.name}
            </Checkbox>
          ))}
        </fieldset>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Moyen utilisé">
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {METHOD_LABELS[m]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Référence de la transaction">
          <Input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            maxLength={90}
            required
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
      </div>
      <Button
        type="submit"
        variant="navy"
        disabled={pending || ids.length === 0 || reference.trim().length < 3}
      >
        {pending ? "Envoi…" : "Signaler un paiement déjà effectué"}
      </Button>
      {message && (
        <Notice tone={message.ok ? "success" : "error"} role={message.ok ? "status" : "alert"}>
          {message.text}
        </Notice>
      )}
    </form>
  );
}
