import { MessageCircle, Phone } from "lucide-react";

import { ButtonAnchor, ButtonLink } from "@/components/ui/button";
import { telUrl, whatsappUrl } from "@/lib/domain/identity";
import { fullBrand, whatsappPhone, type PublicSettings } from "@/lib/domain/public-types";
import { cn } from "@/lib/utils";

/** Boutons « Appeler » et « WhatsApp » de l'organisateur, d'après les réglages. */
export function ContactButtons({
  settings,
  message,
  className,
}: {
  settings: PublicSettings;
  /** Début du message WhatsApp. */
  message: string;
  className?: string;
}) {
  const telephone = settings.contact_phone;
  const whatsapp = whatsappPhone(settings);
  return (
    <div className={cn("flex flex-wrap gap-2 *:grow md:*:grow-0", className)}>
      {telephone && (
        <ButtonAnchor href={telUrl(telephone)} variant="navy">
          <Phone aria-hidden /> Appeler
        </ButtonAnchor>
      )}
      {whatsapp && (
        <ButtonAnchor href={whatsappUrl(whatsapp, message)} variant="whatsapp">
          <MessageCircle aria-hidden /> WhatsApp
        </ButtonAnchor>
      )}
      {!telephone && !whatsapp && (
        <ButtonLink to="/informations" variant="navy">
          Voir les contacts
        </ButtonLink>
      )}
    </div>
  );
}

/** Sous la liste des départs : demander un autre voyage, hors application. */
export function ContactBox({ settings }: { settings: PublicSettings }) {
  return (
    <aside className="flex flex-col gap-4 rounded-[20px] border-2 border-dashed border-sky-500/35 p-5 md:flex-row md:items-center md:justify-between">
      <div>
        <h3 className="text-lg leading-snug font-bold">Aucun départ ne vous convient&nbsp;?</h3>
        <p className="mt-1 leading-snug text-muted-foreground">
          Contactez l&apos;organisateur : il peut programmer un nouveau voyage.
        </p>
      </div>
      <ContactButtons
        settings={settings}
        message={`Bonjour, je cherche un départ avec ${fullBrand(settings)}. `}
        className="shrink-0"
      />
    </aside>
  );
}
