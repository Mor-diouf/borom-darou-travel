import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, Send } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useSettings } from "@/hooks/useSettings";
import { saveFile } from "@/lib/browser";
import type { TicketData } from "@/lib/domain/ticket";
import { ticketImage } from "@/lib/ticket-image";

/** Aperçu du billet en image, à envoyer (WhatsApp, e-mail…) ou à garder sur le téléphone. */
export function TicketFile({ ticket }: { ticket: TicketData }) {
  const contact = useSettings().contact_phone;
  const { data: image, error } = useQuery({
    queryKey: ["image-billet", ticket, contact],
    queryFn: () => ticketImage(ticket, contact),
    networkMode: "always", // l'image est dessinée sur l'appareil, même sans réseau
    staleTime: Infinity,
    gcTime: 0,
  });
  const envoyer = useMutation({
    mutationFn: (files: File[]) => navigator.share({ files }),
    networkMode: "always",
  });
  const enregistrer = useMutation({
    mutationFn: async (fichier: File) => saveFile(fichier),
    networkMode: "always",
  });

  if (error) {
    return (
      <Notice tone="error" role="alert">
        {error.message}
      </Notice>
    );
  }
  // La personne a refermé la fenêtre d'envoi : ce n'est pas une erreur.
  const echec = envoyer.error && envoyer.error.name !== "AbortError";
  const envoiPossible = image && navigator.canShare?.({ files: [image] });
  return (
    <div className="space-y-4">
      {image ? (
        <Apercu image={image} nom={ticket.full_name} />
      ) : (
        <div
          role="status"
          aria-label="Préparation de l'image"
          className="mx-auto aspect-[3/4] w-full max-w-72 animate-pulse rounded-xl bg-sky-50"
        />
      )}
      <p className="text-center text-[15px] leading-snug text-muted-foreground">
        Ce billet fait monter dans le bus : ne l&apos;envoyez qu&apos;à la personne qui voyage.
      </p>
      <div className="grid gap-2 min-[400px]:auto-cols-fr min-[400px]:grid-flow-col">
        {envoiPossible && (
          <Button onClick={() => envoyer.mutate([image])}>
            <Send aria-hidden /> Envoyer
          </Button>
        )}
        <Button
          variant={envoiPossible ? "outline" : "primary"}
          disabled={!image}
          onClick={() => image && enregistrer.mutate(image)}
        >
          <Download aria-hidden /> Enregistrer
        </Button>
      </div>
      {enregistrer.isSuccess && (
        <Notice tone="success" role="status">
          Le billet est dans les téléchargements de votre appareil.
        </Notice>
      )}
      {echec && (
        <Notice tone="warning" role="alert">
          L&apos;envoi n&apos;a pas marché. Enregistrez le billet, puis joignez-le à votre message.
        </Notice>
      )}
    </div>
  );
}

function Apercu({ image, nom }: { image: File; nom: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const adresse = URL.createObjectURL(image);
    ref.current!.src = adresse;
    return () => URL.revokeObjectURL(adresse);
  }, [image]);
  return (
    <img
      ref={ref}
      alt={`Billet de ${nom}, en image`}
      className="mx-auto w-full max-w-72 rounded-xl border shadow-card"
    />
  );
}
