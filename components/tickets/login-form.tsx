"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import {
  forgotCodeAction,
  loginAction,
  type ForgotState,
  type LoginState,
} from "@/lib/server/actions/public/tickets";

/** Connexion « Mes billets » : téléphone du réservataire + code confidentiel. */
export function LoginForm({ submitLabel = "Ouvrir mes billets" }: { submitLabel?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, null);
  return (
    <form action={action} className="space-y-4">
      <Field label="Téléphone du réservataire (9 chiffres)">
        <Input
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          required
          maxLength={16}
          defaultValue={state?.phone ?? ""}
        />
      </Field>
      <Field label="Code confidentiel" hint="Format XXXX-XXXX, reçu à la fin de la réservation.">
        <Input
          name="code"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
          className="font-mono tracking-wider uppercase"
        />
      </Field>
      {state?.message && (
        <Notice tone="error" role="alert">
          {state.message}
        </Notice>
      )}
      <Button type="submit" block disabled={pending}>
        {pending ? "Vérification…" : submitLabel}
      </Button>
    </form>
  );
}

/** « Code confidentiel oublié ? » */
export function ForgotCode({ contact }: { contact: React.ReactNode }) {
  const [state, action, pending] = useActionState<ForgotState, FormData>(forgotCodeAction, null);
  return (
    <details className="rounded-xl border border-[#d6e4ef] bg-white p-4">
      <summary className="min-h-9 cursor-pointer font-semibold">Code confidentiel oublié ?</summary>
      <form action={action} className="mt-3 space-y-3">
        <p className="text-[15px] text-muted-foreground">
          Indiquez le numéro du réservataire (premier passager). Lui seul peut recevoir un nouveau
          code.
        </p>
        <Field label="Téléphone du réservataire">
          <Input name="phone" type="tel" inputMode="numeric" required maxLength={16} />
        </Field>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Demande en cours…" : "Recevoir un nouveau code"}
        </Button>
        {state?.message && (
          <p role="status" className="text-[15px]">
            {state.message}
          </p>
        )}
        {contact}
      </form>
    </details>
  );
}
