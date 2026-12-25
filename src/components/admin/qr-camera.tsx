import { Flashlight, FlashlightOff } from "lucide-react";
import { decodeQR } from "qr/decode.js";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/utils";

const LECTURE_MS = 200;
const TAILLE_MAX = 720;

/** Caméra arrière du téléphone : appelle `onRead` à chaque QR code lu, sauf en pause. */
export function QrCamera({ paused, onRead }: { paused: boolean; onRead: (texte: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<MediaStreamTrack | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [essai, setEssai] = useState(0);
  const lu = useEffectEvent(onRead);

  // Allume la caméra à l'ouverture de la page, et l'éteint en la quittant.
  useEffect(() => {
    let fini = false;
    let flux: MediaStream | null = null;
    const eteindre = () => flux?.getTracks().forEach((piste) => piste.stop());
    const allumer = async () => {
      flux = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (fini) return eteindre();
      const piste = flux.getVideoTracks()[0]!;
      piste.addEventListener("ended", () => setErreur("La caméra s'est arrêtée."));
      video.current!.srcObject = flux;
      await video.current!.play();
      setCamera(piste);
    };
    allumer().catch((e: Error) => {
      if (!fini) setErreur(raison(e));
    });
    return () => {
      fini = true;
      eteindre();
    };
  }, [essai]);

  useEffect(() => {
    if (!camera || paused) return;
    const toile = document.createElement("canvas");
    const id = setInterval(() => {
      const texte = lire(video.current!, toile);
      if (texte) lu(texte);
    }, LECTURE_MS);
    return () => clearInterval(id);
  }, [camera, paused]);

  if (erreur) {
    return (
      <Notice tone="warning" role="alert" title="La caméra n'est pas disponible">
        <p>{erreur}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => {
            setErreur(null);
            setCamera(null);
            setEssai(essai + 1);
          }}
        >
          Réessayer
        </Button>
      </Notice>
    );
  }
  return (
    <div className="relative aspect-square overflow-hidden rounded-[20px] bg-navy-950">
      {/* Sans « playsInline », l'iPhone ouvre la vidéo en plein écran. */}
      <video ref={video} muted playsInline aria-label="Caméra" className="size-full object-cover" />
      <div
        aria-hidden
        className={cn(
          "absolute inset-[16%] rounded-3xl border-4 border-orange-450 transition-opacity",
          (!camera || paused) && "opacity-30",
        )}
      />
      {camera ? (
        <Lampe key={camera.id} camera={camera} />
      ) : (
        <p
          role="status"
          className="absolute inset-0 flex items-center justify-center px-16 text-center font-semibold text-white"
        >
          Ouverture de la caméra… Acceptez si le téléphone le demande.
        </p>
      )}
    </div>
  );
}

/** Bouton lampe, si le téléphone laisse le navigateur l'allumer. */
function Lampe({ camera }: { camera: MediaStreamTrack }) {
  const [allumee, setAllumee] = useState(false);
  // « torch » manque dans les types de TypeScript.
  const { torch } = (camera.getCapabilities?.() ?? {}) as { torch?: boolean };
  if (!torch) return null;
  const basculer = async () => {
    const advanced = [{ torch: !allumee } as MediaTrackConstraintSet];
    await camera.applyConstraints({ advanced }).then(
      () => setAllumee(!allumee),
      () => undefined,
    );
  };
  return (
    <button
      type="button"
      aria-label="Lampe"
      aria-pressed={allumee}
      onClick={() => void basculer()}
      className="absolute right-3 bottom-3 flex size-12 items-center justify-center rounded-full bg-navy-900/80 text-white"
    >
      {allumee ? <FlashlightOff aria-hidden /> : <Flashlight aria-hidden />}
    </button>
  );
}

/** Cherche un QR code dans le carré du milieu, celui que montre l'écran. */
function lire(video: HTMLVideoElement, toile: HTMLCanvasElement): string | null {
  const { videoWidth: l, videoHeight: h } = video;
  const cote = Math.min(l, h);
  if (cote === 0) return null;
  const taille = Math.min(cote, TAILLE_MAX);
  toile.width = taille;
  toile.height = taille;
  const dessin = toile.getContext("2d", { willReadFrequently: true })!;
  dessin.drawImage(video, (l - cote) / 2, (h - cote) / 2, cote, cote, 0, 0, taille, taille);
  try {
    return decodeQR(dessin.getImageData(0, 0, taille, taille));
  } catch {
    return null; // pas de QR code sur cette image
  }
}

/** Pourquoi la caméra ne s'ouvre pas, et quoi faire. */
function raison(e: Error): string {
  if (e.name === "NotAllowedError") {
    return "Autorisez la caméra pour ce site dans les réglages de votre navigateur, puis réessayez.";
  }
  if (e.name === "NotFoundError") return "Aucune caméra n'a été trouvée sur cet appareil.";
  return "Fermez les autres applications qui utilisent la caméra, puis réessayez.";
}
