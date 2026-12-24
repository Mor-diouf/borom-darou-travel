import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { ContactButtons } from "@/components/info/contact-box";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { openSession } from "@/hooks/useBookings";
import { useSettings } from "@/hooks/useSettings";
import { looksLikeCode, normalizeCode } from "@/lib/domain/codes";
import { isValidPhone, normalizePhone } from "@/lib/domain/identity";
import { isNative } from "@/lib/native";
import { passengerRpc } from "@/lib/rpc";
import { KEYS, read } from "@/lib/storage";

/** Ouvrir « Mes billets » avec le numéro du réservataire et son code. */
export function LoginForm({ expired }: { expired: boolean }) {
  const settings = useSettings();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [verifier, setVerifier] = useState(false);
  const telephoneOk = isValidPhone(normalizePhone(phone));
  const codeOk = looksLikeCode(code);

  const ouvrir = useMutation({
    mutationFn: () =>
      passengerRpc<{ session: string }>("passenger_login", {
        p_phone: normalizePhone(phone),
        p_code: normalizeCode(code),
        p_session: read<string>(KEYS.session),
        p_app: isNative,
      }),
    onSuccess: ({ session }) => openSession(session),
  });

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="text-lg font-bold">Retrouver une réservation</h2>
        <p className="mt-0.5 leading-snug text-muted-foreground">
          Avec le numéro de téléphone et le code reçus en réservant.
        </p>
      </div>
      {expired && !ouvrir.isError && (
        <Notice tone="info">
          Votre session est terminée. Saisissez à nouveau votre numéro et votre code.
        </Notice>
      )}
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setVerifier(true);
          if (telephoneOk && codeOk) ouvrir.mutate();
        }}
      >
        <Field
          label="Numéro de téléphone"
          error={verifier && !telephoneOk ? "Saisissez un numéro à 9 chiffres." : null}
        >
          <Input
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="77 123 45 67"
            maxLength={20}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-invalid={verifier && !telephoneOk}
          />
        </Field>
        <Field
          label="Code de réservation"
          error={verifier && !codeOk ? "Le code compte 8 lettres et chiffres." : null}
        >
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            aria-invalid={verifier && !codeOk}
            className="font-bold tracking-widest uppercase placeholder:font-normal"
          />
        </Field>
        {ouvrir.isError && (
          <Notice tone="error" role="alert">
            {ouvrir.error.message}
          </Notice>
        )}
        <Button type="submit" size="lg" block disabled={ouvrir.isPending}>
          {ouvrir.isPending ? "Ouverture…" : "Voir mes billets"}
        </Button>
      </form>
      <div className="space-y-3 border-t border-[#e6eef6] pt-4">
        <p className="leading-snug">
          <strong>Code perdu ?</strong> Contactez l&apos;organisateur.
        </p>
        <ContactButtons
          settings={settings}
          message="Bonjour, j'ai perdu le code de ma réservation. "
        />
      </div>
    </Card>
  );
}
