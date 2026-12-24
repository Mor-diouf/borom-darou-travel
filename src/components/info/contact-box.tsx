import { MessageCircle, Phone } from "lucide-react";

import { ButtonAnchor, ButtonLink } from "@/components/ui/button";
import { telUrl, whatsappUrl } from "@/lib/domain/identity";
import { fullBrand, type PublicSettings } from "@/lib/domain/public-types";

/** Sous la liste des départs : demander un autre voyage, hors application. */
export function ContactBox({ settings }: { settings: PublicSettings }) {
  const telephone = settings.contact_phone;
  return (
    <aside className="flex flex-col gap-4 rounded-[18px] border border-sky-500/25 bg-sky-50 p-5 md:flex-row md:items-center md:justify-between">
      <div>
        <h3 className="text-lg font-bold">Aucun départ ne vous convient ?</h3>
        <p className="text-muted-foreground">
          Contactez l&apos;organisateur : il peut programmer un nouveau voyage.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {telephone ? (
          <>
            <ButtonAnchor href={telUrl(telephone)} variant="navy">
              <Phone aria-hidden /> Appeler
            </ButtonAnchor>
            <ButtonAnchor
              href={whatsappUrl(
                telephone,
                `Bonjour, je cherche un départ avec ${fullBrand(settings)}. `,
              )}
              variant="whatsapp"
            >
              <MessageCircle aria-hidden /> WhatsApp
            </ButtonAnchor>
          </>
        ) : (
          <ButtonLink to="/informations" variant="navy">
            Voir les contacts
          </ButtonLink>
        )}
      </div>
    </aside>
  );
}
