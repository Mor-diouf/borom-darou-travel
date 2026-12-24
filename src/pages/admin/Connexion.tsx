import { EnPreparation } from "../EnPreparation";

// Phase 5 : connexion de l'organisateur, puis « À valider », voyages, passagers…
export function Connexion() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center p-4">
      <EnPreparation
        title="Espace organisateur"
        text="La validation des paiements, les voyages et les listes de passagers arriveront ici."
      />
    </main>
  );
}
