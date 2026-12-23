import Image from "next/image";

/**
 * Page d'accueil PROVISOIRE (Phase 2) : vérifie le thème, la police et les images.
 * Le vrai portail (voyages, réservation, Mes billets) arrive en Phase 4.
 */
export default function Accueil() {
  return (
    <>
      <header className="border-b-[3px] border-orange-450 bg-navy-900 text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <span className="rounded-[10px] bg-white p-1">
            <Image src="/brand/logo.webp" alt="BD Travel" width={72} height={46} priority />
          </span>
          <p className="text-lg leading-tight font-extrabold tracking-tight">
            BOROM DAROU <span className="text-[#ff8b40]">TRAVEL</span>{" "}
            <span className="font-semibold text-white/80">/ UASZ</span>
            <span className="block text-sm font-medium text-white/80">Caravanes étudiantes</span>
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        <section className="relative grid animate-rise items-center gap-6 overflow-hidden rounded-[22px] border bg-linear-[110deg] from-white to-[#cce9ff] p-6 shadow-sm md:grid-cols-[1fr_38%] md:p-10">
          <div>
            <p className="text-xs font-semibold tracking-[.15em] text-sky-700 uppercase">
              BOROM DAROU TRAVEL / UASZ
            </p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight md:text-5xl">
              Caravanes étudiantes
            </h1>
            <p className="mt-3 max-w-prose text-muted-foreground">
              Entre étudiants, voyageons mieux, dépensons moins ! La nouvelle version du site de
              réservation est en cours de préparation.
            </p>
            <p className="mt-6 inline-flex min-h-11 items-center rounded-full bg-orange-450 px-6 font-bold text-navy-900">
              Bientôt disponible
            </p>
          </div>
          <Image
            src="/brand/bus.webp"
            alt="Autocar BOROM DAROU TRAVEL"
            width={444}
            height={301}
            className="h-auto w-full drop-shadow-xl"
            priority
          />
        </section>
      </main>

      <footer className="mt-12">
        <Image src="/waves.svg" alt="" width={1440} height={80} className="block h-12 w-full" />
        <p className="bg-navy-600 py-6 text-center font-bold text-white">
          Votre confiance, notre responsabilité. Votre satisfaction, notre priorité.
        </p>
      </footer>
    </>
  );
}
