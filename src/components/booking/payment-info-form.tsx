import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import type { MyBooking } from "@/lib/domain/booking-types";
import { formatPhone, normalizePhone } from "@/lib/domain/identity";
import { passengerRpc } from "@/lib/rpc";
import { KEYS, read } from "@/lib/storage";

/**
 * Mode manuel : indices facultatifs pour l'organisateur (numéro qui a payé,
 * référence). Rien n'est obligatoire : c'est lui qui vérifie l'argent reçu.
 */
export function PaymentInfoForm({ booking }: { booking: MyBooking }) {
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState(formatPhone(booking.payer_phone ?? booking.booker_phone));
  const [reference, setReference] = useState(booking.payment_reference ?? "");
  const envoi = useMutation({
    mutationFn: () =>
      passengerRpc("passenger_update_payment_info", {
        p_session: read<string>(KEYS.session),
        p_booking_id: booking.id,
        p_payer_phone: normalizePhone(phone) || null,
        p_reference: reference.trim() || null,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["bookings"] }),
  });

  return (
    <details className="group rounded-[20px] bg-white shadow-card">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-[20px] p-5 md:px-6 [&::-webkit-details-marker]:hidden">
        <span className="flex-1 leading-snug">
          <strong className="block">J&apos;ai payé</strong>
          <span className="text-[15px] text-muted-foreground">
            Aidez l&apos;organisateur à retrouver votre paiement (facultatif).
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className="size-6 shrink-0 text-orange-700 transition-transform group-open:rotate-180"
        />
      </summary>
      <form
        className="grid gap-4 px-5 pb-5 md:grid-cols-2 md:px-6 md:pb-6"
        onSubmit={(e) => {
          e.preventDefault();
          envoi.mutate();
        }}
      >
        <Field label="Numéro Wave qui a payé">
          <Input
            type="tel"
            inputMode="tel"
            value={phone}
            maxLength={20}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>
        <Field label="Référence du paiement" hint="Elle figure sur le reçu de Wave.">
          <Input
            value={reference}
            maxLength={90}
            autoComplete="off"
            onChange={(e) => setReference(e.target.value)}
          />
        </Field>
        <div className="space-y-3 md:col-span-2">
          {envoi.isError && (
            <Notice tone="error" role="alert">
              {envoi.error.message}
            </Notice>
          )}
          {envoi.isSuccess && (
            <Notice tone="success" role="status">
              C&apos;est transmis. L&apos;organisateur va vérifier votre paiement.
            </Notice>
          )}
          <Button type="submit" variant="navy" block disabled={envoi.isPending}>
            {envoi.isPending ? "Envoi…" : "Envoyer ces informations"}
          </Button>
        </div>
      </form>
    </details>
  );
}
