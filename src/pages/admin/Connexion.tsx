import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";

import { WaveEdge } from "@/components/brand/waves";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { noterActivite } from "@/hooks/useAdmin";
import { usePageTitle } from "@/hooks/usePageTitle";
import { supabase } from "@/lib/supabase";

/** Connexion de l'équipe. `message` : pourquoi il faut se reconnecter. */
export function Connexion({ message }: { message?: string | null }) {
  usePageTitle("Espace organisateur");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const entrer = useMutation({
    mutationFn: async () => {
      noterActivite(); // avant la connexion : sinon une ancienne inactivité déconnecterait aussitôt
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (!error) return;
      if (error.code === "invalid_credentials") {
        throw new Error("Adresse e-mail ou mot de passe incorrect.");
      }
      if (error.status === 429) {
        throw new Error("Trop d'essais. Patientez quelques minutes puis réessayez.");
      }
      throw new Error("Connexion impossible. Vérifiez votre réseau puis réessayez.");
    },
  });

  return (
    <main className="flex min-h-dvh flex-col">
      <header className="relative bg-linear-[120deg] from-navy-950 via-navy-900 to-navy-600 px-4 pt-[calc(2.5rem+var(--safe-top))] pb-36 text-center text-white">
        <Link to="/" className="mx-auto block w-fit rounded-2xl bg-white p-2">
          <img
            src="/brand/logo.webp"
            alt="Retour au site"
            width={72}
            height={46}
            className="h-12 w-auto"
          />
        </Link>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight md:text-3xl">
          Espace organisateur
        </h1>
        <p className="mt-1 text-white/80">Paiements, caravanes et passagers</p>
        <WaveEdge className="absolute inset-x-0 -bottom-px h-14 w-full" />
      </header>
      <div className="relative -mt-24 px-4 pb-8">
        <Card className="mx-auto max-w-md space-y-4 md:p-8">
          {message && !entrer.isError && <Notice tone="info">{message}</Notice>}
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              entrer.mutate();
            }}
          >
            <Field label="Adresse e-mail">
              <Input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Mot de passe">
              <Input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            {entrer.isError && (
              <Notice tone="error" role="alert">
                {entrer.error.message}
              </Notice>
            )}
            <Button type="submit" size="lg" block disabled={entrer.isPending}>
              {entrer.isPending ? "Connexion…" : "Se connecter"}
            </Button>
          </form>
        </Card>
        <p className="mt-5 text-center">
          <Link to="/" className="font-semibold text-sky-700 underline underline-offset-4">
            Revenir au site
          </Link>
        </p>
      </div>
    </main>
  );
}
