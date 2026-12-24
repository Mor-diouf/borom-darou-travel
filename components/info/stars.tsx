"use client";

import { Star } from "lucide-react";
import { useEffect, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { rateAction } from "@/lib/server/actions/public/rating";

const MOTS = ["", "Très mauvais", "À améliorer", "Acceptable", "Bien", "Excellent"];
const CLE_JETON = "bdt.vote.jeton.v1";
const CLE_FAIT = "bdt.vote.envoye.v1";

/** Jeton anonyme du navigateur (un vote par navigateur). */
function jeton(): string {
  let t = localStorage.getItem(CLE_JETON);
  if (!t) {
    t = crypto.randomUUID();
    localStorage.setItem(CLE_JETON, t);
  }
  return t;
}

/** Note de 1 à 5 étoiles (DESIGN §3.7) : modifiable jusqu'à « Valider ma note ». */
export function Stars({ question }: { question: string }) {
  const [n, setN] = useState(0);
  const [etat, setEtat] = useState<"libre" | "envoye" | "deja">("libre");
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const lire = () => {
      try {
        if (localStorage.getItem(CLE_FAIT)) setEtat((e) => (e === "envoye" ? e : "deja"));
      } catch {
        /* stockage indisponible : le serveur refusera un second vote */
      }
    };
    const id = setTimeout(lire, 0);
    window.addEventListener("storage", lire);
    return () => {
      clearTimeout(id);
      window.removeEventListener("storage", lire);
    };
  }, []);

  function valider() {
    if (!n) return;
    setErreur(null);
    startTransition(async () => {
      let t: string;
      try {
        t = jeton();
      } catch {
        setErreur("Autorisez le stockage du site dans votre navigateur pour noter.");
        return;
      }
      const r = await rateAction({ score: n, token: t });
      if (!r.ok) {
        setErreur(r.message);
        return;
      }
      try {
        localStorage.setItem(CLE_FAIT, "1");
      } catch {
        /* sans effet */
      }
      setEtat(r.data.duplicate ? "deja" : "envoye");
    });
  }

  const fige = etat !== "libre" || pending;
  return (
    <section className="space-y-4 rounded-[18px] border border-[#d6e4ef] bg-white p-6 text-center shadow-sm">
      <h2 className="text-lg font-bold">{question}</h2>
      <div className="flex justify-center gap-1" role="group" aria-label="Note sur 5">
        {[1, 2, 3, 4, 5].map((k) => (
          <button
            key={k}
            type="button"
            disabled={fige}
            aria-pressed={k === n}
            aria-label={`${k} sur 5 : ${MOTS[k]}`}
            title={MOTS[k]}
            onClick={() => setN(k)}
            className="flex size-14 items-center justify-center rounded-full hover:bg-orange-100 disabled:hover:bg-transparent"
          >
            <Star
              aria-hidden
              className="size-10"
              fill={k <= n ? "#cd7600" : "none"}
              stroke={k <= n ? "#cd7600" : "#718399"}
            />
          </button>
        ))}
      </div>
      <p role="status" className="font-semibold">
        {etat === "deja"
          ? "Une note a déjà été enregistrée depuis ce navigateur. Merci !"
          : etat === "envoye"
            ? `${MOTS[n]} · Merci pour votre note !`
            : n
              ? `${MOTS[n]} · ${n}/5`
              : "Choisissez de 1 à 5 étoiles."}
      </p>
      {erreur && (
        <p role="alert" className="font-semibold text-error">
          {erreur}
        </p>
      )}
      {etat === "libre" && (
        <Button disabled={!n || pending} onClick={valider}>
          {pending ? "Enregistrement…" : "Valider ma note"}
        </Button>
      )}
    </section>
  );
}
