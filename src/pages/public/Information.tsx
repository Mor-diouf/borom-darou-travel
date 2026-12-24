import { MapPinned, MessageCircle, Phone, Users } from "lucide-react";

import { ButtonAnchor } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/usePageTitle";
import { managerPhotoUrl, useSettings } from "@/hooks/useSettings";
import { formatPhone, telUrl, whatsappUrl } from "@/lib/domain/identity";
import { fullBrand, whatsappPhone } from "@/lib/domain/public-types";

/** Fiche du responsable (DESIGN §3.7) : tout vient des réglages, rien n'est écrit en dur. */
export function Information() {
  usePageTitle("Le responsable");
  const s = useSettings();
  const whatsapp = whatsappPhone(s);
  const nom = [s.manager_first_name, s.manager_last_name].filter(Boolean).join(" ");
  const champs = [
    ["Nom", s.manager_last_name],
    ["Prénom", s.manager_first_name],
    ["Fonction", s.manager_role],
    ["Lieu", s.manager_place],
    ["Métier", s.manager_occupation],
    ["Filière", s.manager_field],
  ].filter((c): c is [string, string] => Boolean(c[1]));
  const residence = [s.manager_residence, s.manager_city].filter(Boolean).join(" · ");

  return (
    <section className="animate-rise overflow-hidden rounded-[20px] bg-navy-900 text-white shadow-card">
      <div className="grid gap-6 p-6 md:grid-cols-[220px_1fr] md:p-8">
        <div className="mx-auto aspect-[3/4] w-48 overflow-hidden rounded-[10px] border-2 border-orange-450 md:w-full">
          <img
            src={managerPhotoUrl(s)}
            alt={nom ? `Portrait de ${nom}` : "Portrait du responsable"}
            width={300}
            height={400}
            className="size-full object-cover"
            style={{
              objectPosition: `50% ${s.photo_focus_y}%`,
              transform: `scale(${s.photo_zoom})`,
            }}
          />
        </div>
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold tracking-[.15em] text-[#ff9137] uppercase">
              {fullBrand(s)}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight md:text-3xl">
              Identification du responsable
            </h1>
          </div>
          {champs.length > 0 ? (
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {champs.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm font-semibold text-[#ff9137]">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-white/80">
              Les informations du responsable seront bientôt publiées.
            </p>
          )}
          {residence && <p className="text-white/85">Résidence · {residence}</p>}

          <div className="flex flex-wrap gap-2 pt-2">
            {s.contact_phone && (
              <ButtonAnchor href={telUrl(s.contact_phone)}>
                <Phone aria-hidden /> Appeler · {formatPhone(s.contact_phone)}
              </ButtonAnchor>
            )}
            {whatsapp && (
              <ButtonAnchor
                variant="light"
                href={whatsappUrl(
                  whatsapp,
                  `Bonjour. Je souhaite obtenir des renseignements sur les caravanes de ${fullBrand(s)}.`,
                )}
              >
                <MessageCircle aria-hidden /> WhatsApp
              </ButtonAnchor>
            )}
            {s.whatsapp_group_url && (
              <ButtonAnchor variant="outlineLight" href={s.whatsapp_group_url}>
                <Users aria-hidden /> Rejoindre le groupe WhatsApp
              </ButtonAnchor>
            )}
            {s.meeting_point_maps_url && (
              <ButtonAnchor variant="outlineLight" href={s.meeting_point_maps_url}>
                <MapPinned aria-hidden /> Point de rencontre
              </ButtonAnchor>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
